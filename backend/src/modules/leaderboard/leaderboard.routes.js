import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { computeStandings } from '../scoring/scoring.service.js';
import {
  getLatestLeaderboard,
  prepareLeaderboardSnapshot,
  publishLeaderboardSnapshot,
} from './leaderboard.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const liveStandings = await computeStandings(
      tournamentId,
      req.query.roundId ? Number(req.query.roundId) : null
    );
    const latestPublished = await getLatestLeaderboard(tournamentId, false);
    return sendSuccess(req, res, {
      live: liveStandings,
      latestPublished,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/prepare',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const snapshot = await prepareLeaderboardSnapshot(
        tournamentId,
        req.body?.roundId ? Number(req.body.roundId) : null
      );
      return sendSuccess(req, res, snapshot, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:snapshotId/publish',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const io = req.app.get('io');
      const published = await publishLeaderboardSnapshot(
        tournamentId,
        Number(req.params.snapshotId),
        req.user.id,
        io
      );
      return sendSuccess(req, res, published);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
