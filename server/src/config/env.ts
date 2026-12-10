import path from 'node:path';
import 'dotenv/config';

function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value !== 'false';
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const config = {
  nodeEnv,
  port: numberFromEnv(process.env.PORT, 4000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/restaurant-intelligence',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  seedOnStart: boolFromEnv(process.env.SEED_ON_START, true),
  serveClient: boolFromEnv(
    process.env.SERVE_CLIENT,
    nodeEnv === 'production',
  ),
  clientDist: process.env.CLIENT_DIST ?? path.resolve(__dirname, '../../../client/dist'),
  trustProxy: boolFromEnv(process.env.TRUST_PROXY, true),

  // Single-user authentication. Provide either a plaintext password (hashed in
  // memory at boot) or a pre-computed scrypt hash. Auth is disabled only when
  // neither is set, and production refuses to start in that state unless
  // AUTH_DISABLED=true is explicitly set.
  authPassword: (process.env.AUTH_PASSWORD ?? '').trim(),
  authPasswordHash: (process.env.AUTH_PASSWORD_HASH ?? '').trim(),
  authDisabled: boolFromEnv(process.env.AUTH_DISABLED, false),
  sessionSecret: (process.env.SESSION_SECRET ?? '').trim(),
  sessionTtlHours: numberFromEnv(process.env.SESSION_TTL_HOURS, 24 * 7),
  sessionCookieName: (process.env.SESSION_COOKIE_NAME ?? 'ri_session').trim() || 'ri_session',

  // Live discovery. Without a key the server falls back to bundled demo venues.
  googlePlacesApiKey: (process.env.GOOGLE_PLACES_API_KEY ?? '').trim(),
  placesCacheTtlMs: numberFromEnv(process.env.PLACES_CACHE_TTL_MS, 5 * 60 * 1000),
};

export const isProduction = config.nodeEnv === 'production';

/** Auth is enforced whenever a password is configured and not explicitly disabled. */
export const authRequired =
  !config.authDisabled && Boolean(config.authPassword || config.authPasswordHash);

/** Validates security-critical configuration at startup. */
export function assertSecurityConfig(): void {
  if (!isProduction) return;
  if (!authRequired && !config.authDisabled) {
    throw new Error(
      'Refusing to start in production without authentication. Set AUTH_PASSWORD or AUTH_PASSWORD_HASH, or explicitly set AUTH_DISABLED=true for a trusted local-only instance.',
    );
  }
  if (authRequired && !config.sessionSecret) {
    throw new Error(
      'SESSION_SECRET is required in production when authentication is enabled. Use a long random string.',
    );
  }
}
