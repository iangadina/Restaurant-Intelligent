import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The security checks read process.env at module load, so each case resets the
 * module registry and stubs env before importing the config.
 */
describe('security configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('leaves auth off for a local instance without a password', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AUTH_PASSWORD', '');
    vi.stubEnv('AUTH_PASSWORD_HASH', '');
    vi.stubEnv('AUTH_DISABLED', 'false');

    const env = await import('../src/config/env');
    expect(env.authRequired).toBe(false);
    expect(() => env.assertSecurityConfig()).not.toThrow();
  });

  it('requires auth once a password is configured', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AUTH_PASSWORD', 'secret');

    const env = await import('../src/config/env');
    expect(env.authRequired).toBe(true);
  });

  it('honours an explicit AUTH_DISABLED flag', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AUTH_PASSWORD', 'secret');
    vi.stubEnv('AUTH_DISABLED', 'true');

    const env = await import('../src/config/env');
    expect(env.authRequired).toBe(false);
  });

  it('refuses to start in production without authentication', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_PASSWORD', '');
    vi.stubEnv('AUTH_PASSWORD_HASH', '');
    vi.stubEnv('AUTH_DISABLED', 'false');
    vi.stubEnv('SESSION_SECRET', '');

    const env = await import('../src/config/env');
    expect(() => env.assertSecurityConfig()).toThrow(/without authentication/i);
  });

  it('refuses production auth without a session secret', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_PASSWORD', 'secret');
    vi.stubEnv('SESSION_SECRET', '');

    const env = await import('../src/config/env');
    expect(() => env.assertSecurityConfig()).toThrow(/SESSION_SECRET/);
  });

  it('accepts production auth with a session secret', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_PASSWORD', 'secret');
    vi.stubEnv('SESSION_SECRET', 'a'.repeat(48));

    const env = await import('../src/config/env');
    expect(env.authRequired).toBe(true);
    expect(() => env.assertSecurityConfig()).not.toThrow();
  });
});
