import crypto from 'node:crypto';
import { config } from '../config/env';

/**
 * API keys are encrypted at rest with AES-256-GCM. The encryption key is
 * derived from AI_ENCRYPTION_KEY, falling back to SESSION_SECRET. Changing
 * that secret invalidates stored keys, which can simply be re-entered in
 * Settings.
 */
function encryptionKey(): Buffer {
  const material =
    config.ai.encryptionKey ||
    config.sessionSecret ||
    'restaurant-intelligence-local-ai-key';
  return crypto.createHash('sha256').update(material).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

/** Returns null when the payload is malformed or was encrypted with another key. */
export function decryptSecret(payload: string): string | null {
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Safe display hint; never returns the whole secret. */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}
