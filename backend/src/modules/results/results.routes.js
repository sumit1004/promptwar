import express from 'express';
import multer from 'multer';
import { query } from '../../db/pool.js';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import {
  confirmResultSubmission,
  listMatchSubmissions,
  submitManualOrCsvResult,
} from './results.service.js';
import { extractMatchResultFromScreenshot } from './visionParser.js';

const router = express.Router({ mergeParams: true });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.use(requireAuth, requireOrganizer);

router.get('/matches/:matchId/results', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const submissions = await listMatchSubmissions(Number(req.params.matchId), tournamentId);
    return sendSuccess(req, res, { submissions });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/matches/:matchId/results',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const result = await submitManualOrCsvResult(
        Number(req.params.matchId),
        tournamentId,
        req.body?.sourceType || 'MANUAL',
        req.body?.entries || [],
        req.body?.rawJson || null,
        { actorType: 'USER', userId: req.user.id }
      );
      return sendSuccess(req, res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/results/:submissionId/confirm',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const result = await confirmResultSubmission(
        Number(req.params.submissionId),
        tournamentId,
        req.body?.entries || null,
        { actorType: 'USER', userId: req.user.id }
      );
      return sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/matches/:matchId/results/vision',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  upload.single('screenshot'),
  async (req, res, next) => {
    try {
      const matchId = Number(req.params.matchId);
      let tournamentId = req.params.id ? Number(req.params.id) : null;

      if (!tournamentId) {
        const mRows = await query(
          `SELECT m.tournament_id
           FROM matches m
           INNER JOIN tournaments t ON t.id = m.tournament_id
           WHERE m.id = ? AND t.organization_id = ?
           LIMIT 1`,
          [matchId, req.user.organizationId]
        );
        if (mRows.length === 0) {
          throw new AppError(404, 'MATCH_NOT_FOUND', `Match ${matchId} not found`);
        }
        tournamentId = mRows[0].tournament_id;
      } else {
        await getTournamentContext(tournamentId, req.user.organizationId);
      }

      if (!req.file) {
        throw new AppError(400, 'MISSING_SCREENSHOT', 'Upload a match scoreboard image under field "screenshot"');
      }

      const io = req.app.get('io');
      const result = await extractMatchResultFromScreenshot({
        matchId,
        tournamentId,
        organizationId: req.user.organizationId,
        userId: req.user.id,
        fileBuffer: req.file.buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        io,
      });

      return sendSuccess(req, res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
