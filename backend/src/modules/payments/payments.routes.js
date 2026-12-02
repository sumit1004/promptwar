import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import { listTournamentPayments, verifyPaymentDecision } from './payments.service.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const payments = await listTournamentPayments(tournamentId, req.query.status);
    return sendSuccess(req, res, { payments });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:paymentId/verify',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const result = await verifyPaymentDecision(tournamentId, Number(req.params.paymentId), req.user.id, {
        decision: req.body?.decision,
        notes: req.body?.notes || null,
      });
      return sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
