import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { generateBalancedGroups, listGroupsForTournament } from './groups.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const groups = await listGroupsForTournament(tournamentId);
    return sendSuccess(req, res, { groups });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    const result = await generateBalancedGroups(
      tournamentId,
      req.user.organizationId,
      req.body || {},
      { actorType: 'USER', userId: req.user.id }
    );
    return sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
});

export default router;
