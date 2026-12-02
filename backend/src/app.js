import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { isGeminiConfigured } from './config/gemini.js';
import { query } from './db/pool.js';
import { resetAndSeedDemo } from './db/seeds/demo_seed.js';
import {
  attachRequestId,
  errorHandler,
  notFoundHandler,
  sendSuccess,
} from './middleware/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import orgRoutes from './modules/organizations/org.routes.js';
import tournamentRoutes from './modules/tournaments/tournaments.routes.js';
import registrationRoutes from './modules/registrations/registrations.routes.js';
import teamRoutes from './modules/teams/teams.routes.js';
import groupRoutes from './modules/groups/groups.routes.js';
import schedulingRoutes from './modules/scheduling/scheduling.routes.js';
import resultRoutes from './modules/results/results.routes.js';
import leaderboardRoutes from './modules/leaderboard/leaderboard.routes.js';
import analyticsRoutes from './modules/analytics/analytics.routes.js';
import agentRoutes from './modules/agent/agent.routes.js';
import approvalRoutes from './modules/approvals/approvals.routes.js';
import disputeRoutes from './modules/disputes/disputes.routes.js';
import publicRoutes from './modules/public/public.routes.js';
import gamerRoutes from './modules/gamer/gamer.routes.js';
import paymentRoutes from './modules/payments/payments.routes.js';
import { withdrawTeam } from './modules/teams/teams.service.js';
import { generateBalancedGroups } from './modules/groups/groups.service.js';
import { generateSchedule } from './modules/scheduling/scheduling.service.js';
import { runGoal } from './modules/agent/orchestrator.js';
import { processVisionExtractionPayload } from './modules/results/visionParser.js';

export function createApp() {
  const app = express();

  app.use(attachRequestId);
  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // Healthcheck
  app.get('/api/health', async (req, res, next) => {
    try {
      await query('SELECT 1 AS ok');
      return sendSuccess(req, res, {
        status: 'healthy',
        database: 'connected',
        geminiConfigured: isGeminiConfigured(),
        geminiModel: env.GEMINI_MODEL,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Core API Modules
  app.use('/api', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/gamer', gamerRoutes);
  app.use('/api/organizations', orgRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/approvals', approvalRoutes);
  app.use('/api', disputeRoutes);
  app.use('/api/tournaments', tournamentRoutes);
  app.use('/api/tournaments/:id', registrationRoutes);
  app.use('/api/tournaments/:id/payments', paymentRoutes);
  app.use('/api/tournaments/:id/teams', teamRoutes);
  app.use('/api/tournaments/:id/groups', groupRoutes);
  app.use('/api/tournaments/:id', schedulingRoutes);
  app.use('/api/tournaments/:id', resultRoutes);
  app.use('/api', resultRoutes);
  app.use('/api/tournaments/:id/leaderboard', leaderboardRoutes);
  app.use('/api/tournaments/:id/analytics', analyticsRoutes);

  // Demo Reset & Disruption Simulator Endpoints (disabled in production)
  app.post('/api/demo/reset', async (req, res, next) => {
    try {
      if (env.NODE_ENV === 'production') {
        return res.status(403).json({
          success: false,
          error: { code: 'DEMO_DISABLED_IN_PRODUCTION', message: 'Demo endpoints are disabled in production.' },
          requestId: req.requestId || null,
        });
      }
      const summary = await resetAndSeedDemo();
      return sendSuccess(req, res, {
        message: 'Demo workspace reset and seeded successfully.',
        summary,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/disrupt', async (req, res, next) => {
    try {
      if (env.NODE_ENV === 'production') {
        return res.status(403).json({
          success: false,
          error: { code: 'DEMO_DISABLED_IN_PRODUCTION', message: 'Demo endpoints are disabled in production.' },
          requestId: req.requestId || null,
        });
      }
      const scenario = String(req.body?.scenario || req.body?.type || 'WITHDRAW_TEAMS').toUpperCase();
      const io = req.app.get('io');

      const [tournament] = await query(
        `SELECT id, organization_id, name FROM tournaments ORDER BY id ASC LIMIT 1`
      );
      if (!tournament) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'NO_TOURNAMENT_FOUND',
            message: 'No seeded tournament found. Run POST /api/demo/reset first.',
            details: null,
          },
          requestId: req.requestId || null,
        });
      }

      if (scenario === 'WITHDRAW_TEAMS') {
        const activeTeams = await query(
          `SELECT id, name FROM teams WHERE tournament_id = ? AND status = 'ACTIVE' ORDER BY id DESC LIMIT 3`,
          [tournament.id]
        );
        const withdrawn = [];
        for (const t of activeTeams) {
          const wRes = await withdrawTeam(
            tournament.id,
            t.id,
            'Demo disruption: sudden team withdrawal prior to match lock',
            { actorType: 'SYSTEM' }
          );
          withdrawn.push(wRes);
        }

        const agentRun = await runGoal({
          organizationId: tournament.organization_id,
          tournamentId: tournament.id,
          goal: `Autonomous withdrawal recovery: ${withdrawn.length} teams withdrew. Promote eligible waitlisted teams and rebalance groups.`,
          triggerType: 'EVENT',
          io,
        });

        return sendSuccess(req, res, {
          scenario: 'WITHDRAW_TEAMS',
          withdrawnTeams: withdrawn,
          agentRun,
        });
      }

      if (scenario === 'DISPUTED_SCREENSHOT') {
        let [match] = await query(
          `SELECT id FROM matches WHERE tournament_id = ? ORDER BY id ASC LIMIT 1`,
          [tournament.id]
        );
        if (!match) {
          await generateBalancedGroups(tournament.id, tournament.organization_id, {
            groupSize: 16,
            resetExisting: true,
          });
          const sched = await generateSchedule(tournament.id, tournament.organization_id, {
            matchesPerGroup: 1,
          });
          match = { id: sched.matches[0].id };
        }

        const sampleTeams = await query(
          `SELECT id, name FROM teams WHERE tournament_id = ? AND status = 'ACTIVE' ORDER BY id ASC LIMIT 3`,
          [tournament.id]
        );

        const simulatedExtraction = {
          thought_trace: [
            'Detected scoreboard header: BGMI Campus Masters Match #1',
            'Row 2 shows partially occluded kill digit (confidence 0.68)',
            'Row 3 includes unregistered player ID BGMI_UNREG_999',
          ],
          parsed_results: [
            {
              raw_team_name: sampleTeams[0]?.name || 'Soul Reapers',
              placement: 1,
              kills: 11,
              detected_players: ['BGMI51000001'],
              confidence: 0.97,
            },
            {
              raw_team_name: sampleTeams[1]?.name || 'GodLike Campus',
              placement: 2,
              kills: 9,
              detected_players: ['BGMI51000005'],
              confidence: 0.68,
            },
            {
              raw_team_name: sampleTeams[2]?.name || 'Entity Alpha',
              placement: 3,
              kills: 6,
              detected_players: ['BGMI_UNREG_999'],
              confidence: 0.91,
            },
          ],
          anomalies: [],
          draft_captain_notice:
            'Match #1 extraction flagged low confidence on #2 kills and an unregistered player ID on #3. Please confirm.',
        };

        const visionResult = await processVisionExtractionPayload({
          matchId: match.id,
          tournamentId: tournament.id,
          organizationId: tournament.organization_id,
          fileMeta: {
            originalName: 'demo_disputed_match1.png',
            mimeType: 'image/png',
            sizeBytes: 245760,
          },
          extractionPayload: simulatedExtraction,
          io,
        });

        return sendSuccess(req, res, {
          scenario: 'DISPUTED_SCREENSHOT',
          visionResult,
        });
      }

      return res.status(400).json({
        success: false,
        error: {
          code: 'UNKNOWN_SCENARIO',
          message: 'Supported scenarios: WITHDRAW_TEAMS, DISPUTED_SCREENSHOT',
          details: null,
        },
        requestId: req.requestId || null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
