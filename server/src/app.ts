import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config/env';
import { isDatabaseReady } from './lib/db';
import { errorHandler, notFoundHandler, requestLogger } from './middleware';
import { workspaceRouter } from './routes/workspace';
import { restaurantsRouter } from './routes/restaurants';
import { leadsRouter } from './routes/leads';
import { settingsRouter } from './routes/settings';
import { analyticsRouter } from './routes/analytics';

export function createApp() {
  const app = express();

  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.set('trust proxy', 1);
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

  app.get('/api', (_req, res) => {
    res.json({
      name: 'Restaurant Intelligence API',
      version: '1.0.0',
      endpoints: {
        workspace: '/api/workspace',
        reset: 'POST /api/workspace/reset',
        restaurants: '/api/restaurants',
        leads: '/api/leads',
        settings: '/api/settings',
        analytics: '/api/analytics/summary',
      },
    });
  });

  app.use('/api/workspace', workspaceRouter);
  app.use('/api/restaurants', restaurantsRouter);
  app.use('/api/leads', leadsRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/analytics', analyticsRouter);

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
