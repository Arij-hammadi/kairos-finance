import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  type AuthResponse,
  type ChangePasswordResponse,
  type LoginResponse,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type SecurityLevel,
} from '@kairos/shared';
import { env } from '../config/env.js';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from '../lib/session-cookie.js';
import { loginRateLimiter, passwordChangeRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { requireCalmContext } from '../middleware/require-calm-context.js';
import { validateBody } from '../middleware/validate.js';
import { Session } from '../models/session.model.js';
import { User } from '../models/user.model.js';
import { decideLogin } from '../services/adaptation.service.js';
import {
  evaluateLoginRisk,
  recordLoginEvent,
  registerDevice,
  toSessionSnapshot,
} from '../services/security-context.service.js';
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

/** The new password follows the registration policy and must differ from the current one. */
const changePasswordSchema = z
  .strictObject({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  })
  .refine((input) => input.newPassword !== input.currentPassword, {
    message: 'must be different from the current password',
    path: ['newPassword'],
  });

type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** MongoDB duplicate key error (unique index violation). */
function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

/** Runs a task without delaying the response; failures are logged, never thrown. */
function inBackground(req: Request, task: Promise<unknown>): void {
  task.catch((err: unknown) => req.log.error({ err }, 'background task failed'));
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
  const signals = acquireSignals(req);

  // The only place the password hash is ever loaded.
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await verifyPassword(user?.passwordHash ?? null, password);

  // Same response for unknown email and wrong password (no account enumeration).
  if (!user || !valid) {
    if (user) {
      // Recorded in the background: awaiting it would make wrong passwords on existing
      // accounts slower than unknown emails, re-opening enumeration through timing.
      inBackground(
        req,
        evaluateLoginRisk(user._id, signals).then((evaluation) =>
          recordLoginEvent(user._id, signals, 'failed_password', evaluation),
        ),
      );
    }
    req.log.warn({ event: 'login_failed' }, 'login failed');
    throw new HttpError(401, 'invalid_credentials', 'Invalid email or password.');
  }

  // Context-aware risk evaluation (never returned to the client: no hints for attackers).
  const evaluation = await evaluateLoginRisk(user._id, signals);

  // ADAPTATION (R4): the context decides what happens, not only the account settings.
  const decision = decideLogin({
    level: evaluation.risk.level,
    isNewDevice: evaluation.features.isNewDevice,
    mfaEnabled: user.mfaEnabled,
    defaultTtlHours: env.SESSION_TTL_HOURS,
  });
  const logContext = {
    userId: user.id,
    riskLevel: evaluation.risk.level,
    riskScore: evaluation.risk.riskScore,
    decision: decision.action,
    sessionTtlHours: decision.sessionTtlHours,
  };

  if (decision.action === 'block') {
    // Never recorded as a success: an attacker's context can never become "usual".
    await recordLoginEvent(user._id, signals, 'blocked', evaluation);
    req.log.warn({ ...logContext, event: 'login_blocked' }, decision.rationale);
    throw new HttpError(
      403,
      'login_blocked',
      'This sign-in looks unusual and was blocked. Sign in from a device you have used before, or enable two-factor authentication.',
    );
  }

  if (decision.action === 'challenge') {
    // Pending session: grants access to /mfa/verify only, for 5 minutes.
    const { token, expiresAt } = await createSession(user._id, { mfaPending: true });
    setSessionCookie(res, token, expiresAt);
    // The device is NOT registered yet: the second factor must succeed first.
    await recordLoginEvent(user._id, signals, 'mfa_challenged', evaluation);
    req.log.info({ ...logContext, event: 'login_mfa_challenge' }, decision.rationale);
    const body: LoginResponse = { status: 'mfa_required' };
    res.json(body);
    return;
  }

  const { token, expiresAt } = await createSession(user._id, {
    security: toSessionSnapshot(signals, evaluation),
    ttlHours: decision.sessionTtlHours,
  });
  setSessionCookie(res, token, expiresAt);
  await recordLoginEvent(user._id, signals, 'succeeded', evaluation);
  await registerDevice(user._id, signals);
  req.log.info({ ...logContext, event: 'login_succeeded' }, decision.rationale);
  const body: LoginResponse = { status: 'authenticated', user: { id: user.id, email: user.email } };
  res.json(body);
});

authRouter.post('/logout', async (req, res) => {
  const token = readSessionToken(req);
  if (token) {
    // Server-side revocation: a copied cookie becomes useless immediately.
    await deleteSession(token);
  }
  clearSessionCookie(res);
  res.status(204).end();
});

/**
 * Change of password (Step 11g). Sensitive: in an unusual session a code is asked first
 * (requireCalmContext, ADR 0026), and the current password is checked again. Then every
 * session of the account ends, this one included, and this browser gets a new session:
 * whoever knew the old password or copied an old cookie loses access at once.
 * The rate limiter comes after requireCalmContext, so a step-up request is not counted.
 */
authRouter.post(
  '/password',
  requireAuth,
  requireCalmContext,
  passwordChangeRateLimiter,
  validateBody(changePasswordSchema),
  async (req, res) => {
    const auth = req.auth;
    if (!auth) throw new HttpError(401, 'unauthenticated', 'Authentication required.');
    const { currentPassword, newPassword } = req.body as ChangePasswordInput;

    const [user, current] = await Promise.all([
      User.findById(auth.userId).select('+passwordHash'),
      Session.findById(auth.sessionId).lean(),
    ]);
    if (!user || !current) throw new HttpError(401, 'unauthenticated', 'Authentication required.');
    if (!(await verifyPassword(user.passwordHash ?? null, currentPassword))) {
      req.log.warn({ userId: auth.userId, event: 'password_change_failed' }, 'wrong password');
      // Not 401: the session is still valid, only the password typed is wrong.
      throw new HttpError(400, 'wrong_password', 'Your current password is not correct.');
    }

    await User.updateOne({ _id: user._id }, { passwordHash: await hashPassword(newPassword) });

    // A new session after a change of credentials (OWASP): every old cookie stops working.
    const { deletedCount } = await Session.deleteMany({ userId: user._id });
    const remainingHours = Math.max(0.1, (current.expiresAt.getTime() - Date.now()) / 3_600_000);
    const security = current.security
      ? {
          riskScore: current.security.riskScore,
          riskLevel: current.security.riskLevel as SecurityLevel,
          reasons: current.security.reasons,
          country: current.security.country ?? null,
          deviceIdHash: current.security.deviceIdHash ?? null,
        }
      : undefined;
    const { token, expiresAt } = await createSession(user._id, {
      security,
      ttlHours: remainingHours,
    });
    setSessionCookie(res, token, expiresAt);

    // Never the password, only what happened. This session is not counted as signed out.
    const signedOutSessions = Math.max(0, deletedCount - 1);
    req.log.info(
      { userId: auth.userId, event: 'password_changed', signedOutSessions },
      'password changed',
    );
    const body: ChangePasswordResponse = { signedOutSessions };
    res.json(body);
  },
);

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.auth?.userId);
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  const body: AuthResponse = { user: { id: user.id, email: user.email } };
  res.json(body);
});
