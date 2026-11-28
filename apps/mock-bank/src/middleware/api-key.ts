import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';

/** Digest of the expected key, computed once at startup. */
const expectedDigest = createHash('sha256').update(env.MOCK_BANK_API_KEY).digest();

/**
 * Requires a valid X-Api-Key header.
 * Constant-time comparison (timingSafeEqual) prevents guessing the key from response times.
 * Both sides are hashed first so the buffers always have the same length.
 */
export const requireApiKey: RequestHandler = (req, res, next) => {
  const provided = req.get('X-Api-Key');
  const providedDigest = createHash('sha256')
    .update(provided ?? '')
    .digest();
  if (!provided || !timingSafeEqual(providedDigest, expectedDigest)) {
    res.status(401).json({
      error: { code: 'invalid_api_key', message: 'A valid API key is required.' },
    });
    return;
  }
  next();
};
