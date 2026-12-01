import type { Request, RequestHandler } from 'express';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { clearSessionCookie, readSessionToken } from '../lib/session-cookie.js';
import { Session } from '../models/session.model.js';
import { shouldRevokeSession } from '../services/adaptation.service.js';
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
export const requireAuth: RequestHandler = async (req, res, next) => {
  const session = await loadSession(req);
  if (session.mfaPending) {
    throw new HttpError(401, 'mfa_required', 'Two-factor verification required.');
  }
  // Continuous session control (Step 9b): a cookie replayed from another device is revoked.
  const loginDevice = session.security?.deviceIdHash ?? null;
  if (shouldRevokeSession(loginDevice, acquireSignals(req).deviceIdHash)) {
    await Session.deleteOne({ _id: session._id });
    clearSessionCookie(res);
    req.log.warn(
      { userId: session.userId.toString(), event: 'session_revoked', reason: 'device_changed' },
      'session used from another device: revoked',
    );
    throw new HttpError(
      401,
      'session_revoked',
      'This session was used from another device and has been closed. Please sign in again.',
    );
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
