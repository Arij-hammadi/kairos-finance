import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Authenticated encryption for secrets at rest (AES-256-GCM).
 * Output format: "v1.<iv>.<authTag>.<ciphertext>" (base64url parts).
 * The version prefix allows key rotation later without breaking stored data.
 */
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit nonce, recommended for GCM; random for every encryption
const AUTH_TAG_LENGTH = 16; // full-length tag; explicit to reject truncated tags
const FORMAT_VERSION = 'v1';

const key = Buffer.from(env.TOTP_ENCRYPTION_KEY, 'base64');

/**
 * Encrypts a secret. associatedData (e.g. the user ID) is authenticated but not encrypted:
 * the ciphertext only decrypts with the same associated data, so it cannot be moved
 * to another account.
 */
export function encryptSecret(plaintext: string, associatedData: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  cipher.setAAD(Buffer.from(associatedData, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    FORMAT_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

/** Decrypts and verifies integrity. Throws if the data, tag or associated data was altered. */
export function decryptSecret(payload: string, associatedData: string): string {
  const [version, iv, authTag, ciphertext] = payload.split('.');
  if (version !== FORMAT_VERSION || !iv || !authTag || !ciphertext) {
    throw new Error('Unsupported encrypted payload format');
  }
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'), {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAAD(Buffer.from(associatedData, 'utf8'));
  decipher.setAuthTag(Buffer.from(authTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
