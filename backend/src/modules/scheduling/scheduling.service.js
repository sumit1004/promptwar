import crypto from 'crypto';
import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

const DEFAULT_MAPS = ['Erangel', 'Miramar', 'Sanhok', 'Vikendi'];

function formatMysqlDatetime(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export async function listMatchesForTournament(tournamentId) {
  return query(
    `SELECT
      m.*,
      g.name AS group_name,
      r.name AS round_name,
      r.round_number
    FROM matches m
    INNER JOIN \`groups\` g ON g.id = m.group_id
    INNER JOIN rounds r ON r.id = m.round_id
    WHERE m.tournament_id = ?
    ORDER BY r.round_number ASC, g.id ASC, m.match_number ASC`,
    [tournamentId]
  );
}

export async function detectScheduleConflicts(tournamentId) {
  const groupOverlapConflicts = await query(
    `SELECT
      m1.id AS match_a_id,
      m2.id AS match_b_id,
      m1.group_id,
      m1.scheduled_at
    FROM matches m1
    INNER JOIN matches m2
      ON m1.group_id = m2.group_id
      AND m1.id < m2.id
      AND m1.scheduled_at = m2.scheduled_at
    WHERE m1.tournament_id = ?
      AND m1.status != 'CANCELLED'
      AND m2.status != 'CANCELLED'`,
    [tournamentId]
  );

  const teamOverlapConflicts = await query(
    `SELECT
      gt1.team_id,
      m1.id AS match_a_id,
      m2.id AS match_b_id,
      m1.scheduled_at
    FROM matches m1
    INNER JOIN group_teams gt1 ON gt1.group_id = m1.group_id
    INNER JOIN group_teams gt2 ON gt2.team_id = gt1.team_id
    INNER JOIN matches m2 ON m2.group_id = gt2.group_id
    WHERE m1.tournament_id = ?
      AND m1.id < m2.id
      AND m1.scheduled_at = m2.scheduled_at
      AND m1.status != 'CANCELLED'
      AND m2.status != 'CANCELLED'`,
    [tournamentId]
  );

  return {
    hasConflicts: groupOverlapConflicts.length > 0 || teamOverlapConflicts.length > 0,
    groupOverlapConflicts,
    teamOverlapConflicts,
  };
}

export async function generateSchedule(
  tournamentId,
  organizationId,
  {
    roundId,
    matchesPerGroup = 3,
    startTimeIso,
    intervalMinutes = 45,
    maps = DEFAULT_MAPS,
  } = {},
  actor = {}
) {
  const startDate = startTimeIso ? new Date(startTimeIso) : new Date(Date.now() + 60 * 60 * 1000);
  if (Number.isNaN(startDate.getTime())) {
    throw new AppError(400, 'INVALID_START_TIME', 'startTimeIso must be a valid ISO-8601 timestamp');
  }
  const mapList = Array.isArray(maps) && maps.length > 0 ? maps : DEFAULT_MAPS;

  const createdMatches = await withTransaction(async (conn) => {
    const [tRows] = await conn.execute(
      `SELECT id FROM tournaments WHERE id = ? AND organization_id = ? FOR UPDATE`,
      [tournamentId, organizationId]
    );
    if (tRows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', `Tournament ${tournamentId} not found`);
    }

    let targetRoundId = roundId;
    if (!targetRoundId) {
      const [latestRounds] = await conn.execute(
        `SELECT id FROM rounds WHERE tournament_id = ? ORDER BY round_number DESC LIMIT 1`,
        [tournamentId]
      );
      if (latestRounds.length === 0) {
        throw new AppError(400, 'NO_ROUNDS_FOUND', 'Generate groups for a round before scheduling matches');
      }
      targetRoundId = latestRounds[0].id;
    }

    const [groups] = await conn.execute(
      `SELECT id, name FROM \`groups\` WHERE tournament_id = ? AND round_id = ? ORDER BY id ASC`,
      [tournamentId, targetRoundId]
    );
    if (groups.length === 0) {
      throw new AppError(400, 'NO_GROUPS_FOUND', 'No groups found for the selected round');
    }

    await conn.execute(`DELETE FROM matches WHERE round_id = ?`, [targetRoundId]);
    await conn.execute(`UPDATE rounds SET matches_per_group = ? WHERE id = ?`, [
      Number(matchesPerGroup),
      targetRoundId,
    ]);

    const inserted = [];
    let globalSlotOffset = 0;

    for (let mNum = 1; mNum <= Number(matchesPerGroup); mNum++) {
      for (const grp of groups) {
        const scheduledDate = new Date(
          startDate.getTime() + globalSlotOffset * Number(intervalMinutes) * 60 * 1000
        );
        const mapName = mapList[(mNum - 1) % mapList.length];
        const lobbyCode = `OPS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const lobbyPassword = crypto.randomBytes(2).toString('hex').toUpperCase();

        const [mRes] = await conn.execute(
          `INSERT INTO matches (
            tournament_id, round_id, group_id, match_number,
            map_name, lobby_code, lobby_password, scheduled_at, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`,
          [
            tournamentId,
            targetRoundId,
            grp.id,
            mNum,
            mapName,
            lobbyCode,
            lobbyPassword,
            formatMysqlDatetime(scheduledDate),
          ]
        );

        inserted.push({
          id: mRes.insertId,
          roundId: targetRoundId,
          groupId: grp.id,
          groupName: grp.name,
          matchNumber: mNum,
          mapName,
          lobbyCode,
          scheduledAt: scheduledDate.toISOString(),
        });

        globalSlotOffset += 1;
      }
    }

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'SCHEDULE_GENERATED', ?, ?)`,
      [
        organizationId,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Generated ${inserted.length} conflict-free matches across ${groups.length} groups.`,
        JSON.stringify({ roundId: targetRoundId, matchCount: inserted.length }),
      ]
    );

    return inserted;
  });

  const conflicts = await detectScheduleConflicts(tournamentId);
  if (conflicts.hasConflicts) {
    throw new AppError(409, 'SCHEDULE_CONFLICT_DETECTED', 'Overlapping match slots detected', conflicts);
  }

  return {
    matchesCreated: createdMatches.length,
    conflicts,
    matches: createdMatches,
  };
}
