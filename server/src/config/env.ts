import path from 'node:path';
import 'dotenv/config';

function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const config = {
  nodeEnv,
  port: numberFromEnv(process.env.PORT, 4000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/restaurant-intelligence',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  seedOnStart: (process.env.SEED_ON_START ?? 'true') !== 'false',
  serveClient: (process.env.SERVE_CLIENT ?? (nodeEnv === 'production' ? 'true' : 'false')) !== 'false',
  clientDist: process.env.CLIENT_DIST ?? path.resolve(__dirname, '../../../client/dist'),
};

export const isProduction = config.nodeEnv === 'production';
