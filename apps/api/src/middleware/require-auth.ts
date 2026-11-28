import type { Request, RequestHandler } from 'express';
import { HttpError } from '../lib/http-error.js';
import { readSessionToken } from '../lib/session-cookie.js';
import { findActiveSession } from '../services/session.service.js';

/** Loads the active session from the cookie, or fails with a generic 401 (no hints). */
async function loadSession(req: Request) {
  const token = readSessionToken(req);
  const session = token ? await findActiveSession(token) : null;
  if (!session) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  return session;
}

/** Fully authenticated sessions only: a pending second factor grants nothing. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const session = await loadSession(req);
  if (session.mfaPending) {
    throw new HttpError(401, 'mfa_required', 'Two-factor verification required.');
  }
  req.auth = { userId: session.userId.toString(), sessionId: session._id.toString() };
  next();
};

/** Pending second-factor sessions only (guards /mfa/verify). */
export const requirePendingMfa: RequestHandler = async (req, _res, next) => {
  const session = await loadSession(req);
  if (!session.mfaPending) {
    throw new HttpError(409, 'mfa_not_pending', 'No two-factor verification is pending.');
  }
  req.auth = { userId: session.userId.toString(), sessionId: session._id.toString() };
  next();
};
