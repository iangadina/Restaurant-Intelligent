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

export type AiProviderName = 'openai' | 'cerebras' | 'gemini' | 'ollama' | 'mock' | 'none';

interface AiPreset {
  baseUrl: string;
  model: string;
  requiresKey: boolean;
}

/** OpenAI-compatible endpoints. One client implementation covers all of them. */
export const AI_PRESETS: Record<Exclude<AiProviderName, 'none'>, AiPreset> = {
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true,
  },
  cerebras: {
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'qwen-3.8-27b',
    requiresKey: true,
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    requiresKey: true,
  },
  ollama: {
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.1',
    requiresKey: false,
  },
  mock: {
    baseUrl: '',
    model: 'mock-copilot',
    requiresKey: false,
  },
};

function envKeyForProvider(provider: AiProviderName): string {
  switch (provider) {
    case 'openai':
      return (process.env.OPENAI_API_KEY ?? '').trim();
    case 'cerebras':
      return (process.env.CEREBRAS_API_KEY ?? '').trim();
    case 'gemini':
      return (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_AI_API_KEY ?? '').trim();
    default:
      return '';
  }
}

function resolveAiProvider(): AiProviderName {
  const explicit = (process.env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (explicit) {
    if (explicit === 'none') return 'none';
    if (explicit in AI_PRESETS) return explicit as AiProviderName;
    throw new Error(
      `AI_PROVIDER must be one of: none, ${Object.keys(AI_PRESETS).join(', ')}`,
    );
  }
  if (envKeyForProvider('cerebras')) return 'cerebras';
  if (envKeyForProvider('openai')) return 'openai';
  if (envKeyForProvider('gemini')) return 'gemini';
  return 'none';
}

const aiProvider = resolveAiProvider();
const aiPreset = aiProvider === 'none' ? null : AI_PRESETS[aiProvider];
const aiApiKey = ((process.env.AI_API_KEY ?? '').trim() || envKeyForProvider(aiProvider)).trim();

export const config = {
  nodeEnv,
  port: numberFromEnv(process.env.PORT, 4000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/restaurant-intelligence',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  // Demo fixtures are opt-in. A live workspace starts empty and is filled from
  // discovery so fictional venues never masquerade as real leads.
  seedDemoData: boolFromEnv(process.env.SEED_DEMO_DATA, false),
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
  // SerpAPI provides live Google Maps discovery and general web search when
  // Google Places is unavailable.
  serpApiKey: (process.env.SERPAPI_API_KEY ?? '').trim(),
  serpApiTimeoutMs: numberFromEnv(process.env.SERPAPI_TIMEOUT_MS, 12_000),
  serpApiMaxResults: Math.min(
    100,
    Math.max(20, numberFromEnv(process.env.SERPAPI_MAX_RESULTS, 100)),
  ),
  // Full-city discovery sweep: pages fetched per neighbourhood and how many
  // SerpAPI queries run concurrently. One page per area is usually enough
  // because each query is already geographically narrow.
  sweepPagesPerArea: Math.min(
    3,
    Math.max(1, numberFromEnv(process.env.DISCOVERY_SWEEP_PAGES, 1)),
  ),
  sweepConcurrency: Math.min(
    4,
    Math.max(1, numberFromEnv(process.env.DISCOVERY_SWEEP_CONCURRENCY, 2)),
  ),

  // Public-web research for leads. Website fetches are server-side only.
  research: {
    cacheTtlMs: numberFromEnv(process.env.RESEARCH_CACHE_TTL_MS, 24 * 60 * 60 * 1000),
    timeoutMs: numberFromEnv(process.env.RESEARCH_TIMEOUT_MS, 8000),
    respectRobots: boolFromEnv(process.env.RESEARCH_RESPECT_ROBOTS, true),
  },

  // AI copilot. These values are the server-side fallback; the owner can
  // override provider, model, base URL and API key from Settings (stored in
  // MongoDB, encrypted at rest).
  ai: {
    provider: aiProvider,
    baseUrl: ((process.env.AI_BASE_URL ?? '').trim() || aiPreset?.baseUrl || '').replace(/\/+$/, ''),
    model: (process.env.AI_MODEL ?? '').trim() || aiPreset?.model || '',
    apiKey: aiApiKey,
    enabled:
      aiProvider !== 'none' &&
      (!aiPreset?.requiresKey || Boolean(aiApiKey)),
    temperature: numberFromEnv(process.env.AI_TEMPERATURE, 0.3),
    maxOutputTokens: numberFromEnv(process.env.AI_MAX_OUTPUT_TOKENS, 800),
    maxIterations: numberFromEnv(process.env.AI_MAX_ITERATIONS, 4),
    contextMessages: numberFromEnv(process.env.AI_CONTEXT_MESSAGES, 12),
    encryptionKey: (process.env.AI_ENCRYPTION_KEY ?? '').trim(),
  },
};

export function envApiKeyForProvider(provider: AiProviderName): string {
  return envKeyForProvider(provider);
}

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
