import express from 'express';
import { query } from '../../db/pool.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import { requireAuth, requireOrganizer } from '../../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth, requireOrganizer);

router.get('/current', async (req, res, next) => {
  try {
    const orgRows = await query(
      `SELECT id, name, slug, plan, created_at
       FROM organizations
       WHERE id = ?
       LIMIT 1`,
      [req.user.organizationId]
    );

    if (orgRows.length === 0) {
      throw new AppError(404, 'ORG_NOT_FOUND', 'Organization not found');
    }

    const [tournamentCountRow] = await query(
      `SELECT COUNT(*) AS count
       FROM tournaments
       WHERE organization_id = ?`,
      [req.user.organizationId]
    );

    const [teamCountRow] = await query(
      `SELECT COUNT(*) AS count
       FROM teams t
       INNER JOIN tournaments tr ON tr.id = t.tournament_id
       WHERE tr.organization_id = ? AND t.status = 'ACTIVE'`,
      [req.user.organizationId]
    );

    const [pendingApprovalsRow] = await query(
      `SELECT COUNT(*) AS count
       FROM approvals
       WHERE organization_id = ? AND status = 'PENDING'`,
      [req.user.organizationId]
    );

    const [waitlistCountRow] = await query(
      `SELECT COUNT(*) AS count
       FROM registrations r
       INNER JOIN tournaments tr ON tr.id = r.tournament_id
       WHERE tr.organization_id = ? AND r.status = 'WAITLISTED'`,
      [req.user.organizationId]
    );

    const activeTournaments = await query(
      `SELECT
        id, name, slug, game_title, format, max_teams, team_size,
        max_substitutes, prize_pool, currency, status, overlay_token, starts_at
       FROM tournaments
       WHERE organization_id = ?
       ORDER BY created_at DESC
       LIMIT 5`,
      [req.user.organizationId]
    );

    return sendSuccess(req, res, {
      organization: orgRows[0],
      role: req.user.orgRole,
      stats: {
        tournamentsCount: Number(tournamentCountRow?.count || 0),
        activeTeamsCount: Number(teamCountRow?.count || 0),
        pendingApprovalsCount: Number(pendingApprovalsRow?.count || 0),
        waitlistedRegistrationsCount: Number(waitlistCountRow?.count || 0),
      },
      tournaments: activeTournaments,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/members', async (req, res, next) => {
  try {
    const members = await query(
      `SELECT
        om.id,
        om.role,
        om.joined_at,
        u.id AS user_id,
        u.name,
        u.email,
        u.is_active
      FROM organization_members om
      INNER JOIN users u ON u.id = om.user_id
      WHERE om.organization_id = ?
      ORDER BY FIELD(om.role, 'OWNER', 'ADMIN', 'OPERATOR', 'VIEWER'), om.joined_at ASC`,
      [req.user.organizationId]
    );

    return sendSuccess(req, res, { members });
  } catch (err) {
    next(err);
  }
});

router.get('/activity', async (req, res, next) => {
  try {
    const conditions = ['al.organization_id = ?'];
    const params = [req.user.organizationId];

    if (req.query.tournamentId) {
      conditions.push('al.tournament_id = ?');
      params.push(Number(req.query.tournamentId));
    }
    if (req.query.actorType) {
      conditions.push('al.actor_type = ?');
      params.push(String(req.query.actorType).toUpperCase());
    }

    const logs = await query(
      `SELECT
        al.*,
        t.name AS tournament_name,
        u.name AS actor_user_name
      FROM activity_logs al
      LEFT JOIN tournaments t ON t.id = al.tournament_id
      LEFT JOIN users u ON u.id = al.actor_user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY al.created_at DESC
      LIMIT 100`,
      params
    );

    return sendSuccess(req, res, { logs });
  } catch (err) {
    next(err);
  }
});

export default router;
