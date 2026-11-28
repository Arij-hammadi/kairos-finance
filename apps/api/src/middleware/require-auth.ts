import type { RequestHandler } from 'express';
import { HttpError } from '../lib/http-error.js';
import { findActiveSession } from '../services/session.service.js';

export const SESSION_COOKIE = 'kairos_sid';

/**
 * Allows the request only with a valid, unexpired session cookie.
 * Missing, unknown and expired sessions all get the same 401 response (no hints).
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length === 0) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }

  const session = await findActiveSession(token);
  if (!session) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }

  req.auth = { userId: session.userId.toString(), sessionId: session._id.toString() };
  next();
};
