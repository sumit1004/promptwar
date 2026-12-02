import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';

export async function listTeamsWithRoster(tournamentId) {
  const teams = await query(
    `SELECT
      t.*,
      (
        SELECT g.name
        FROM group_teams gt
        INNER JOIN \`groups\` g ON g.id = gt.group_id
        WHERE gt.team_id = t.id
        ORDER BY gt.id DESC
        LIMIT 1
      ) AS group_name
    FROM teams t
    WHERE t.tournament_id = ?
    ORDER BY t.seed_number ASC, t.id ASC`,
    [tournamentId]
  );

  const players = await query(
    `SELECT * FROM team_players
     WHERE tournament_id = ?
     ORDER BY is_captain DESC, role ASC, id ASC`,
    [tournamentId]
  );

  const playersByTeam = new Map();
  for (const p of players) {
    if (!playersByTeam.has(p.team_id)) {
      playersByTeam.set(p.team_id, []);
    }
    playersByTeam.get(p.team_id).push(p);
  }

  return teams.map((team) => ({
    ...team,
    players: playersByTeam.get(team.id) || [],
  }));
}

export async function withdrawTeam(tournamentId, teamId, reason = '', actor = {}) {
  return withTransaction(async (conn) => {
    const [teamRows] = await conn.execute(
      `SELECT t.id, t.name, t.status, t.registration_id, tr.organization_id
       FROM teams t
       INNER JOIN tournaments tr ON tr.id = t.tournament_id
       WHERE t.id = ? AND t.tournament_id = ?
       FOR UPDATE`,
      [teamId, tournamentId]
    );

    if (teamRows.length === 0) {
      throw new AppError(404, 'TEAM_NOT_FOUND', `Team ${teamId} not found in tournament ${tournamentId}`);
    }

    const team = teamRows[0];
    if (team.status === 'WITHDRAWN') {
      throw new AppError(400, 'ALREADY_WITHDRAWN', `Team "${team.name}" is already withdrawn`);
    }

    await conn.execute(`UPDATE teams SET status = 'WITHDRAWN' WHERE id = ?`, [teamId]);

    if (team.registration_id) {
      await conn.execute(`UPDATE registrations SET status = 'WITHDRAWN' WHERE id = ?`, [
        team.registration_id,
      ]);
    }

    const [groupAssignments] = await conn.execute(
      `SELECT round_id, group_id FROM group_teams WHERE team_id = ?`,
      [teamId]
    );

    const affectedRoundIds = [...new Set(groupAssignments.map((g) => g.round_id))];
    const affectedGroupIds = [...new Set(groupAssignments.map((g) => g.group_id))];

    const [waitlistCountRows] = await conn.execute(
      `SELECT COUNT(*) AS cnt FROM registrations WHERE tournament_id = ? AND status = 'WAITLISTED'`,
      [tournamentId]
    );
    const availableWaitlistCount = Number(waitlistCountRows[0].cnt);

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'TEAM_WITHDRAWN', ?, ?)`,
      [
        team.organization_id,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Team "${team.name}" withdrawn${reason ? `: ${reason}` : '.'}`,
        JSON.stringify({
          teamId: Number(teamId),
          reason: reason || null,
          affectedRoundIds,
          affectedGroupIds,
          availableWaitlistCount,
        }),
      ]
    );

    return {
      teamId: Number(teamId),
      teamName: team.name,
      status: 'WITHDRAWN',
      reason: reason || null,
      affectedRoundIds,
      affectedGroupIds,
      availableWaitlistCount,
    };
  });
}
