import { query, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { parseJsonField } from '../tournaments/tournaments.service.js';
import { computeStandings } from '../scoring/scoring.service.js';

export async function prepareLeaderboardSnapshot(tournamentId, roundId = null) {
  const computed = await computeStandings(tournamentId, roundId);

  const [res] = await query(
    `INSERT INTO leaderboard_snapshots (
      tournament_id, round_id, rule_version_id, standings_json, is_published
    ) VALUES (?, ?, ?, ?, 0)`,
    [
      tournamentId,
      roundId ? Number(roundId) : null,
      computed.ruleVersionId,
      JSON.stringify(computed.standings),
    ]
  );

  return {
    snapshotId: res.insertId,
    tournamentId: Number(tournamentId),
    roundId: roundId ? Number(roundId) : null,
    isPublished: false,
    standings: computed.standings,
  };
}

export async function publishLeaderboardSnapshot(tournamentId, snapshotId, userId, io = null) {
  const result = await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT ls.*, t.organization_id
       FROM leaderboard_snapshots ls
       INNER JOIN tournaments t ON t.id = ls.tournament_id
       WHERE ls.id = ? AND ls.tournament_id = ?
       FOR UPDATE`,
      [snapshotId, tournamentId]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'SNAPSHOT_NOT_FOUND', `Leaderboard snapshot ${snapshotId} not found`);
    }

    const snapshot = rows[0];
    const standings = parseJsonField(snapshot.standings_json, []);

    await conn.execute(
      `UPDATE leaderboard_snapshots
       SET is_published = 1, published_at = NOW()
       WHERE id = ?`,
      [snapshotId]
    );

    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, 'USER', ?, 'LEADERBOARD_PUBLISHED', ?, ?)`,
      [
        snapshot.organization_id,
        tournamentId,
        userId || null,
        `Published leaderboard snapshot #${snapshotId} (${standings.length} teams ranked).`,
        JSON.stringify({ snapshotId: Number(snapshotId), teamCount: standings.length }),
      ]
    );

    return {
      snapshotId: Number(snapshotId),
      tournamentId: Number(tournamentId),
      roundId: snapshot.round_id,
      isPublished: true,
      publishedAt: new Date().toISOString(),
      standings,
    };
  });

  if (io) {
    io.to(`tournament_${tournamentId}`).emit('leaderboard:published', result);
  }

  return result;
}

export async function getLatestLeaderboard(tournamentId, includeUnpublished = false) {
  const condition = includeUnpublished
    ? 'tournament_id = ?'
    : 'tournament_id = ? AND is_published = 1';

  const rows = await query(
    `SELECT * FROM leaderboard_snapshots
     WHERE ${condition}
     ORDER BY generated_at DESC, id DESC
     LIMIT 1`,
    [tournamentId]
  );

  if (rows.length === 0) {
    return null;
  }

  return {
    ...rows[0],
    standings: parseJsonField(rows[0].standings_json, []),
  };
}
