import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { importRegistrations, validateRegistrationBatch } from '../registrations/registrations.service.js';
import { createPaymentRecordForRegistration, submitPaymentProof } from '../payments/payments.service.js';

const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(160),
  tag: z.string().trim().min(2).max(16),
  gameTitle: z.string().trim().min(2).max(100).default('BGMI'),
  description: z.string().trim().max(500).optional(),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(500).optional().nullable(),
  country: z.string().trim().max(80).optional().nullable(),
  avatarUrl: z.string().trim().max(512).optional().nullable(),
  isPublicProfile: z.boolean().optional(),
});

const gameIdentitySchema = z.object({
  gameTitle: z.string().trim().min(2).max(100),
  inGameName: z.string().trim().min(2).max(120),
  inGameId: z.string().trim().min(2).max(120),
  region: z.string().trim().max(60).optional().nullable(),
});

export async function getGamerHome(userId) {
  const [upcomingTournaments, registrations, notifications, achievements] = await Promise.all([
    query(
      `SELECT id, name, slug, game_title, format, max_teams, team_size, group_size,
              entry_fee, prize_pool, currency, status, registration_deadline, starts_at
       FROM tournaments
       WHERE is_public = 1 AND status IN ('PUBLISHED', 'REGISTRATION_OPEN', 'READY', 'LIVE')
       ORDER BY created_at DESC
       LIMIT 8`
    ),
    query(
      `SELECT r.*, t.name AS tournament_name, t.slug AS tournament_slug, t.status AS tournament_status,
              t.entry_fee, t.currency, t.payment_qr_url, t.payment_instructions
       FROM registrations r
       INNER JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.registered_by_user_id = ?
       ORDER BY r.created_at DESC`,
      [userId]
    ),
    query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15`,
      [userId]
    ),
    query(
      `SELECT ga.*, t.name AS tournament_name
       FROM gamer_achievements ga
       INNER JOIN tournaments t ON t.id = ga.tournament_id
       WHERE ga.user_id = ?
       ORDER BY ga.awarded_at DESC`,
      [userId]
    ),
  ]);

  const upcomingMatches = await getGamerMatches(userId);
  const unreadNotifications = notifications.filter((n) => !n.is_read).length;

  return {
    upcomingTournaments,
    registrations,
    upcomingMatches: upcomingMatches.slice(0, 6),
    notifications,
    unreadNotifications,
    achievements,
    stats: {
      activeRegistrations: registrations.filter((r) => ['APPROVED', 'ACCEPTED', 'WAITLISTED', 'PENDING'].includes(r.status)).length,
      upcomingMatchesCount: upcomingMatches.filter((m) => ['SCHEDULED', 'LIVE'].includes(m.status)).length,
      achievementsCount: achievements.length,
    },
  };
}

export async function discoverTournaments({ search = '', gameTitle = '', status = '' } = {}) {
  const conditions = ['t.is_public = 1'];
  const params = [];

  if (search) {
    conditions.push('(t.name LIKE ? OR t.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (gameTitle) {
    conditions.push('t.game_title = ?');
    params.push(gameTitle);
  }
  if (status) {
    conditions.push('t.status = ?');
    params.push(status);
  }

  return query(
    `SELECT t.id, t.name, t.slug, t.game_title, t.description, t.format, t.max_teams,
            t.team_size, t.max_substitutes, t.group_size, t.entry_fee, t.prize_pool,
            t.currency, t.status, t.registration_deadline, t.starts_at,
            o.name AS organization_name,
            (SELECT COUNT(*) FROM teams tm WHERE tm.tournament_id = t.id AND tm.status = 'ACTIVE') AS active_teams_count
     FROM tournaments t
     INNER JOIN organizations o ON o.id = t.organization_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.created_at DESC`,
    params
  );
}

export async function getGamerRegistrations(userId) {
  return query(
    `SELECT
      r.*,
      t.name AS tournament_name,
      t.slug AS tournament_slug,
      t.game_title,
      t.status AS tournament_status,
      t.entry_fee,
      t.currency,
      t.payment_qr_url,
      t.payment_instructions,
      pr.id AS payment_id,
      pr.utr_reference,
      pr.status AS payment_record_status
    FROM registrations r
    INNER JOIN tournaments t ON t.id = r.tournament_id
    LEFT JOIN payment_records pr ON pr.registration_id = r.id
    WHERE r.registered_by_user_id = ?
    ORDER BY r.created_at DESC`,
    [userId]
  );
}

export async function registerGamerForTournament(userId, slug, payload) {
  const rows = await query(
    `SELECT id, organization_id, name, status, entry_fee, currency, payment_qr_url, payment_instructions, is_locked
     FROM tournaments
     WHERE slug = ? AND is_public = 1
     LIMIT 1`,
    [slug]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'Tournament not found');
  }
  const tournament = rows[0];

  if (tournament.is_locked || !['PUBLISHED', 'REGISTRATION_OPEN'].includes(tournament.status)) {
    throw new AppError(400, 'REGISTRATION_CLOSED', `Tournament registration is currently ${tournament.status}`);
  }

  const validation = await validateRegistrationBatch(tournament.id, [payload]);
  if (validation.invalidRows.length > 0) {
    throw new AppError(
      400,
      'REGISTRATION_VALIDATION_FAILED',
      'Roster validation failed',
      validation.invalidRows[0].validation_errors
    );
  }

  const isPaidEvent = Number(tournament.entry_fee || 0) > 0;

  if (!isPaidEvent) {
    const result = await importRegistrations(
      tournament.id,
      tournament.organization_id,
      'gamer-portal.json',
      [payload],
      {},
      { actorType: 'USER', userId }
    );

    const validRow = validation.validRows[0];
    await query(
      `UPDATE registrations SET registered_by_user_id = ?, payment_status = 'NOT_REQUIRED'
       WHERE tournament_id = ? AND idempotency_key = ?`,
      [userId, tournament.id, validRow.idempotency_key]
    );

    await query(
      `INSERT INTO notifications (user_id, tournament_id, type, title, message)
       VALUES (?, ?, 'REGISTRATION_CONFIRMED', ?, ?)`,
      [
        userId,
        tournament.id,
        `Registered for ${tournament.name}`,
        `Squad "${validRow.team_name}" has been registered for ${tournament.name}.`,
      ]
    );

    return { ...result, paymentRequired: false };
  }

  // Paid tournament: create PENDING registration + PAYMENT_PENDING record (requires manual/webhook verification)
  const validRow = validation.validRows[0];
  return withTransaction(async (conn) => {
    const [regRes] = await conn.execute(
      `INSERT INTO registrations (
        tournament_id, registered_by_user_id, idempotency_key, team_name, team_tag,
        captain_name, captain_email, captain_discord, players_json, status, payment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'PAYMENT_PENDING')`,
      [
        tournament.id,
        userId,
        validRow.idempotency_key,
        validRow.team_name,
        validRow.team_tag,
        validRow.captain_name,
        validRow.captain_email,
        validRow.captain_discord || null,
        JSON.stringify(validRow.players),
      ]
    );

    const paymentId = await createPaymentRecordForRegistration(conn, {
      tournamentId: tournament.id,
      registrationId: regRes.insertId,
      userId,
      amount: tournament.entry_fee,
      currency: tournament.currency,
    });

    return {
      registrationId: regRes.insertId,
      paymentId,
      paymentRequired: true,
      entryFee: Number(tournament.entry_fee),
      currency: tournament.currency,
      paymentQrUrl: tournament.payment_qr_url,
      paymentInstructions: tournament.payment_instructions,
      status: 'PENDING',
      paymentStatus: 'PAYMENT_PENDING',
    };
  });
}

export async function submitGamerPayment(userId, registrationId, { utrReference, proofUrl }) {
  const [reg] = await query(
    `SELECT tournament_id FROM registrations WHERE id = ? AND registered_by_user_id = ? LIMIT 1`,
    [registrationId, userId]
  );
  if (!reg) {
    throw new AppError(404, 'REGISTRATION_NOT_FOUND', 'Registration not found');
  }
  return submitPaymentProof(reg.tournament_id, registrationId, userId, { utrReference, proofUrl });
}

export async function getGamerTeams(userId) {
  const teams = await query(
    `SELECT gt.*
     FROM gamer_teams gt
     INNER JOIN gamer_team_members gtm ON gtm.gamer_team_id = gt.id
     WHERE gtm.user_id = ?
     ORDER BY gt.created_at DESC`,
    [userId]
  );

  for (const team of teams) {
    team.members = await query(
      `SELECT gtm.role, gtm.joined_at, u.id AS user_id, u.name, u.gamer_username, u.email
       FROM gamer_team_members gtm
       INNER JOIN users u ON u.id = gtm.user_id
       WHERE gtm.gamer_team_id = ?`,
      [team.id]
    );
  }

  const invitations = await query(
    `SELECT ti.*, gt.name AS team_name, gt.tag AS team_tag, u.gamer_username AS invited_by_username
     FROM team_invitations ti
     INNER JOIN gamer_teams gt ON gt.id = ti.gamer_team_id
     INNER JOIN users u ON u.id = ti.invited_by_user_id
     WHERE ti.invited_user_id = ? AND ti.status = 'PENDING'
     ORDER BY ti.created_at DESC`,
    [userId]
  );

  return { teams, invitations };
}

export async function createGamerTeam(userId, payload) {
  const data = createTeamSchema.parse(payload);
  return withTransaction(async (conn) => {
    const [existing] = await conn.execute(`SELECT id FROM gamer_teams WHERE name = ? LIMIT 1`, [
      data.name,
    ]);
    if (existing.length > 0) {
      throw new AppError(409, 'TEAM_NAME_EXISTS', 'A team with this name already exists');
    }

    const [res] = await conn.execute(
      `INSERT INTO gamer_teams (name, tag, game_title, captain_user_id, description)
       VALUES (?, ?, ?, ?, ?)`,
      [data.name, data.tag, data.gameTitle, userId, data.description || null]
    );
    const teamId = res.insertId;

    await conn.execute(
      `INSERT INTO gamer_team_members (gamer_team_id, user_id, role) VALUES (?, ?, 'CAPTAIN')`,
      [teamId, userId]
    );

    return { id: teamId, ...data, captain_user_id: userId };
  });
}

export async function inviteGamerToTeam(userId, teamId, { gamerUsername }) {
  const [team] = await query(`SELECT * FROM gamer_teams WHERE id = ? LIMIT 1`, [teamId]);
  if (!team || Number(team.captain_user_id) !== Number(userId)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the team captain can send invitations');
  }

  const [targetUser] = await query(
    `SELECT id, gamer_username FROM users WHERE gamer_username = ? AND account_type = 'GAMER' LIMIT 1`,
    [gamerUsername]
  );
  if (!targetUser) {
    throw new AppError(404, 'GAMER_NOT_FOUND', `Gamer "${gamerUsername}" not found`);
  }

  const [res] = await query(
    `INSERT INTO team_invitations (gamer_team_id, invited_user_id, invited_by_user_id, invite_type, status)
     VALUES (?, ?, ?, 'INVITE', 'PENDING')`,
    [teamId, targetUser.id, userId]
  );

  await query(
    `INSERT INTO notifications (user_id, type, title, message)
     VALUES (?, 'TEAM_INVITATION', ?, ?)`,
    [
      targetUser.id,
      `Team Invite: ${team.name}`,
      `You have been invited to join "${team.name}" [${team.tag}].`,
    ]
  );

  return { invitationId: res.insertId, invitedUserId: targetUser.id, status: 'PENDING' };
}

export async function respondToInvitation(userId, invitationId, decision) {
  const normalized = String(decision || '').toUpperCase();
  if (!['ACCEPTED', 'DECLINED'].includes(normalized)) {
    throw new AppError(400, 'INVALID_DECISION', 'Decision must be ACCEPTED or DECLINED');
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT * FROM team_invitations WHERE id = ? AND invited_user_id = ? FOR UPDATE`,
      [invitationId, userId]
    );
    if (rows.length === 0) {
      throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
    }
    const inv = rows[0];
    if (inv.status !== 'PENDING') {
      throw new AppError(409, 'ALREADY_RESPONDED', 'Invitation already responded to');
    }

    await conn.execute(
      `UPDATE team_invitations SET status = ?, responded_at = NOW() WHERE id = ?`,
      [normalized, invitationId]
    );

    if (normalized === 'ACCEPTED') {
      await conn.execute(
        `INSERT IGNORE INTO gamer_team_members (gamer_team_id, user_id, role) VALUES (?, ?, 'MAIN')`,
        [inv.gamer_team_id, userId]
      );
    }

    return { invitationId: Number(invitationId), status: normalized };
  });
}

export async function getGamerMatches(userId) {
  const rows = await query(
    `SELECT
      m.id, m.match_number, m.map_name, m.scheduled_at, m.status,
      m.credentials_released,
      CASE WHEN m.credentials_released = 1 THEN m.lobby_code ELSE NULL END AS lobby_code,
      CASE WHEN m.credentials_released = 1 THEN m.lobby_password ELSE NULL END AS lobby_password,
      g.name AS group_name,
      rd.name AS round_name,
      t.id AS tournament_id,
      t.name AS tournament_name,
      tm.name AS team_name
    FROM registrations r
    INNER JOIN teams tm ON tm.registration_id = r.id
    INNER JOIN group_teams gt ON gt.team_id = tm.id
    INNER JOIN \`groups\` g ON g.id = gt.group_id
    INNER JOIN rounds rd ON rd.id = g.round_id
    INNER JOIN matches m ON m.group_id = g.id
    INNER JOIN tournaments t ON t.id = m.tournament_id
    WHERE r.registered_by_user_id = ?
    ORDER BY m.scheduled_at ASC, m.match_number ASC`,
    [userId]
  );
  return rows;
}

export async function getGamerResultsAndStandings(userId) {
  return query(
    `SELECT
      se.match_id, se.placement, se.kills, se.placement_points, se.kill_points, se.total_points,
      m.match_number, m.map_name,
      t.id AS tournament_id, t.name AS tournament_name, t.slug AS tournament_slug,
      tm.name AS team_name
    FROM registrations r
    INNER JOIN teams tm ON tm.registration_id = r.id
    INNER JOIN score_entries se ON se.team_id = tm.id
    INNER JOIN matches m ON m.id = se.match_id
    INNER JOIN tournaments t ON t.id = se.tournament_id
    WHERE r.registered_by_user_id = ?
    ORDER BY se.created_at DESC`,
    [userId]
  );
}

export async function getGamerNotifications(userId) {
  return query(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
    [userId]
  );
}

export async function markNotificationRead(userId, notificationId) {
  await query(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, [
    notificationId,
    userId,
  ]);
  return { notificationId: Number(notificationId), isRead: true };
}

export async function getGamerProfile(userId) {
  const [user] = await query(
    `SELECT id, name, email, gamer_username, avatar_url, bio, country, is_public_profile, created_at
     FROM users WHERE id = ? AND account_type = 'GAMER' LIMIT 1`,
    [userId]
  );
  const [identities, achievements, registrations] = await Promise.all([
    query(`SELECT * FROM gamer_game_identities WHERE user_id = ? ORDER BY is_primary DESC, id ASC`, [userId]),
    query(
      `SELECT ga.*, t.name AS tournament_name
       FROM gamer_achievements ga
       INNER JOIN tournaments t ON t.id = ga.tournament_id
       WHERE ga.user_id = ? ORDER BY ga.awarded_at DESC`,
      [userId]
    ),
    getGamerRegistrations(userId),
  ]);

  return { user, identities, achievements, tournamentHistory: registrations };
}

export async function updateGamerProfile(userId, payload) {
  const data = updateProfileSchema.parse(payload);
  const updates = [];
  const params = [];
  if (data.name !== undefined) { updates.push('name = ?'); params.push(data.name); }
  if (data.bio !== undefined) { updates.push('bio = ?'); params.push(data.bio); }
  if (data.country !== undefined) { updates.push('country = ?'); params.push(data.country); }
  if (data.avatarUrl !== undefined) { updates.push('avatar_url = ?'); params.push(data.avatarUrl); }
  if (data.isPublicProfile !== undefined) { updates.push('is_public_profile = ?'); params.push(data.isPublicProfile ? 1 : 0); }

  if (updates.length > 0) {
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ? AND account_type = 'GAMER'`, [
      ...params,
      userId,
    ]);
  }
  return getGamerProfile(userId);
}

export async function addGamerIdentity(userId, payload) {
  const data = gameIdentitySchema.parse(payload);
  const [res] = await query(
    `INSERT INTO gamer_game_identities (user_id, game_title, in_game_name, in_game_id, region)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE in_game_name = VALUES(in_game_name), region = VALUES(region)`,
    [userId, data.gameTitle, data.inGameName, data.inGameId, data.region || null]
  );
  return { id: res.insertId, ...data };
}
