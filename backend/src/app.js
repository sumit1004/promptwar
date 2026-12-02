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
  app.use('/api/auth', authRoutes);
  app.use('/api/organizations', orgRoutes);

  // Demo Reset Endpoint
  app.post('/api/demo/reset', async (req, res, next) => {
    try {
      const summary = await resetAndSeedDemo();
      return sendSuccess(req, res, {
        message: 'Demo workspace reset and seeded successfully.',
        summary,
      });
    } catch (err) {
      next(err);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
