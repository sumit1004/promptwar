import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import {
  cancelAgentRun,
  getAgentRunById,
  listAgentRuns,
  runGoal,
} from './orchestrator.js';
import { listTools } from './toolRegistry.js';

const router = express.Router();

router.use(requireAuth, requireOrganizer);

router.get('/tools', (_req, res) => {
  return sendSuccess(_req, res, { tools: listTools() });
});

router.get('/runs', async (req, res, next) => {
  try {
    const runs = await listAgentRuns(
      req.user.organizationId,
      req.query.tournamentId ? Number(req.query.tournamentId) : null
    );
    return sendSuccess(req, res, { runs });
  } catch (err) {
    next(err);
  }
});

router.post('/runs', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const { goal, tournamentId } = req.body || {};
    if (!goal || typeof goal !== 'string' || goal.trim().length < 3) {
      throw new AppError(400, 'INVALID_GOAL', 'A goal string (min 3 chars) is required');
    }

    const io = req.app.get('io');
    const result = await runGoal({
      organizationId: req.user.organizationId,
      tournamentId: tournamentId ? Number(tournamentId) : null,
      userId: req.user.id,
      goal: goal.trim(),
      triggerType: 'USER_PROMPT',
      io,
    });

    return sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/runs/:id', async (req, res, next) => {
  try {
    const data = await getAgentRunById(Number(req.params.id), req.user.organizationId);
    return sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});

router.post('/runs/:id/cancel', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const io = req.app.get('io');
    const data = await cancelAgentRun(Number(req.params.id), req.user.organizationId, io);
    return sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});

export default router;
