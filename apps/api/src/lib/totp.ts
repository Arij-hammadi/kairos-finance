import { Secret, TOTP } from 'otpauth';
import { env } from '../config/env.js';

/**
 * TOTP (RFC 6238): 6 digits, 30-second period, HMAC-SHA1.
 * SHA-1 is required for authenticator app compatibility; its collision weakness
 * does not affect HMAC.
 */
function buildTotp(secretBase32: string, label: string): TOTP {
  return new TOTP({
    issuer: env.TOTP_ISSUER,
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });
}

/** 160-bit random secret (RFC 4226 recommendation), base32-encoded for authenticator apps. */
export function generateTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

/** otpauth:// URI encoded in the QR code scanned by the authenticator app. */
export function buildOtpauthUri(secretBase32: string, accountLabel: string): string {
  return buildTotp(secretBase32, accountLabel).toString();
}

/**
 * Verifies a code within +/- 1 period (clock drift tolerance).
 * Returns the matched time-step counter, or null if the code is invalid OR was already
 * used (counter <= lastUsedCounter): replay protection recommended by RFC 6238.
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  lastUsedCounter: number | null,
): number | null {
  const totp = buildTotp(secretBase32, 'verification');
  const delta = totp.validate({ token: code, window: 1, afterCounter: lastUsedCounter });
  if (delta === null) return null;
  return totp.counter() + delta;
}
