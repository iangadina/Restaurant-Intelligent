import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { config, authRequired, isProduction } from '../config/env';

const SCRYPT_PREFIX = 'scrypt';
const SESSION_SUBJECT = 'owner';

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

/** Creates a salted scrypt hash safe to store in AUTH_PASSWORD_HASH. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${SCRYPT_PREFIX}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** Verifies a password against an scrypt hash, falling back to plaintext envs. */
export function verifyPassword(password: string, stored: string): boolean {
  if (!password || !stored) return false;

  if (stored.startsWith(`${SCRYPT_PREFIX}$`)) {
    const [, saltHex, hashHex] = stored.split('$');
    if (!saltHex || !hashHex) return false;
    try {
      const salt = Buffer.from(saltHex, 'hex');
      const expected = Buffer.from(hashHex, 'hex');
      if (expected.length === 0) return false;
      const actual = crypto.scryptSync(password, salt, expected.length);
      return crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  const actual = Buffer.from(password);
  const expected = Buffer.from(stored);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** Derives a stable secret when SESSION_SECRET is omitted outside production. */
function sessionSecret(): string {
  if (config.sessionSecret) return config.sessionSecret;
  if (isProduction) {
    throw new Error('SESSION_SECRET is required to sign sessions in production');
  }
  return crypto
    .createHash('sha256')
    .update(`restaurant-intelligence:${config.authPasswordHash || config.authPassword || 'dev'}`)
    .digest('hex');
}

function sign(value: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

export function createSessionToken(): { token: string; expiresAt: string } {
  const now = Date.now();
  const exp = now + Math.max(1, config.sessionTtlHours) * 60 * 60 * 1000;
  const payload: SessionPayload = { sub: SESSION_SUBJECT, iat: now, exp };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const token = `${body}.${sign(body, sessionSecret())}`;
  return { token, expiresAt: new Date(exp).toISOString() };
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;

  const expected = sign(body, sessionSecret());
  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (payload.sub !== SESSION_SUBJECT) return null;
    if (!Number.isFinite(payload.exp) || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function cookieOptions(req: Request, maxAgeSeconds?: number) {
  return {
    httpOnly: true as const,
    sameSite: 'lax' as const,
    secure: req.secure,
    path: '/',
    ...(maxAgeSeconds !== undefined ? { maxAge: maxAgeSeconds * 1000 } : {}),
  };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAge = Math.max(1, config.sessionTtlHours) * 60 * 60;
  res.cookie(config.sessionCookieName, token, cookieOptions(req, maxAge));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(config.sessionCookieName, cookieOptions(req));
}

export function readSession(req: Request): SessionPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[config.sessionCookieName]);
}

/** True when the request may proceed (open dev mode, or a valid session). */
export function isAuthenticated(req: Request): boolean {
  if (!authRequired) return true;
  return Boolean(readSession(req));
}
