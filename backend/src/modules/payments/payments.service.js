import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

export const PAYMENT_STATES = [
  'PAYMENT_PENDING',
  'PAYMENT_SUBMITTED',
  'PAYMENT_VERIFICATION_PENDING',
  'PAID',
  'PAYMENT_FAILED',
  'REFUNDED',
];

export async function createPaymentRecordForRegistration(
  conn,
  { tournamentId, registrationId, userId = null, amount = 0, currency = 'INR' }
) {
  const [res] = await conn.execute(
    `INSERT INTO payment_records (
      tournament_id, registration_id, user_id, amount, currency, status
    ) VALUES (?, ?, ?, ?, ?, 'PAYMENT_PENDING')`,
    [tournamentId, registrationId, userId, Number(amount), currency]
  );
  return res.insertId;
}

export async function submitPaymentProof(
  tournamentId,
  registrationId,
  userId,
  { utrReference, proofUrl = null } = {}
) {
  if (!utrReference || String(utrReference).trim().length < 4) {
    throw new AppError(400, 'INVALID_UTR', 'A valid UTR / transaction reference (min 4 chars) is required');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT pr.*, r.registered_by_user_id, r.team_name
       FROM payment_records pr
       INNER JOIN registrations r ON r.id = pr.registration_id
       WHERE pr.tournament_id = ? AND pr.registration_id = ?
       FOR UPDATE`,
      [tournamentId, registrationId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'PAYMENT_RECORD_NOT_FOUND', 'Payment record not found for this registration');
    }

    const record = rows[0];
    if (userId && record.registered_by_user_id && Number(record.registered_by_user_id) !== Number(userId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only submit payment proof for your own registration');
    }

    if (record.status === 'PAID') {
      throw new AppError(409, 'ALREADY_PAID', 'Payment is already verified as PAID');
    }

    // Never mark as PAID merely on proof/UTR submission; enter verification queue
    await conn.execute(
      `UPDATE payment_records
       SET status = 'PAYMENT_VERIFICATION_PENDING', utr_reference = ?, proof_url = ?
       WHERE id = ?`,
      [String(utrReference).trim(), proofUrl || null, record.id]
    );

    await conn.execute(
      `UPDATE registrations SET payment_status = 'PAYMENT_VERIFICATION_PENDING' WHERE id = ?`,
      [registrationId]
    );

    return {
      paymentId: record.id,
      registrationId: Number(registrationId),
      status: 'PAYMENT_VERIFICATION_PENDING',
      utrReference: String(utrReference).trim(),
    };
  });
}

export async function listTournamentPayments(tournamentId, statusFilter = null) {
  const conditions = ['pr.tournament_id = ?'];
  const params = [tournamentId];
  if (statusFilter) {
    conditions.push('pr.status = ?');
    params.push(String(statusFilter).toUpperCase());
  }

  return query(
    `SELECT
      pr.*,
      r.team_name,
      r.team_tag,
      r.captain_name,
      r.captain_email,
      r.status AS registration_status
    FROM payment_records pr
    INNER JOIN registrations r ON r.id = pr.registration_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY FIELD(pr.status, 'PAYMENT_VERIFICATION_PENDING', 'PAYMENT_SUBMITTED', 'PAYMENT_PENDING', 'PAID', 'PAYMENT_FAILED', 'REFUNDED'),
             pr.created_at DESC`,
    params
  );
}

export async function verifyPaymentDecision(
  tournamentId,
  paymentId,
  verifierUserId,
  { decision, notes = null } = {}
) {
  const normalized = String(decision || '').toUpperCase().trim();
  if (!['PAID', 'PAYMENT_FAILED', 'REFUNDED'].includes(normalized)) {
    throw new AppError(400, 'INVALID_PAYMENT_DECISION', 'Decision must be PAID, PAYMENT_FAILED, or REFUNDED');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT pr.*, r.team_name, r.team_tag, r.players_json, r.status AS reg_status,
              r.registered_by_user_id, t.organization_id, t.max_teams
       FROM payment_records pr
       INNER JOIN registrations r ON r.id = pr.registration_id
       INNER JOIN tournaments t ON t.id = pr.tournament_id
       WHERE pr.id = ? AND pr.tournament_id = ?
       FOR UPDATE`,
      [paymentId, tournamentId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', `Payment #${paymentId} not found`);
    }

    const payment = rows[0];

    await conn.execute(
      `UPDATE payment_records
       SET status = ?, verified_by_user_id = ?, verified_at = NOW(), notes = ?
       WHERE id = ?`,
      [normalized, verifierUserId || null, notes || null, paymentId]
    );

    await conn.execute(
      `UPDATE registrations SET payment_status = ? WHERE id = ?`,
      [normalized, payment.registration_id]
    );

    let activatedTeamId = null;
    if (normalized === 'PAID') {
      const [existingTeam] = await conn.execute(
        `SELECT id FROM teams WHERE registration_id = ? LIMIT 1`,
        [payment.registration_id]
      );

      if (existingTeam.length === 0) {
        const [activeCount] = await conn.execute(
          `SELECT COUNT(*) AS cnt FROM teams WHERE tournament_id = ? AND status = 'ACTIVE'`,
          [tournamentId]
        );
        const currentCount = Number(activeCount[0].cnt);

        if (currentCount < Number(payment.max_teams)) {
          const [teamRes] = await conn.execute(
            `INSERT INTO teams (tournament_id, registration_id, name, tag, seed_number, status)
             VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
            [
              tournamentId,
              payment.registration_id,
              payment.team_name,
              payment.team_tag,
              currentCount + 1,
            ]
          );
          activatedTeamId = teamRes.insertId;

          const players =
            typeof payment.players_json === 'string'
              ? JSON.parse(payment.players_json)
              : payment.players_json || [];
          for (const p of players) {
            await conn.execute(
              `INSERT INTO team_players (tournament_id, team_id, in_game_name, in_game_id, role, is_captain)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                tournamentId,
                activatedTeamId,
                p.in_game_name,
                p.in_game_id,
                p.role === 'SUBSTITUTE' ? 'SUBSTITUTE' : 'MAIN',
                p.is_captain ? 1 : 0,
              ]
            );
          }

          await conn.execute(
            `UPDATE registrations SET status = 'APPROVED', reviewed_at = NOW() WHERE id = ?`,
            [payment.registration_id]
          );
        } else {
          await conn.execute(
            `UPDATE registrations SET status = 'WAITLISTED', reviewed_at = NOW() WHERE id = ?`,
            [payment.registration_id]
          );
        }
      }
    }

    if (payment.registered_by_user_id) {
      await conn.execute(
        `INSERT INTO notifications (user_id, tournament_id, type, title, message)
         VALUES (?, ?, 'PAYMENT_UPDATE', ?, ?)`,
        [
          payment.registered_by_user_id,
          tournamentId,
          `Payment ${normalized}: ${payment.team_name}`,
          normalized === 'PAID'
            ? `Your payment for "${payment.team_name}" was verified. Your registration is now active.`
            : `Your payment status for "${payment.team_name}" was updated to ${normalized}.`,
        ]
      );
    }

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, 'USER', ?, 'PAYMENT_VERIFIED', ?, ?)`,
      [
        payment.organization_id,
        tournamentId,
        verifierUserId || null,
        `Payment #${paymentId} for "${payment.team_name}" marked ${normalized}.`,
        JSON.stringify({ paymentId: Number(paymentId), decision: normalized, activatedTeamId }),
      ]
    );

    return {
      paymentId: Number(paymentId),
      registrationId: payment.registration_id,
      status: normalized,
      activatedTeamId,
    };
  });
}
