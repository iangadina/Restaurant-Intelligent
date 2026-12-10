import { describe, expect, it } from 'vitest';
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/auth';

describe('password hashing', () => {
  it('creates a salted scrypt hash', () => {
    const hash = hashPassword('correct horse battery staple');
    expect(hash.startsWith('scrypt$')).toBe(true);
  });

  it('verifies the correct password and rejects the wrong one', () => {
    const hash = hashPassword('s3cret-pass');
    expect(verifyPassword('s3cret-pass', hash)).toBe(true);
    expect(verifyPassword('not-the-password', hash)).toBe(false);
  });

  it('produces a different hash for the same password', () => {
    expect(hashPassword('same')).not.toBe(hashPassword('same'));
  });

  it('supports plaintext values for simple env configuration', () => {
    expect(verifyPassword('plain', 'plain')).toBe(true);
    expect(verifyPassword('other', 'plain')).toBe(false);
  });

  it('rejects malformed hashes and empty input', () => {
    expect(verifyPassword('anything', 'scrypt$not-hex$also-not-hex')).toBe(false);
    expect(verifyPassword('', 'plain')).toBe(false);
    expect(verifyPassword('anything', '')).toBe(false);
  });
});

describe('session tokens', () => {
  it('signs, verifies and exposes an expiry', () => {
    const { token, expiresAt } = createSessionToken();
    const payload = verifySessionToken(token);

    expect(payload?.sub).toBe('owner');
    expect(new Date(expiresAt).getTime()).toBe(payload?.exp);
  });

  it('rejects tampered or missing tokens', () => {
    const { token } = createSessionToken();

    expect(verifySessionToken(undefined)).toBeNull();
    expect(verifySessionToken('')).toBeNull();
    expect(verifySessionToken(`${token}x`)).toBeNull();
    expect(verifySessionToken(token.replace(/.$/, (char) => (char === 'a' ? 'b' : 'a')))).toBeNull();
  });
});
