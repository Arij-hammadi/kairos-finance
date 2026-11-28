import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';

/** Single source of truth for the session cookie (security flags must never diverge). */
export const SESSION_COOKIE = 'kairos_sid';
const COOKIE_PATH = '/api';

/** Unreadable by JavaScript, same-site only, API paths only, HTTPS-only in production. */
export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  const options: CookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: COOKIE_PATH,
    expires: expiresAt,
  };
  res.cookie(SESSION_COOKIE, token, options);
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: COOKIE_PATH });
}

/** Returns the raw session token from the request, or null if absent. */
export function readSessionToken(req: Request): string | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' && token.length > 0 ? token : null;
}
