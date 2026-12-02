import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

export async function listDisputes(tournamentId, statusFilter = null) {
  const conditions = ['d.tournament_id = ?'];
  const params = [tournamentId];

  if (statusFilter) {
    conditions.push('d.status = ?');
    params.push(String(statusFilter).toUpperCase());
  }

  return query(
    `SELECT
      d.*,
      t.name AS team_name,
      m.match_number
    FROM disputes d
    LEFT JOIN teams t ON t.id = d.team_id
    LEFT JOIN matches m ON m.id = d.match_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY FIELD(d.status, 'OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'), d.created_at DESC`,
    params
  );
}

export async function createDispute(tournamentId, organizationId, payload, actor = {}) {
  const res = await query(
    `INSERT INTO disputes (
      tournament_id, match_id, team_id, category, summary, details, ai_evidence_summary, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
    [
      tournamentId,
      payload.matchId || null,
      payload.teamId || null,
      payload.category || 'SCORING',
      payload.summary,
      payload.details || null,
      payload.aiEvidenceSummary || null,
    ]
  );

  await query(
    `INSERT INTO activity_logs (
      organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
    ) VALUES (?, ?, ?, ?, 'DISPUTE_OPENED', ?, ?)`,
    [
      organizationId,
      tournamentId,
      actor.actorType || 'USER',
      actor.userId || null,
      `Opened dispute #${res.insertId}: ${payload.summary}`,
      JSON.stringify({ disputeId: res.insertId }),
    ]
  );

  const [created] = await query(`SELECT * FROM disputes WHERE id = ? LIMIT 1`, [res.insertId]);
  return created;
}

export async function resolveDispute(
  disputeId,
  organizationId,
  userId,
  { status = 'RESOLVED', resolutionNote = '' } = {}
) {
  const normalizedStatus = String(status || '').toUpperCase().trim();
  if (!['INVESTIGATING', 'RESOLVED', 'DISMISSED'].includes(normalizedStatus)) {
    throw new AppError(400, 'INVALID_DISPUTE_STATUS', 'Status must be INVESTIGATING, RESOLVED, or DISMISSED');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT d.*, t.organization_id
       FROM disputes d
       INNER JOIN tournaments t ON t.id = d.tournament_id
       WHERE d.id = ? AND t.organization_id = ?
       FOR UPDATE`,
      [disputeId, organizationId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'DISPUTE_NOT_FOUND', `Dispute ${disputeId} not found`);
    }

    const dispute = rows[0];
    const resolvedAt = ['RESOLVED', 'DISMISSED'].includes(normalizedStatus) ? new Date() : null;

    await conn.execute(
      `UPDATE disputes
       SET status = ?, resolution_note = ?, resolved_by_user_id = ?, resolved_at = ?
       WHERE id = ?`,
      [normalizedStatus, resolutionNote || null, userId || null, resolvedAt, disputeId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, 'USER', ?, 'DISPUTE_UPDATED', ?, ?)`,
      [
        organizationId,
        dispute.tournament_id,
        userId || null,
        `Dispute #${disputeId} marked ${normalizedStatus}.`,
        JSON.stringify({ disputeId: Number(disputeId), status: normalizedStatus, resolutionNote }),
      ]
    );

    return {
      disputeId: Number(disputeId),
      tournamentId: dispute.tournament_id,
      status: normalizedStatus,
      resolutionNote: resolutionNote || null,
    };
  });
}
