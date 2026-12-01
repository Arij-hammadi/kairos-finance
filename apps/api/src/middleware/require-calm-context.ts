import type { RequestHandler } from 'express';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { Session } from '../models/session.model.js';
import { User } from '../models/user.model.js';
import { decideSensitiveAction } from '../services/adaptation.service.js';
import { assessSessionRisk } from '../services/security-features.service.js';

/**
 * Guards a sensitive action (Step 9b): placed after requireAuth, it evaluates the risk of
 * the current request and applies decideSensitiveAction. In a risky context, the user must
 * confirm with a second factor (POST /api/auth/mfa/step-up), or is refused without one.
 */
export const requireCalmContext: RequestHandler = async (req, _res, next) => {
  const auth = req.auth;
  if (!auth) throw new HttpError(401, 'unauthenticated', 'Authentication required.');

  const [session, user] = await Promise.all([
    Session.findById(auth.sessionId).lean(),
    User.findById(auth.userId).lean(),
  ]);
  if (!session || !user) throw new HttpError(401, 'unauthenticated', 'Authentication required.');

  const signals = acquireSignals(req);
  const baseline = session.security
    ? {
        riskScore: session.security.riskScore,
        reasons: session.security.reasons,
        country: session.security.country ?? null,
        deviceIdHash: session.security.deviceIdHash ?? null,
      }
    : null;
  const risk = assessSessionRisk(baseline, signals);
  const decision = decideSensitiveAction({
    level: risk.level,
    mfaEnabled: user.mfaEnabled,
    stepUpAt: session.stepUpAt ?? null,
    now: signals.at,
  });
  const logContext = {
    userId: auth.userId,
    action: `${req.method} ${req.baseUrl}${req.route?.path ?? ''}`,
    riskLevel: risk.level,
    riskScore: risk.riskScore,
    decision: decision.action,
  };

  if (decision.action === 'block') {
    req.log.warn({ ...logContext, event: 'sensitive_action_blocked' }, decision.rationale);
    throw new HttpError(
      403,
      'action_blocked',
      'This action is not allowed in an unusual context. Sign in again from a device you have used before, or enable two-factor authentication.',
    );
  }
  if (decision.action === 'step_up') {
    req.log.info({ ...logContext, event: 'step_up_required' }, decision.rationale);
    throw new HttpError(
      403,
      'step_up_required',
      'Confirm this action with your two-factor code (POST /api/auth/mfa/step-up), then try again.',
    );
  }
  req.log.info({ ...logContext, event: 'sensitive_action_allowed' }, decision.rationale);
  next();
};
