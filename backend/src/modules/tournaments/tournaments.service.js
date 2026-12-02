import crypto from 'crypto';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

export const TOURNAMENT_STATUS_FLOW = [
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'READY',
  'LIVE',
  'COMPLETED',
  'ARCHIVED',
];

const ALLOWED_TRANSITIONS = {
  DRAFT: ['PUBLISHED'],
  PUBLISHED: ['REGISTRATION_OPEN'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED'],
  REGISTRATION_CLOSED: ['READY'],
  READY: ['LIVE'],
  LIVE: ['COMPLETED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: [],
};

const DEFAULT_PLACEMENT_POINTS = {
  1: 10,
  2: 6,
  3: 5,
  4: 4,
  5: 3,
  6: 2,
  7: 1,
  8: 1,
};

const DEFAULT_TIEBREAKERS = ['total_points', 'placement_points', 'total_kills', 'best_single_match'];

export const createTournamentSchema = z.object({
  name: z.string().trim().min(3).max(200),
  game_title: z.string().trim().min(1).max(100).default('BGMI'),
  description: z.string().max(2000).optional().nullable(),
  format: z.enum(['BATTLE_ROYALE', 'BRACKET', 'LEAGUE']).default('BATTLE_ROYALE'),
  max_teams: z.coerce.number().int().min(2).max(512).default(48),
  team_size: z.coerce.number().int().min(2).max(12).default(4),
  max_substitutes: z.coerce.number().int().min(0).max(5).default(1),
  group_size: z.coerce.number().int().min(2).max(32).default(12),
  prize_pool: z.coerce.number().min(0).default(0),
  entry_fee: z.coerce.number().min(0).default(0),
  currency: z.string().trim().min(2).max(10).default('INR'),
  is_public: z.boolean().default(true),
  starts_at: z.string().datetime().optional().nullable(),
  registration_deadline: z.string().datetime().optional().nullable(),
  ends_at: z.string().datetime().optional().nullable(),
  payment_qr_url: z.string().max(512).optional().nullable(),
  payment_instructions: z.string().max(1000).optional().nullable(),
  rules: z
    .object({
      points_per_kill: z.coerce.number().min(0).default(1),
      placement_points: z.record(z.string(), z.coerce.number()).optional(),
      tiebreaker_order: z.array(z.string()).optional(),
      notes: z.string().max(500).optional(),
    })
    .optional(),
});

export const updateTournamentSchema = z.object({
  name: z.string().trim().min(3).max(200).optional(),
  game_title: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).optional().nullable(),
  max_teams: z.coerce.number().int().min(2).max(512).optional(),
  team_size: z.coerce.number().int().min(2).max(12).optional(),
  max_substitutes: z.coerce.number().int().min(0).max(5).optional(),
  group_size: z.coerce.number().int().min(2).max(32).optional(),
  prize_pool: z.coerce.number().min(0).optional(),
  entry_fee: z.coerce.number().min(0).optional(),
  currency: z.string().trim().min(2).max(10).optional(),
  is_public: z.boolean().optional(),
  starts_at: z.string().datetime().optional().nullable(),
  registration_deadline: z.string().datetime().optional().nullable(),
  ends_at: z.string().datetime().optional().nullable(),
  payment_qr_url: z.string().max(512).optional().nullable(),
  payment_instructions: z.string().max(1000).optional().nullable(),
});

export const createRuleVersionSchema = z.object({
  points_per_kill: z.coerce.number().min(0).default(1),
  placement_points: z.record(z.string(), z.coerce.number()).default(DEFAULT_PLACEMENT_POINTS),
  tiebreaker_order: z.array(z.string()).min(1).default(DEFAULT_TIEBREAKERS),
  notes: z.string().max(500).optional().nullable(),
});

function generateUniqueSlug(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'tournament'}-${suffix}`;
}

export function parseJsonField(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export async function listTournaments(organizationId, filters = {}) {
  const conditions = ['t.organization_id = ?'];
  const params = [organizationId];

  if (filters.status) {
    conditions.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters.game_title) {
    conditions.push('t.game_title = ?');
    params.push(filters.game_title);
  }
  if (filters.search) {
    conditions.push('(t.name LIKE ? OR t.slug LIKE ?)');
    params.push(`%${filters.search}%`, `%${filters.search}%`);
  }

  const rows = await query(
    `SELECT
      t.*,
      (SELECT COUNT(*) FROM teams tm WHERE tm.tournament_id = t.id AND tm.status = 'ACTIVE') AS active_teams_count,
      (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'WAITLISTED') AS waitlisted_count
    FROM tournaments t
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.created_at DESC`,
    params
  );

  return rows;
}

export async function getTournamentContext(tournamentId, organizationId) {
  const rows = await query(
    `SELECT * FROM tournaments WHERE id = ? AND organization_id = ? LIMIT 1`,
    [tournamentId, organizationId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
  }

  const tournament = rows[0];

  const ruleRows = await query(
    `SELECT * FROM rule_versions
     WHERE tournament_id = ? AND is_active = 1
     ORDER BY version_number DESC
     LIMIT 1`,
    [tournamentId]
  );

  const activeRule = ruleRows[0]
    ? {
        ...ruleRows[0],
        placement_points_json: parseJsonField(ruleRows[0].placement_points_json, DEFAULT_PLACEMENT_POINTS),
        tiebreaker_order_json: parseJsonField(ruleRows[0].tiebreaker_order_json, DEFAULT_TIEBREAKERS),
      }
    : null;

  const [counts] = await query(
    `SELECT
      (SELECT COUNT(*) FROM registrations WHERE tournament_id = ?) AS total_registrations,
      (SELECT COUNT(*) FROM teams WHERE tournament_id = ? AND status = 'ACTIVE') AS active_teams,
      (SELECT COUNT(*) FROM registrations WHERE tournament_id = ? AND status = 'WAITLISTED') AS waitlisted_teams,
      (SELECT COUNT(*) FROM registrations WHERE tournament_id = ? AND status = 'REJECTED') AS rejected_registrations,
      (SELECT COUNT(*) FROM \`groups\` WHERE tournament_id = ?) AS groups_count,
      (SELECT COUNT(*) FROM matches WHERE tournament_id = ?) AS matches_count,
      (SELECT COUNT(*) FROM approvals WHERE tournament_id = ? AND status = 'PENDING') AS pending_approvals`,
    [
      tournamentId,
      tournamentId,
      tournamentId,
      tournamentId,
      tournamentId,
      tournamentId,
      tournamentId,
    ]
  );

  return {
    tournament,
    activeRule,
    counts: {
      totalRegistrations: Number(counts?.total_registrations || 0),
      activeTeams: Number(counts?.active_teams || 0),
      waitlistedTeams: Number(counts?.waitlisted_teams || 0),
      rejectedRegistrations: Number(counts?.rejected_registrations || 0),
      groups: Number(counts?.groups_count || 0),
      matches: Number(counts?.matches_count || 0),
      pendingApprovals: Number(counts?.pending_approvals || 0),
    },
  };
}

export async function createTournament(organizationId, userId, payload) {
  const data = createTournamentSchema.parse(payload);
  const slug = generateUniqueSlug(data.name);
  const overlayToken = crypto.randomBytes(24).toString('hex');

  const pointsPerKill = data.rules?.points_per_kill ?? 1;
  const placementPoints = data.rules?.placement_points || DEFAULT_PLACEMENT_POINTS;
  const tiebreakers = data.rules?.tiebreaker_order || DEFAULT_TIEBREAKERS;
  const ruleNotes = data.rules?.notes || 'Initial tournament ruleset v1';

  const tournamentId = await withTransaction(async (conn) => {
    const [tRes] = await conn.execute(
      `INSERT INTO tournaments (
        organization_id, name, slug, game_title, description, format,
        max_teams, team_size, max_substitutes, group_size, prize_pool, entry_fee, currency,
        status, is_public, overlay_token, payment_qr_url, payment_instructions,
        starts_at, registration_deadline, ends_at, created_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        organizationId,
        data.name,
        slug,
        data.game_title,
        data.description || null,
        data.format,
        data.max_teams,
        data.team_size,
        data.max_substitutes,
        data.group_size,
        data.prize_pool,
        data.entry_fee,
        data.currency,
        data.is_public ? 1 : 0,
        overlayToken,
        data.payment_qr_url || null,
        data.payment_instructions || null,
        data.starts_at ? new Date(data.starts_at) : null,
        data.registration_deadline ? new Date(data.registration_deadline) : null,
        data.ends_at ? new Date(data.ends_at) : null,
        userId || null,
      ]
    );
    const newTournamentId = tRes.insertId;

    await conn.execute(
      `INSERT INTO rule_versions (
        tournament_id, version_number, is_active, points_per_kill,
        placement_points_json, tiebreaker_order_json, notes, created_by_user_id
      ) VALUES (?, 1, 1, ?, ?, ?, ?, ?)`,
      [
        newTournamentId,
        pointsPerKill,
        JSON.stringify(placementPoints),
        JSON.stringify(tiebreakers),
        ruleNotes,
        userId || null,
      ]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, 'USER', ?, 'TOURNAMENT_CREATED', ?, ?)`,
      [
        organizationId,
        newTournamentId,
        userId || null,
        `Created tournament "${data.name}" (${data.max_teams} teams, ${data.team_size}v${data.team_size}).`,
        JSON.stringify({ slug, format: data.format }),
      ]
    );

    return newTournamentId;
  });

  return getTournamentContext(tournamentId, organizationId);
}

export async function updateTournament(tournamentId, organizationId, payload, actor = {}) {
  const data = updateTournamentSchema.parse(payload);
  const existing = await getTournamentContext(tournamentId, organizationId);
  if (existing.tournament.is_locked) {
    throw new AppError(400, 'TOURNAMENT_LOCKED', 'Completed tournament records are locked and cannot be modified');
  }

  const updates = [];
  const params = [];

  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      updates.push(`${key} = ?`);
      if (['starts_at', 'registration_deadline', 'ends_at'].includes(key) && value) {
        params.push(new Date(value));
      } else if (key === 'is_public') {
        params.push(value ? 1 : 0);
      } else {
        params.push(value);
      }
    }
  }

  if (updates.length === 0) {
    return existing;
  }

  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE tournaments SET ${updates.join(', ')} WHERE id = ? AND organization_id = ?`,
      [...params, tournamentId, organizationId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, 'TOURNAMENT_UPDATED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        `Updated tournament configuration for "${existing.tournament.name}".`,
        JSON.stringify({ updatedFields: Object.keys(data) }),
      ]
    );
  });

  return getTournamentContext(tournamentId, organizationId);
}

export async function transitionTournamentStatus(tournamentId, organizationId, targetStatus, actor = {}) {
  const normalizedTarget = String(targetStatus || '').toUpperCase().trim();
  if (!TOURNAMENT_STATUS_FLOW.includes(normalizedTarget)) {
    throw new AppError(400, 'INVALID_STATE_TRANSITION', `Unknown target status: ${targetStatus}`, {
      allowedStatuses: TOURNAMENT_STATUS_FLOW,
    });
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT id, name, status FROM tournaments WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [tournamentId, organizationId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
    }

    const currentStatus = rows[0].status;
    const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];

    if (!allowedNext.includes(normalizedTarget)) {
      throw new AppError(
        400,
        'INVALID_STATE_TRANSITION',
        `Cannot transition tournament from ${currentStatus} to ${normalizedTarget}`,
        { currentStatus, targetStatus: normalizedTarget, allowedNext }
      );
    }

    if (normalizedTarget === 'COMPLETED') {
      const [openDisputes] = await conn.execute(
        `SELECT COUNT(*) AS cnt FROM disputes WHERE tournament_id = ? AND status IN ('OPEN', 'INVESTIGATING')`,
        [tournamentId]
      );
      if (Number(openDisputes[0].cnt) > 0) {
        throw new AppError(
          400,
          'UNRESOLVED_DISPUTES',
          `Cannot complete tournament while ${openDisputes[0].cnt} dispute(s) remain unresolved.`
        );
      }

      const [pendingMatches] = await conn.execute(
        `SELECT COUNT(*) AS cnt FROM matches WHERE tournament_id = ? AND status IN ('LIVE', 'RESULTS_UPLOADED')`,
        [tournamentId]
      );
      if (Number(pendingMatches[0].cnt) > 0) {
        throw new AppError(
          400,
          'UNCONFIRMED_MATCHES',
          `Cannot complete tournament while ${pendingMatches[0].cnt} match(es) have unconfirmed results.`
        );
      }

      await conn.execute(
        `UPDATE tournaments SET status = 'COMPLETED', is_locked = 1, completed_at = NOW() WHERE id = ?`,
        [tournamentId]
      );
    } else {
      await conn.execute(`UPDATE tournaments SET status = ? WHERE id = ?`, [
        normalizedTarget,
        tournamentId,
      ]);
    }

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'TOURNAMENT_STATUS_CHANGED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Transitioned "${rows[0].name}" from ${currentStatus} to ${normalizedTarget}.`,
        JSON.stringify({ from: currentStatus, to: normalizedTarget }),
      ]
    );

    return {
      tournamentId: Number(tournamentId),
      previousStatus: currentStatus,
      currentStatus: normalizedTarget,
    };
  });
}

export async function createRuleVersion(tournamentId, organizationId, rulesPayload, actor = {}) {
  const data = createRuleVersionSchema.parse(rulesPayload);

  return withTransaction(async (conn) => {
    const [tRows] = await conn.execute(
      `SELECT id, name FROM tournaments WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [tournamentId, organizationId]
    );
    if (tRows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
    }

    const [maxVerRows] = await conn.execute(
      `SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM rule_versions WHERE tournament_id = ?`,
      [tournamentId]
    );
    const nextVersion = Number(maxVerRows[0].max_ver) + 1;

    await conn.execute(`UPDATE rule_versions SET is_active = 0 WHERE tournament_id = ?`, [
      tournamentId,
    ]);

    const [insertRes] = await conn.execute(
      `INSERT INTO rule_versions (
        tournament_id, version_number, is_active, points_per_kill,
        placement_points_json, tiebreaker_order_json, notes, created_by_user_id
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
      [
        tournamentId,
        nextVersion,
        data.points_per_kill,
        JSON.stringify(data.placement_points),
        JSON.stringify(data.tiebreaker_order),
        data.notes || null,
        actor.userId || null,
      ]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, 'RULE_VERSION_CREATED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        `Published rule version v${nextVersion} for "${tRows[0].name}".`,
        JSON.stringify({ ruleVersionId: insertRes.insertId, versionNumber: nextVersion }),
      ]
    );

    return {
      id: insertRes.insertId,
      tournament_id: Number(tournamentId),
      version_number: nextVersion,
      is_active: 1,
      points_per_kill: data.points_per_kill,
      placement_points_json: data.placement_points,
      tiebreaker_order_json: data.tiebreaker_order,
      notes: data.notes || null,
    };
  });
}
