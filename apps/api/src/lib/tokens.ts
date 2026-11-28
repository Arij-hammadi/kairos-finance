import { createHash, randomBytes } from 'node:crypto';

/** 256 bits from the OS cryptographically secure random generator, cookie-safe encoding. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Tokens are stored hashed: a database leak does not yield usable sessions.
 * SHA-256 (fast) is appropriate here because tokens are high-entropy random values,
 * unlike passwords, which need a deliberately slow hash.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
