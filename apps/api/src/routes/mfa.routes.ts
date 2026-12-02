import { Router } from 'express';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { LoginResponse, MfaSetupResponse, MfaStatusResponse } from '@kairos/shared';
import { env } from '../config/env.js';
import { acquireSignals } from '../lib/context-signals.js';
import { decryptSecret, encryptSecret } from '../lib/encryption.js';
import { HttpError } from '../lib/http-error.js';
import { readSessionToken, setSessionCookie } from '../lib/session-cookie.js';
import { buildOtpauthUri, generateTotpSecret, verifyTotpCode } from '../lib/totp.js';
import { mfaRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth, requirePendingMfa } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/user.model.js';
import { sessionTtlHours } from '../services/adaptation.service.js';
import {
  evaluateLoginRisk,
  recordLoginEvent,
  registerDevice,
  toSessionSnapshot,
} from '../services/security-context.service.js';
import {
  createSession,
  deleteSession,
  recordFailedMfaAttempt,
  recordStepUp,
} from '../services/session.service.js';

const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'must be a 6-digit code'),
});
type CodeInput = z.infer<typeof codeSchema>;

/**
 * Atomically records a used time-step counter, only if it is newer than the last one.
 * Two concurrent requests with the same code: only one can succeed (replay protection).
 */
async function consumeCounter(userId: string, counter: number): Promise<boolean> {
  const result = await User.updateOne(
    {
      _id: userId,
      $or: [
        { mfaLastUsedCounter: null },
        { mfaLastUsedCounter: mongoose.trusted({ $lt: counter }) },
      ],
    },
    { mfaLastUsedCounter: counter },
  );
  return result.modifiedCount === 1;
}

export const mfaRouter = Router();

/** Whether two-factor authentication is on: lets the Security page offer the right action. */
mfaRouter.get('/status', requireAuth, async (req, res) => {
  const user = await User.findById(req.auth?.userId);
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  const body: MfaStatusResponse = { enabled: user.mfaEnabled };
  res.json(body);
});

/** Step 1 of enrollment: generate a secret, store it encrypted as pending, return the QR code. */
mfaRouter.post('/setup', requireAuth, async (req, res) => {
  const user = await User.findById(req.auth?.userId);
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  if (user.mfaEnabled) {
    throw new HttpError(
      409,
      'mfa_already_enabled',
      'Two-factor authentication is already enabled.',
    );
  }

  const secret = generateTotpSecret();
  // Associated data = user ID: the ciphertext cannot be moved to another account.
  user.mfaPendingSecretEnc = encryptSecret(secret, user.id);
  await user.save();

  const otpauthUri = buildOtpauthUri(secret, user.email);
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);
  req.log.info({ userId: user.id, event: 'mfa_setup_started' }, 'mfa setup started');

  // The response contains the secret: forbid any caching.
  res.setHeader('Cache-Control', 'no-store');
  const body: MfaSetupResponse = { otpauthUri, secret, qrCodeDataUrl };
  res.json(body);
});

/** Step 2 of enrollment: a first valid code proves the app is set up, then MFA is activated. */
mfaRouter.post('/enable', requireAuth, validateBody(codeSchema), async (req, res) => {
  const { code } = req.body as CodeInput;
  const user = await User.findById(req.auth?.userId).select('+mfaPendingSecretEnc');
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  if (!user.mfaPendingSecretEnc) {
    throw new HttpError(409, 'mfa_setup_required', 'Start the two-factor setup first.');
  }

  const secret = decryptSecret(user.mfaPendingSecretEnc, user.id);
  const counter = verifyTotpCode(secret, code, null);
  if (counter === null) {
    throw new HttpError(400, 'invalid_mfa_code', 'The verification code is invalid.');
  }

  user.mfaSecretEnc = user.mfaPendingSecretEnc;
  user.mfaPendingSecretEnc = undefined;
  user.mfaEnabled = true;
  user.mfaLastUsedCounter = counter;
  await user.save();

  req.log.info({ userId: user.id, event: 'mfa_enabled' }, 'mfa enabled');
  res.status(204).end();
});

/** Second factor at login: turns a pending session into a brand-new full session. */
mfaRouter.post(
  '/verify',
  mfaRateLimiter,
  requirePendingMfa,
  validateBody(codeSchema),
  async (req, res) => {
    const { code } = req.body as CodeInput;
    const auth = req.auth;
    if (!auth) {
      throw new HttpError(401, 'unauthenticated', 'Authentication required.');
    }

    const user = await User.findById(auth.userId).select('+mfaSecretEnc');
    if (!user?.mfaEnabled || !user.mfaSecretEnc) {
      throw new HttpError(401, 'unauthenticated', 'Authentication required.');
    }

    const signals = acquireSignals(req);
    const evaluation = await evaluateLoginRisk(user._id, signals);

    const secret = decryptSecret(user.mfaSecretEnc, user.id);
    const counter = verifyTotpCode(secret, code, user.mfaLastUsedCounter ?? null);

    if (counter === null || !(await consumeCounter(user.id, counter))) {
      await recordFailedMfaAttempt(auth.sessionId);
      // Counts towards "failed attempts in the last hour".
      await recordLoginEvent(user._id, signals, 'mfa_failed', evaluation);
      req.log.warn({ userId: user.id, event: 'mfa_failed' }, 'second factor failed');
      throw new HttpError(401, 'invalid_mfa_code', 'The verification code is invalid.');
    }

    // Privilege level changes: the pending token is destroyed and a new one is issued.
    const pendingToken = readSessionToken(req);
    if (pendingToken) {
      await deleteSession(pendingToken);
    }
    const { token, expiresAt } = await createSession(user._id, {
      security: toSessionSnapshot(signals, evaluation),
      ttlHours: sessionTtlHours(evaluation.risk.level, env.SESSION_TTL_HOURS),
    });
    setSessionCookie(res, token, expiresAt);

    // Fully authenticated: only now does the device become trusted.
    await recordLoginEvent(user._id, signals, 'succeeded', evaluation);
    await registerDevice(user._id, signals);

    req.log.info({ userId: user.id, event: 'login_succeeded', mfa: true }, 'login succeeded');
    const body: LoginResponse = {
      status: 'authenticated',
      user: { id: user.id, email: user.email },
    };
    res.json(body);
  },
);

/** Disabling MFA is a sensitive action: it requires a valid code (step-up). */
mfaRouter.post('/disable', requireAuth, validateBody(codeSchema), async (req, res) => {
  const { code } = req.body as CodeInput;
  const user = await User.findById(req.auth?.userId).select('+mfaSecretEnc');
  if (!user?.mfaEnabled || !user.mfaSecretEnc) {
    throw new HttpError(409, 'mfa_not_enabled', 'Two-factor authentication is not enabled.');
  }

  const secret = decryptSecret(user.mfaSecretEnc, user.id);
  const counter = verifyTotpCode(secret, code, user.mfaLastUsedCounter ?? null);
  if (counter === null || !(await consumeCounter(user.id, counter))) {
    throw new HttpError(400, 'invalid_mfa_code', 'The verification code is invalid.');
  }

  user.mfaEnabled = false;
  user.mfaSecretEnc = undefined;
  user.mfaLastUsedCounter = null;
  await user.save();

  req.log.info({ userId: user.id, event: 'mfa_disabled' }, 'mfa disabled');
  res.status(204).end();
});

/**
 * Step-up (Step 9b): a fresh code confirms that the person in a risky session is the owner.
 * Sensitive actions are then allowed for a few minutes (decideSensitiveAction).
 */
mfaRouter.post(
  '/step-up',
  mfaRateLimiter,
  requireAuth,
  validateBody(codeSchema),
  async (req, res) => {
    const { code } = req.body as CodeInput;
    const auth = req.auth;
    if (!auth) {
      throw new HttpError(401, 'unauthenticated', 'Authentication required.');
    }
    const user = await User.findById(auth.userId).select('+mfaSecretEnc');
    if (!user?.mfaEnabled || !user.mfaSecretEnc) {
      throw new HttpError(409, 'mfa_not_enabled', 'Two-factor authentication is not enabled.');
    }

    const secret = decryptSecret(user.mfaSecretEnc, user.id);
    const counter = verifyTotpCode(secret, code, user.mfaLastUsedCounter ?? null);
    if (counter === null || !(await consumeCounter(user.id, counter))) {
      req.log.warn({ userId: user.id, event: 'step_up_failed' }, 'step-up code rejected');
      throw new HttpError(400, 'invalid_mfa_code', 'The verification code is invalid.');
    }

    await recordStepUp(auth.sessionId);
    req.log.info({ userId: user.id, event: 'step_up_succeeded' }, 'step-up confirmed');
    res.status(204).end();
  },
);
