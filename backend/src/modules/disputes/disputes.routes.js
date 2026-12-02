import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { createDispute, listDisputes, resolveDispute } from './disputes.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/tournaments/:id/disputes', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const disputes = await listDisputes(tournamentId, req.query.status);
    return sendSuccess(req, res, { disputes });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/tournaments/:id/disputes',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      if (!req.body?.summary) {
        throw new AppError(400, 'MISSING_SUMMARY', 'Dispute summary is required');
      }
      const dispute = await createDispute(
        tournamentId,
        req.user.organizationId,
        req.body,
        { actorType: 'USER', userId: req.user.id }
      );
      return sendSuccess(req, res, { dispute }, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/disputes/:id/resolve',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const result = await resolveDispute(
        Number(req.params.id),
        req.user.organizationId,
        req.user.id,
        req.body || {}
      );
      return sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
