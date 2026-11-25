import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http-error.js';

/**
 * Global safety net: limits each client IP to RATE_LIMIT_MAX requests per 15 minutes.
 * Sensitive routes (login, Step 5) get their own, much stricter limiter.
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
