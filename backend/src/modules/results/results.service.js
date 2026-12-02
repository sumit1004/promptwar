import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { calculateMatchScores } from '../scoring/scoring.service.js';

export async function submitManualOrCsvResult(
  matchId,
  tournamentId,
  sourceType = 'MANUAL',
  entries = [],
  rawJson = null,
  actor = {}
) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new AppError(400, 'EMPTY_RESULT_ENTRIES', 'At least one result entry is required');
  }

  const normalizedSource = ['SCREENSHOT_AI', 'CSV', 'MANUAL'].includes(String(sourceType).toUpperCase())
    ? String(sourceType).toUpperCase()
    : 'MANUAL';

  return withTransaction(async (conn) => {
    const [mRows] = await conn.execute(
      `SELECT id, status FROM matches WHERE id = ? AND tournament_id = ? FOR UPDATE`,
      [matchId, tournamentId]
    );
    if (mRows.length === 0) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match ${matchId} not found in tournament ${tournamentId}`);
    }

    const [subRes] = await conn.execute(
      `INSERT INTO result_submissions (
        tournament_id, match_id, source_type, raw_extraction_json, status, submitted_by_user_id
      ) VALUES (?, ?, ?, ?, 'DRAFT', ?)`,
      [
        tournamentId,
        matchId,
        normalizedSource,
        rawJson ? JSON.stringify(rawJson) : null,
        actor.userId || null,
      ]
    );
    const submissionId = subRes.insertId;

    for (const entry of entries) {
      await conn.execute(
        `INSERT INTO result_entries (
          submission_id, team_id, extracted_team_name, placement, kills, confidence, is_matched, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          submissionId,
          entry.team_id || null,
          entry.extracted_team_name || entry.team_name || `Team ${entry.team_id || '?'}`,
          Number(entry.placement),
          Number(entry.kills || 0),
          entry.confidence ?? 1.0,
          entry.team_id ? 1 : 0,
          entry.notes || null,
        ]
      );
    }

    await conn.execute(`UPDATE matches SET status = 'RESULTS_UPLOADED' WHERE id = ?`, [matchId]);

    return {
      submissionId,
      matchId: Number(matchId),
      tournamentId: Number(tournamentId),
      status: 'DRAFT',
      entryCount: entries.length,
    };
  });
}

export async function confirmResultSubmission(
  submissionId,
  tournamentId,
  editedEntries = null,
  actor = {}
) {
  return withTransaction(async (conn) => {
    const [subRows] = await conn.execute(
      `SELECT rs.*, t.organization_id
       FROM result_submissions rs
       INNER JOIN tournaments t ON t.id = rs.tournament_id
       WHERE rs.id = ? AND rs.tournament_id = ?
       FOR UPDATE`,
      [submissionId, tournamentId]
    );

    if (subRows.length === 0) {
      throw new AppError(404, 'SUBMISSION_NOT_FOUND', `Result submission ${submissionId} not found`);
    }

    const submission = subRows[0];

    if (Array.isArray(editedEntries) && editedEntries.length > 0) {
      await conn.execute(`DELETE FROM result_entries WHERE submission_id = ?`, [submissionId]);
      for (const entry of editedEntries) {
        await conn.execute(
          `INSERT INTO result_entries (
            submission_id, team_id, extracted_team_name, placement, kills, confidence, is_matched, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            submissionId,
            entry.team_id || null,
            entry.extracted_team_name || entry.team_name || `Team ${entry.team_id || '?'}`,
            Number(entry.placement),
            Number(entry.kills || 0),
            entry.confidence ?? 1.0,
            entry.team_id ? 1 : 0,
            entry.notes || null,
          ]
        );
      }
    }

    const [entryRows] = await conn.execute(
      `SELECT * FROM result_entries WHERE submission_id = ? ORDER BY placement ASC`,
      [submissionId]
    );

    const unmatched = entryRows.filter((e) => !e.team_id);
    if (unmatched.length > 0) {
      throw new AppError(
        400,
        'UNMATCHED_TEAMS',
        `${unmatched.length} result entries are not matched to a tournament team_id`,
        { unmatchedEntries: unmatched.map((u) => u.extracted_team_name) }
      );
    }

    const [ruleRows] = await conn.execute(
      `SELECT * FROM rule_versions
       WHERE tournament_id = ? AND is_active = 1
       ORDER BY version_number DESC
       LIMIT 1`,
      [tournamentId]
    );
    if (ruleRows.length === 0) {
      throw new AppError(404, 'ACTIVE_RULE_NOT_FOUND', 'No active rule version found');
    }
    const activeRule = ruleRows[0];

    // Merge optional penalty/bonus overrides from editedEntries if provided
    const overrideMap = new Map();
    if (Array.isArray(editedEntries)) {
      for (const ed of editedEntries) {
        if (ed.team_id) overrideMap.set(Number(ed.team_id), ed);
      }
    }

    const scoreInputs = entryRows.map((e) => {
      const ov = overrideMap.get(Number(e.team_id)) || {};
      return {
        team_id: e.team_id,
        placement: e.placement,
        kills: e.kills,
        penalty_points: ov.penalty_points || 0,
        bonus_points: ov.bonus_points || 0,
      };
    });

    const calculatedScores = calculateMatchScores(submission.match_id, scoreInputs, activeRule);

    await conn.execute(`DELETE FROM score_entries WHERE match_id = ?`, [submission.match_id]);

    for (const sc of calculatedScores) {
      await conn.execute(
        `INSERT INTO score_entries (
          tournament_id, match_id, team_id, rule_version_id, submission_id,
          placement, kills, placement_points, kill_points, penalty_points, bonus_points, total_points
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tournamentId,
          submission.match_id,
          sc.team_id,
          activeRule.id,
          submissionId,
          sc.placement,
          sc.kills,
          sc.placement_points,
          sc.kill_points,
          sc.penalty_points,
          sc.bonus_points,
          sc.total_points,
        ]
      );
    }

    await conn.execute(
      `UPDATE result_submissions
       SET status = 'CONFIRMED', reviewed_by_user_id = ?, reviewed_at = NOW()
       WHERE id = ?`,
      [actor.userId || null, submissionId]
    );

    await conn.execute(
      `UPDATE matches SET status = 'CONFIRMED', completed_at = COALESCE(completed_at, NOW()) WHERE id = ?`,
      [submission.match_id]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, agent_run_id,
        event_type, message, metadata_json
      ) VALUES (?, ?, ?, ?, ?, 'MATCH_RESULT_CONFIRMED', ?, ?)`,
      [
        submission.organization_id,
        tournamentId,
        actor.actorType || 'USER',
        actor.userId || null,
        actor.agentRunId || null,
        `Confirmed match #${submission.match_id} results (${calculatedScores.length} teams scored).`,
        JSON.stringify({ submissionId, matchId: submission.match_id, ruleVersionId: activeRule.id }),
      ]
    );

    return {
      submissionId: Number(submissionId),
      matchId: submission.match_id,
      status: 'CONFIRMED',
      ruleVersionId: activeRule.id,
      scoresWritten: calculatedScores.length,
      scores: calculatedScores,
    };
  });
}

export async function listMatchSubmissions(matchId, tournamentId) {
  return query(
    `SELECT * FROM result_submissions
     WHERE match_id = ? AND tournament_id = ?
     ORDER BY created_at DESC`,
    [matchId, tournamentId]
  );
}
