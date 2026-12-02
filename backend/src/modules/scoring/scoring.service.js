import { query } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { parseJsonField } from '../tournaments/tournaments.service.js';

const DEFAULT_TIEBREAKERS = ['total_points', 'placement_points', 'total_kills', 'best_single_match'];

function extractRuleConfig(ruleVersion) {
  const scoringJson = parseJsonField(ruleVersion?.scoring_json, null);
  const placementPoints =
    scoringJson?.placement_points ||
    parseJsonField(ruleVersion?.placement_points_json, {}) ||
    {};

  const killMultiplier =
    scoringJson?.kill_multiplier !== undefined
      ? Number(scoringJson.kill_multiplier)
      : Number(ruleVersion?.points_per_kill ?? 1);

  const tieBreakers =
    parseJsonField(ruleVersion?.tie_breaker_json, null) ||
    parseJsonField(ruleVersion?.tiebreaker_order_json, null) ||
    DEFAULT_TIEBREAKERS;

  return {
    placementPoints,
    killMultiplier,
    tieBreakers,
  };
}

/**
 * Strictly deterministic score calculation for a match's entries.
 */
export function calculateMatchScores(matchId, entries, ruleVersion) {
  const { placementPoints, killMultiplier } = extractRuleConfig(ruleVersion);

  return entries.map((entry) => {
    const placement = Number(entry.placement);
    const kills = Math.max(0, Number(entry.kills || 0));
    const penaltyPoints = Number(entry.penalty_points || 0);
    const bonusPoints = Number(entry.bonus_points || 0);

    const placementPts = Number(placementPoints[String(placement)] || 0);
    const killPts = kills * killMultiplier;
    const totalPts = placementPts + killPts - penaltyPoints + bonusPoints;

    return {
      match_id: Number(matchId),
      team_id: Number(entry.team_id),
      team_name: entry.team_name || null,
      placement,
      kills,
      placement_points: Number(placementPts.toFixed(2)),
      kill_points: Number(killPts.toFixed(2)),
      penalty_points: Number(penaltyPoints.toFixed(2)),
      bonus_points: Number(bonusPoints.toFixed(2)),
      total_points: Number(totalPts.toFixed(2)),
    };
  });
}

/**
 * Pure deterministic standings aggregator and multi-level tie-breaker sorter.
 */
export function aggregateAndSortStandings(scoreEntries, tieBreakerOrder = DEFAULT_TIEBREAKERS) {
  const byTeam = new Map();

  for (const row of scoreEntries) {
    const teamId = Number(row.team_id);
    if (!byTeam.has(teamId)) {
      byTeam.set(teamId, {
        team_id: teamId,
        team_name: row.team_name || `Team ${teamId}`,
        team_tag: row.team_tag || null,
        matches_played: 0,
        wins: 0,
        total_kills: 0,
        placement_points: 0,
        kill_points: 0,
        penalty_points: 0,
        bonus_points: 0,
        total_points: 0,
        best_single_match: 0,
      });
    }

    const agg = byTeam.get(teamId);
    const matchTotal = Number(row.total_points || 0);
    agg.matches_played += 1;
    if (Number(row.placement) === 1) {
      agg.wins += 1;
    }
    agg.total_kills += Number(row.kills || 0);
    agg.placement_points += Number(row.placement_points || 0);
    agg.kill_points += Number(row.kill_points || 0);
    agg.penalty_points += Number(row.penalty_points || 0);
    agg.bonus_points += Number(row.bonus_points || 0);
    agg.total_points += matchTotal;
    if (matchTotal > agg.best_single_match) {
      agg.best_single_match = matchTotal;
    }
  }

  const order = Array.isArray(tieBreakerOrder) && tieBreakerOrder.length > 0
    ? tieBreakerOrder
    : DEFAULT_TIEBREAKERS;

  const standings = Array.from(byTeam.values()).sort((a, b) => {
    for (const criterion of order) {
      const key = criterion === 'kills' ? 'total_kills' : criterion;
      const diff = Number(b[key] || 0) - Number(a[key] || 0);
      if (diff !== 0) return diff;
    }
    return a.team_id - b.team_id;
  });

  return standings.map((row, idx) => ({
    rank: idx + 1,
    ...row,
    placement_points: Number(row.placement_points.toFixed(2)),
    kill_points: Number(row.kill_points.toFixed(2)),
    total_points: Number(row.total_points.toFixed(2)),
    best_single_match: Number(row.best_single_match.toFixed(2)),
  }));
}

export async function computeStandings(tournamentId, roundId = null) {
  const ruleRows = await query(
    `SELECT * FROM rule_versions
     WHERE tournament_id = ? AND is_active = 1
     ORDER BY version_number DESC
     LIMIT 1`,
    [tournamentId]
  );

  if (ruleRows.length === 0) {
    throw new AppError(404, 'ACTIVE_RULE_NOT_FOUND', `No active rule version for tournament ${tournamentId}`);
  }

  const activeRule = ruleRows[0];
  const { tieBreakers } = extractRuleConfig(activeRule);

  const conditions = [`se.tournament_id = ?`, `m.status = 'CONFIRMED'`];
  const params = [tournamentId];

  if (roundId !== null && roundId !== undefined) {
    conditions.push(`m.round_id = ?`);
    params.push(roundId);
  }

  const rows = await query(
    `SELECT
      se.*,
      t.name AS team_name,
      t.tag AS team_tag
    FROM score_entries se
    INNER JOIN matches m ON m.id = se.match_id
    INNER JOIN teams t ON t.id = se.team_id
    WHERE ${conditions.join(' AND ')}`,
    params
  );

  return {
    tournamentId: Number(tournamentId),
    roundId: roundId ? Number(roundId) : null,
    ruleVersionId: activeRule.id,
    standings: aggregateAndSortStandings(rows, tieBreakers),
  };
}
