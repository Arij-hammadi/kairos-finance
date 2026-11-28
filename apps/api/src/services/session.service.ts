import mongoose, { type Types } from 'mongoose';
import { env } from '../config/env.js';
import { generateToken, hashToken } from '../lib/tokens.js';
import { Session } from '../models/session.model.js';

export interface CreatedSession {
  /** Raw token: sent once to the client in a cookie, never stored. */
  token: string;
  expiresAt: Date;
}

/** Creates a new session. A fresh token per login prevents session fixation. */
export async function createSession(userId: Types.ObjectId): Promise<CreatedSession> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);
  await Session.create({ userId, tokenHash: hashToken(token), expiresAt });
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
