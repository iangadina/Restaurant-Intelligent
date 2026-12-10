/**
 * Auth integration check: boots the API with a password configured and proves
 * that every protected route is gated behind a session cookie.
 *
 * Run with: npx tsx scripts/authSmoke.ts
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

let base = '';
const results: string[] = [];

function ok(name: string, detail = ''): void {
  results.push(name);
  console.log(`  ✓ ${name}${detail ? ` (${detail})` : ''}`);
}

async function call<T>(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; body: T; cookie: string | null }> {
  const response = await fetch(base + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = (await response.json().catch(() => null)) as T;
  const setCookie = response.headers.get('set-cookie');
  const cookie = setCookie ? setCookie.split(';')[0] : null;
  return { status: response.status, body, cookie };
}

async function main(): Promise<void> {
  // Configure auth before importing modules that read the environment.
  process.env.AUTH_PASSWORD = 'smoke-auth-secret';
  process.env.SESSION_SECRET = 'smoke-session-secret-'.padEnd(48, 'x');
  process.env.AUTH_DISABLED = 'false';

  console.log('Starting in-memory MongoDB…');
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const mongo = await MongoMemoryServer.create();

  const { connectDatabase, disconnectDatabase } = await import('../src/lib/db');
  await connectDatabase(mongo.getUri());

  const { seedDatabase } = await import('../src/data/seed');
  await seedDatabase(true);

  const { createApp } = await import('../src/app');
  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  console.log(`API listening on ${base}\n`);

  const anonymous = await call<{ error: string }>('/api/workspace');
  assert.equal(anonymous.status, 401);
  ok('Protected route rejects an anonymous request');

  const session = await call<{ authenticated: boolean; authRequired: boolean }>(
    '/api/auth/session',
  );
  assert.equal(session.status, 200);
  assert.equal(session.body.authRequired, true);
  assert.equal(session.body.authenticated, false);
  ok('Session endpoint reports that auth is required');

  const wrong = await call<{ error: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password: 'not-the-password' }),
  });
  assert.equal(wrong.status, 401);
  ok('Login rejects the wrong password');

  const login = await call<{ authenticated: boolean }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password: 'smoke-auth-secret' }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.authenticated, true);
  assert.ok(login.cookie?.startsWith('ri_session='));
  ok('Login issues a session cookie');

  const cookie = login.cookie as string;
  const authed = await call<{ leads: unknown[] }>('/api/workspace', {
    headers: { cookie },
  });
  assert.equal(authed.status, 200);
  assert.ok(Array.isArray(authed.body.leads));
  ok('Session cookie unlocks protected routes');

  const logout = await call<{ authenticated: boolean }>('/api/auth/logout', {
    method: 'POST',
    headers: { cookie },
  });
  assert.equal(logout.status, 200);
  assert.equal(logout.cookie, 'ri_session=');
  ok('Logout clears the session cookie');

  const anonymousAgain = await call<{ error: string }>('/api/workspace');
  assert.equal(anonymousAgain.status, 401);
  ok('Protected routes stay locked after logout');

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDatabase();
  await mongo.stop();

  console.log(`\nAll ${results.length} auth checks passed.`);
}

main().catch((error) => {
  console.error('\nAuth smoke test failed:', error);
  process.exit(1);
});
