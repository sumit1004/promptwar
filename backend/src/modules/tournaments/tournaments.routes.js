import express from 'express';
import { query } from '../../db/pool.js';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import {
  createRuleVersion,
  createTournament,
  getTournamentContext,
  listTournaments,
  transitionTournamentStatus,
  updateTournament,
} from './tournaments.service.js';

const router = express.Router();

router.use(requireAuth, requireOrganizer);

router.get('/', async (req, res, next) => {
  try {
    const tournaments = await listTournaments(req.user.organizationId, {
      status: req.query.status,
      game_title: req.query.game_title,
      search: req.query.search,
    });
    return sendSuccess(req, res, { tournaments });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const created = await createTournament(req.user.organizationId, req.user.id, req.body);
    return sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const context = await getTournamentContext(Number(req.params.id), req.user.organizationId);
    return sendSuccess(req, res, context);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const updated = await updateTournament(
      Number(req.params.id),
      req.user.organizationId,
      req.body,
      { actorType: 'USER', userId: req.user.id }
    );
    return sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/transition', requireRole(['OWNER', 'ADMIN', 'OPERATOR']), async (req, res, next) => {
  try {
    const result = await transitionTournamentStatus(
      Number(req.params.id),
      req.user.organizationId,
      req.body?.targetStatus,
      { actorType: 'USER', userId: req.user.id }
    );
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/rules', requireRole(['OWNER', 'ADMIN']), async (req, res, next) => {
  try {
    const rule = await createRuleVersion(
      Number(req.params.id),
      req.user.organizationId,
      req.body,
      { actorType: 'USER', userId: req.user.id }
    );
    return sendSuccess(req, res, { rule }, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/activity', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const logs = await query(
      `SELECT al.*, u.name AS actor_user_name
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE al.tournament_id = ? AND al.organization_id = ?
       ORDER BY al.created_at DESC
       LIMIT 100`,
      [tournamentId, req.user.organizationId]
    );
    return sendSuccess(req, res, { logs });
  } catch (err) {
    next(err);
  }
});

export default router;
