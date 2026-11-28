import { Router, type CookieOptions } from 'express';
import { z } from 'zod';
import { type AuthResponse, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@kairos/shared';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http-error.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { loginRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth, SESSION_COOKIE } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/user.model.js';
import { createSession, deleteSession } from '../services/session.service.js';

/** Normalized email: trimmed and lowercased before format validation. */
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

/** Login only bounds the length: the policy is enforced at registration. */
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;

/** Session cookie: unreadable by JavaScript, same-site only, HTTPS-only in production. */
function sessionCookieOptions(expiresAt: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api',
    expires: expiresAt,
  };
}

/** MongoDB duplicate key error (unique index violation). */
function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), async (req, res) => {
  const { email, password } = req.body as RegisterInput;
  const passwordHash = await hashPassword(password);

  try {
    const user = await User.create({ email, passwordHash });
    req.log.info({ userId: user.id, event: 'user_registered' }, 'user registered');
    const body: AuthResponse = { user: { id: user.id, email: user.email } };
    res.status(201).json(body);
  } catch (err) {
    // The unique index is the source of truth (safe under concurrent requests).
    if (isDuplicateKeyError(err)) {
      throw new HttpError(409, 'email_taken', 'An account with this email already exists.');
    }
    throw err;
  }
});

authRouter.post('/login', loginRateLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as LoginInput;

  // The only place the password hash is ever loaded.
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await verifyPassword(user?.passwordHash ?? null, password);

  // Same response for unknown email and wrong password (no account enumeration).
  if (!user || !valid) {
    req.log.warn({ event: 'login_failed' }, 'login failed');
    throw new HttpError(401, 'invalid_credentials', 'Invalid email or password.');
  }

  const { token, expiresAt } = await createSession(user._id);
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  req.log.info({ userId: user.id, event: 'login_succeeded' }, 'login succeeded');

  const body: AuthResponse = { user: { id: user.id, email: user.email } };
  res.json(body);
});

authRouter.post('/logout', async (req, res) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token.length > 0) {
    // Server-side revocation: a copied cookie becomes useless immediately.
    await deleteSession(token);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/api' });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.auth?.userId);
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  const body: AuthResponse = { user: { id: user.id, email: user.email } };
  res.json(body);
});
