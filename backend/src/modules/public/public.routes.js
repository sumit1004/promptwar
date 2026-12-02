import express from 'express';
import { query } from '../../db/pool.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import { parseJsonField } from '../tournaments/tournaments.service.js';
import {
  importRegistrations,
  validateRegistrationBatch,
} from '../registrations/registrations.service.js';
import { listGroupsForTournament } from '../groups/groups.service.js';
import { listMatchesForTournament } from '../scheduling/scheduling.service.js';
import { getLatestLeaderboard } from '../leaderboard/leaderboard.service.js';

const router = express.Router();

router.get('/public/tournaments', async (req, res, next) => {
  try {
    const tournaments = await query(
      `SELECT
        t.id, t.name, t.slug, t.game_title, t.format, t.max_teams,
        t.team_size, t.max_substitutes, t.prize_pool, t.currency, t.status, t.starts_at,
        o.name AS organization_name,
        (SELECT COUNT(*) FROM teams tm WHERE tm.tournament_id = t.id AND tm.status = 'ACTIVE') AS active_teams_count
      FROM tournaments t
      INNER JOIN organizations o ON o.id = t.organization_id
      WHERE t.is_public = 1
      ORDER BY t.created_at DESC`
    );
    return sendSuccess(req, res, { tournaments });
  } catch (err) {
    next(err);
  }
});

router.get('/public/tournaments/:slug', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT
        t.id, t.organization_id, t.name, t.slug, t.game_title, t.format,
        t.max_teams, t.team_size, t.max_substitutes, t.prize_pool, t.currency,
        t.status, t.starts_at, o.name AS organization_name
      FROM tournaments t
      INNER JOIN organizations o ON o.id = t.organization_id
      WHERE t.slug = ? AND t.is_public = 1
      LIMIT 1`,
      [req.params.slug]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'Public tournament not found');
    }

    const tournament = rows[0];
    const [groups, matches, leaderboard] = await Promise.all([
      listGroupsForTournament(tournament.id),
      listMatchesForTournament(tournament.id),
      getLatestLeaderboard(tournament.id, false),
    ]);

    return sendSuccess(req, res, {
      tournament,
      groups,
      matches,
      leaderboard,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/public/tournaments/:slug/register', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, organization_id, status FROM tournaments WHERE slug = ? AND is_public = 1 LIMIT 1`,
      [req.params.slug]
    );
    if (rows.length === 0) {
      throw new AppError(404, 'TOURNAMENT_NOT_FOUND', 'Public tournament not found');
    }
    const tournament = rows[0];

    const payloadRow = req.body || {};
    const validation = await validateRegistrationBatch(tournament.id, [payloadRow]);
    if (validation.invalidRows.length > 0) {
      throw new AppError(
        400,
        'REGISTRATION_VALIDATION_FAILED',
        'Team registration failed validation',
        validation.invalidRows[0].validation_errors
      );
    }

    const result = await importRegistrations(
      tournament.id,
      tournament.organization_id,
      'public-registration.json',
      [payloadRow],
      {},
      { actorType: 'SYSTEM', userId: null }
    );

    return sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/overlay/:token', async (req, res, next) => {
  try {
    const rows = await query(
      `SELECT id, name, slug, game_title, status, prize_pool, currency
       FROM tournaments
       WHERE overlay_token = ?
       LIMIT 1`,
      [req.params.token]
    );

    if (rows.length === 0) {
      throw new AppError(404, 'OVERLAY_NOT_FOUND', 'Invalid overlay token');
    }

    const tournament = rows[0];
    const latest = await getLatestLeaderboard(tournament.id, false);

    return sendSuccess(req, res, {
      tournament: {
        id: tournament.id,
        name: tournament.name,
        slug: tournament.slug,
        game_title: tournament.game_title,
        status: tournament.status,
      },
      publishedAt: latest?.published_at || null,
      standings: latest ? parseJsonField(latest.standings_json, latest.standings || []) : [],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
