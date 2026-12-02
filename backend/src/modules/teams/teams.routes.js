import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { listTeamsWithRoster, withdrawTeam } from './teams.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const teams = await listTeamsWithRoster(tournamentId);
    return sendSuccess(req, res, { teams });
  } catch (err) {
    next(err);
  }
});

router.post('/:teamId/withdraw', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const result = await withdrawTeam(
      tournamentId,
      Number(req.params.teamId),
      req.body?.reason || '',
      { actorType: 'USER', userId: req.user.id }
    );
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

export default router;
