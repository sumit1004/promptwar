import express from 'express';
import { requireAuth, requireGamer } from '../../middleware/authMiddleware.js';
import { sendSuccess } from '../../middleware/errorHandler.js';
import {
  addGamerIdentity,
  createGamerTeam,
  discoverTournaments,
  getGamerHome,
  getGamerMatches,
  getGamerNotifications,
  getGamerProfile,
  getGamerRegistrations,
  getGamerResultsAndStandings,
  getGamerTeams,
  inviteGamerToTeam,
  markNotificationRead,
  registerGamerForTournament,
  respondToInvitation,
  submitGamerPayment,
  updateGamerProfile,
} from './gamer.service.js';

const router = express.Router();

router.use(requireAuth, requireGamer);

router.get('/home', async (req, res, next) => {
  try {
    const data = await getGamerHome(req.user.id);
    return sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});

router.get('/tournaments', async (req, res, next) => {
  try {
    const tournaments = await discoverTournaments({
      search: req.query.search || '',
      gameTitle: req.query.gameTitle || '',
      status: req.query.status || '',
    });
    return sendSuccess(req, res, { tournaments });
  } catch (err) {
    next(err);
  }
});

router.post('/tournaments/:slug/register', async (req, res, next) => {
  try {
    const result = await registerGamerForTournament(req.user.id, req.params.slug, req.body || {});
    return sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.get('/registrations', async (req, res, next) => {
  try {
    const registrations = await getGamerRegistrations(req.user.id);
    return sendSuccess(req, res, { registrations });
  } catch (err) {
    next(err);
  }
});

router.post('/registrations/:registrationId/payment', async (req, res, next) => {
  try {
    const result = await submitGamerPayment(req.user.id, Number(req.params.registrationId), {
      utrReference: req.body?.utrReference,
      proofUrl: req.body?.proofUrl || null,
    });
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

router.get('/teams', async (req, res, next) => {
  try {
    const data = await getGamerTeams(req.user.id);
    return sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
});

router.post('/teams', async (req, res, next) => {
  try {
    const team = await createGamerTeam(req.user.id, req.body || {});
    return sendSuccess(req, res, { team }, 201);
  } catch (err) {
    next(err);
  }
});

router.post('/teams/:teamId/invite', async (req, res, next) => {
  try {
    const result = await inviteGamerToTeam(req.user.id, Number(req.params.teamId), req.body || {});
    return sendSuccess(req, res, result, 201);
  } catch (err) {
    next(err);
  }
});

router.post('/invitations/:invitationId/respond', async (req, res, next) => {
  try {
    const result = await respondToInvitation(
      req.user.id,
      Number(req.params.invitationId),
      req.body?.decision
    );
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

router.get('/matches', async (req, res, next) => {
  try {
    const matches = await getGamerMatches(req.user.id);
    return sendSuccess(req, res, { matches });
  } catch (err) {
    next(err);
  }
});

router.get('/results', async (req, res, next) => {
  try {
    const results = await getGamerResultsAndStandings(req.user.id);
    return sendSuccess(req, res, { results });
  } catch (err) {
    next(err);
  }
});

router.get('/notifications', async (req, res, next) => {
  try {
    const notifications = await getGamerNotifications(req.user.id);
    return sendSuccess(req, res, { notifications });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/:id/read', async (req, res, next) => {
  try {
    const result = await markNotificationRead(req.user.id, Number(req.params.id));
    return sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
});

router.get('/profile', async (req, res, next) => {
  try {
    const profile = await getGamerProfile(req.user.id);
    return sendSuccess(req, res, profile);
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', async (req, res, next) => {
  try {
    const profile = await updateGamerProfile(req.user.id, req.body || {});
    return sendSuccess(req, res, profile);
  } catch (err) {
    next(err);
  }
});

router.post('/profile/identities', async (req, res, next) => {
  try {
    const identity = await addGamerIdentity(req.user.id, req.body || {});
    return sendSuccess(req, res, { identity }, 201);
  } catch (err) {
    next(err);
  }
});

export default router;
