import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http-error.js';

/**
 * Global safety net: limits each client IP to RATE_LIMIT_MAX requests per 15 minutes.
 * Note: in-memory store (single instance); behind a proxy, "trust proxy" must be set (Step 14).
 */
export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new HttpError(429, 'rate_limited', 'Too many requests. Please try again later.'));
  },
});

/**
 * Brute-force protection for the login route: only FAILED attempts are counted
 * (skipSuccessfulRequests), so legitimate users are never locked out by their own logins.
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new HttpError(
        429,
        'too_many_login_attempts',
        'Too many failed login attempts. Please try again later.',
      ),
    );
  },
});

/**
 * Guessing protection for the current password when it is changed (Step 11g): someone using
 * a stolen session must not be able to try passwords without limit. Only failures count.
 */
export const passwordChangeRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new HttpError(
        429,
        'too_many_password_attempts',
        'Too many failed attempts. Please try again later.',
      ),
    );
  },
});

/**
 * Brute-force protection for second-factor codes, per IP. Complements the per-session
 * limit, which an attacker could otherwise reset by logging in again.
 */
export const mfaRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(
      new HttpError(
        429,
        'too_many_mfa_attempts',
        'Too many failed verification attempts. Please try again later.',
      ),
    );
  },
});
