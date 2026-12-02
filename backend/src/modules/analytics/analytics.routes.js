import express from 'express';
import { requireAuth, requireOrganizer } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { getTournamentAnalytics } from './analytics.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const analytics = await getTournamentAnalytics(tournamentId);
    return sendSuccess(req, res, analytics);
  } catch (err) {
    next(err);
  }
});

export default router;
