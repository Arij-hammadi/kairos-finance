import mongoose, { type Types } from 'mongoose';
import type { SecurityLevel } from '@kairos/shared';
import { env } from '../config/env.js';
import { generateToken, hashToken } from '../lib/tokens.js';
import { Session } from '../models/session.model.js';

/** A pending (second factor) session lives just long enough to type a code. */
const MFA_PENDING_TTL_MS = 5 * 60 * 1000;
/** After this many wrong codes, the pending session is destroyed. */
export const MAX_FAILED_MFA_ATTEMPTS = 5;

/** Security context recorded at login: the baseline for drift detection. */
export interface SessionSecuritySnapshot {
  riskScore: number;
  riskLevel: SecurityLevel;
  reasons: string[];
  country: string | null;
  deviceIdHash: string | null;
}

export interface CreatedSession {
  /** Raw token: sent once to the client in a cookie, never stored. */
  token: string;
  expiresAt: Date;
}

/** Creates a new session. A fresh token per login prevents session fixation. */
export async function createSession(
  userId: Types.ObjectId,
  options: { mfaPending?: boolean; security?: SessionSecuritySnapshot; ttlHours?: number } = {},
): Promise<CreatedSession> {
  const mfaPending = options.mfaPending ?? false;
  const token = generateToken();
  // The adaptation policy may shorten the session (Step 9); default from the configuration.
  const ttlHours = options.ttlHours ?? env.SESSION_TTL_HOURS;
  const ttlMs = mfaPending ? MFA_PENDING_TTL_MS : ttlHours * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  await Session.create({
    userId,
    tokenHash: hashToken(token),
    mfaPending,
    expiresAt,
    security: options.security ?? null,
  });
  return { token, expiresAt };
}

/** Returns the session for this token if it exists and has not expired. */
export async function findActiveSession(token: string) {
  return Session.findOne({
    tokenHash: hashToken(token),
    // sanitizeFilter neutralizes "$" operators by default (NoSQL injection protection).
    // mongoose.trusted() marks this operator as written by us, not by the user.
    expiresAt: mongoose.trusted({ $gt: new Date() }),
  });
}

/** Deletes the session server-side: the token becomes useless immediately. */
export async function deleteSession(token: string): Promise<void> {
  await Session.deleteOne({ tokenHash: hashToken(token) });
}

/** Counts a wrong second-factor code; destroys the pending session at the limit. */
export async function recordFailedMfaAttempt(sessionId: string): Promise<void> {
  const session = await Session.findByIdAndUpdate(
    sessionId,
    { $inc: { failedMfaAttempts: 1 } },
    { returnDocument: 'after' },
  );
  if (session && session.failedMfaAttempts >= MAX_FAILED_MFA_ATTEMPTS) {
    await Session.deleteOne({ _id: session._id });
  }
}

/** Records a second factor confirmed during the session (step-up for sensitive actions). */
export async function recordStepUp(sessionId: string): Promise<void> {
  await Session.updateOne({ _id: sessionId }, { stepUpAt: new Date() });
}
