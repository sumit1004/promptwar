import express from 'express';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import { decideApproval, listApprovals } from './approvals.service.js';

const router = express.Router();

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const approvals = await listApprovals(req.user.organizationId, req.query.status);
    return sendSuccess(req, res, { approvals });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/decision', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const io = req.app.get('io');
    const result = await decideApproval(
      Number(req.params.id),
      req.user.organizationId,
      req.user.id,
      {
        decision: req.body?.decision,
        editedPayload: req.body?.editedPayload || null,
        decisionNote: req.body?.decisionNote || null,
      },
      io
    );
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

export default router;
