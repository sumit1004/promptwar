import { query } from '../../db/pool.js';

export async function getTournamentAnalytics(tournamentId) {
  const [regFunnel] = await query(
    `SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('APPROVED', 'ACCEPTED') THEN 1 ELSE 0 END) AS approved,
      SUM(CASE WHEN status = 'WAITLISTED' THEN 1 ELSE 0 END) AS waitlisted,
      SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
      SUM(CASE WHEN status = 'WITHDRAWN' THEN 1 ELSE 0 END) AS withdrawn
    FROM registrations
    WHERE tournament_id = ?`,
    [tournamentId]
  );

  const [matchStats] = await query(
    `SELECT
      COUNT(*) AS total_matches,
      SUM(CASE WHEN status IN ('CONFIRMED', 'VERIFIED') THEN 1 ELSE 0 END) AS completed_matches,
      SUM(CASE WHEN status = 'LIVE' THEN 1 ELSE 0 END) AS live_matches,
      SUM(CASE WHEN status = 'DISPUTED' THEN 1 ELSE 0 END) AS disputed_matches
    FROM matches
    WHERE tournament_id = ?`,
    [tournamentId]
  );

  const [elimStats] = await query(
    `SELECT COALESCE(SUM(kills), 0) AS total_eliminations
     FROM score_entries
     WHERE tournament_id = ?`,
    [tournamentId]
  );

  const topFraggerRows = await query(
    `SELECT
      t.id AS team_id,
      t.name AS team_name,
      t.tag AS team_tag,
      SUM(se.kills) AS total_kills,
      SUM(se.total_points) AS total_points
    FROM score_entries se
    INNER JOIN teams t ON t.id = se.team_id
    WHERE se.tournament_id = ?
    GROUP BY t.id, t.name, t.tag
    ORDER BY total_kills DESC, total_points DESC
    LIMIT 1`,
    [tournamentId]
  );

  const [agentStats] = await query(
    `SELECT
      (SELECT COUNT(*) FROM agent_runs WHERE tournament_id = ?) AS total_runs,
      (SELECT COUNT(*) FROM agent_runs WHERE tournament_id = ? AND status = 'COMPLETED') AS completed_runs,
      (SELECT COUNT(*) FROM approvals WHERE tournament_id = ? AND status = 'PENDING') AS pending_approvals,
      (SELECT COUNT(*) FROM approvals WHERE tournament_id = ? AND status = 'APPROVED') AS approved_actions`,
    [tournamentId, tournamentId, tournamentId, tournamentId]
  );

  const totalMatches = Number(matchStats?.total_matches || 0);
  const completedMatches = Number(matchStats?.completed_matches || 0);
  const completionRate = totalMatches > 0 ? Number(((completedMatches / totalMatches) * 100).toFixed(2)) : 0;

  return {
    tournamentId: Number(tournamentId),
    registrationFunnel: {
      total: Number(regFunnel?.total || 0),
      approved: Number(regFunnel?.approved || 0),
      waitlisted: Number(regFunnel?.waitlisted || 0),
      rejected: Number(regFunnel?.rejected || 0),
      withdrawn: Number(regFunnel?.withdrawn || 0),
    },
    matches: {
      total: totalMatches,
      completed: completedMatches,
      live: Number(matchStats?.live_matches || 0),
      disputed: Number(matchStats?.disputed_matches || 0),
      completionRatePct: completionRate,
    },
    combat: {
      totalEliminations: Number(elimStats?.total_eliminations || 0),
      topFraggerTeam: topFraggerRows[0] || null,
    },
    agentGovernance: {
      totalRuns: Number(agentStats?.total_runs || 0),
      completedRuns: Number(agentStats?.completed_runs || 0),
      pendingApprovals: Number(agentStats?.pending_approvals || 0),
      approvedActions: Number(agentStats?.approved_actions || 0),
    },
  };
}
