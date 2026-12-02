import express from 'express';
import multer from 'multer';
import { requireAuth, requireOrganizer, requireRole } from '../../middleware/authMiddleware.js';
import { AppError, sendSuccess } from '../../middleware/errorHandler.js';
import { getTournamentContext } from '../tournaments/tournaments.service.js';
import {
  importRegistrations,
  listRegistrations,
  parseSpreadsheetBuffer,
  reviewRegistration,
} from './registrations.service.js';

const router = express.Router({ mergeParams: true });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.use(requireAuth, requireOrganizer);

router.get('/registrations', async (req, res, next) => {
  try {
    const tournamentId = Number(req.params.id);
    await getTournamentContext(tournamentId, req.user.organizationId);
    const registrations = await listRegistrations(tournamentId, req.query.status);
    return sendSuccess(req, res, { registrations });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/registrations/:registrationId/review',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      await getTournamentContext(tournamentId, req.user.organizationId);
      const result = await reviewRegistration(
        Number(req.params.registrationId),
        tournamentId,
        req.body?.decision,
        { actorType: 'USER', userId: req.user.id }
      );
      return sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/imports',
  requireRole(['OWNER', 'ADMIN', 'OPERATOR']),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const tournamentId = Number(req.params.id);
      let rawRows = [];
      let fileName = req.body?.fileName || 'manual-import.json';
      let columnMapping = {};

      if (req.body?.columnMapping) {
        columnMapping =
          typeof req.body.columnMapping === 'string'
            ? JSON.parse(req.body.columnMapping)
            : req.body.columnMapping;
      }

      if (req.file) {
        fileName = req.file.originalname;
        rawRows = parseSpreadsheetBuffer(req.file.buffer);
      } else if (Array.isArray(req.body?.rows)) {
        rawRows = req.body.rows;
      } else {
        throw new AppError(400, 'MISSING_IMPORT_DATA', 'Provide a CSV/XLSX file or a JSON rows[] array');
      }

      const result = await importRegistrations(
        tournamentId,
        req.user.organizationId,
        fileName,
        rawRows,
        columnMapping,
        { actorType: 'USER', userId: req.user.id }
      );

      return sendSuccess(req, res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
