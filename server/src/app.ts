import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config/env';
import { isDatabaseReady } from './lib/db';
import { errorHandler, notFoundHandler, requestLogger } from './middleware';
import { requireAuth } from './middleware/auth';
import { authRouter } from './routes/auth';
import { workspaceRouter } from './routes/workspace';
import { restaurantsRouter } from './routes/restaurants';
import { leadsRouter } from './routes/leads';
import { placesRouter } from './routes/places';
import { settingsRouter } from './routes/settings';
import { analyticsRouter } from './routes/analytics';
import { aiRouter } from './routes/ai';
import { researchRouter } from './routes/research';

export function createApp() {
  const app = express();

  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.use(
    helmet({
      // The SPA loads Leaflet tiles and Google Fonts; a strict default CSP would
      // block them. Security headers other than CSP are still applied.
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      // OpenStreetMap tiles require a valid Referer from web pages. Helmet's
      // default `no-referrer` strips it, which gets the tile requests blocked.
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.get('/health', (_req, res) => {
    res.json({
      status: isDatabaseReady() ? 'ok' : 'degraded',
      database: isDatabaseReady() ? 'connected' : 'disconnected',
      uptime: Math.round(process.uptime()),
      environment: config.nodeEnv,
    });
  });

  // Authentication endpoints must stay reachable without a session.
  app.use('/api/auth', authRouter);

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Slow down and try again shortly.' },
  });
  app.use('/api', apiLimiter);
  app.use('/api', requireAuth);

  app.get('/api', (_req, res) => {
    res.json({
      name: 'Restaurant Intelligence API',
      version: '1.0.0',
      endpoints: {
        workspace: '/api/workspace',
        reset: 'POST /api/workspace/reset',
        restaurants: '/api/restaurants',
        leads: '/api/leads',
        places: '/api/places/search',
        settings: '/api/settings',
        analytics: '/api/analytics/summary',
        ai: '/api/ai/config',
        research: '/api/research/venue',
      },
    });
  });

  app.use('/api/workspace', workspaceRouter);
  app.use('/api/restaurants', restaurantsRouter);
  app.use('/api/leads', leadsRouter);
  app.use('/api/places', placesRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/analytics', analyticsRouter);

  // Web research fetches third-party pages, so it gets a tighter budget.
  const researchLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many research requests. Wait a minute and try again.' },
  });
  app.use('/api/research', researchLimiter, researchRouter);

  // The copilot is the most expensive endpoint, so it gets its own limit.
  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many copilot requests. Wait a minute and try again.' },
  });
  app.use('/api/ai', aiLimiter, aiRouter);

  // In production the API can serve the built client as a single deployable.
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (config.serveClient && fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(indexHtml);
    });
    console.log(`[api] serving client build from ${config.clientDist}`);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
