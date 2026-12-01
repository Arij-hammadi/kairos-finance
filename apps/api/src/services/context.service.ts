import mongoose from 'mongoose';
import type { FinancialContext, FinancialStatus, KairosContext } from '@kairos/shared';
import type { ContextSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { NudgeDismissal } from '../models/nudge-dismissal.model.js';
import { Session } from '../models/session.model.js';
import { getLinkedCustomerId, loadBankSnapshot } from './bank.service.js';
import { buildFinancialContext } from './budget.service.js';
import { computeReceptivity } from './receptivity.service.js';
import { assessSessionRisk } from './security-features.service.js';

interface FinancialPart {
  financial: FinancialContext | null;
  financialStatus: FinancialStatus;
}

/**
 * Financial part with graceful degradation: a missing or unavailable bank
 * must never prevent the rest of the context (security first) from being evaluated.
 * Only the two expected failures are converted; any other error still propagates.
 */
async function loadFinancialPart(userId: string, now: Date): Promise<FinancialPart> {
  try {
    const customerId = await getLinkedCustomerId(userId);
    const { accounts, transactions } = await loadBankSnapshot(customerId, now);
    return {
      financial: await buildFinancialContext(userId, accounts, transactions, now),
      financialStatus: 'available',
    };
  } catch (err) {
    if (err instanceof HttpError && err.code === 'bank_not_linked') {
      return { financial: null, financialStatus: 'bank_not_linked' };
    }
    if (err instanceof HttpError && err.status >= 500) {
      return { financial: null, financialStatus: 'bank_unavailable' };
    }
    throw err;
  }
}

/**
 * Context Engine entry point (R2, R3): assembles the unified context of the
 * current request from the session baseline, the live signals and the bank data.
 */
export async function buildKairosContext(
  userId: string,
  sessionId: string,
  signals: ContextSignals,
): Promise<KairosContext> {
  const [session, financialPart, dismissedLast24h] = await Promise.all([
    Session.findById(sessionId).lean(),
    loadFinancialPart(userId, signals.at),
    NudgeDismissal.countDocuments({
      userId,
      // Server-written operator, explicitly trusted (sanitizeFilter is on in db/mongo.ts).
      at: mongoose.trusted({ $gt: new Date(signals.at.getTime() - 24 * 60 * 60 * 1000) }),
    }),
  ]);

  const baseline = session?.security
    ? {
        riskScore: session.security.riskScore,
        reasons: session.security.reasons,
        country: session.security.country ?? null,
        deviceIdHash: session.security.deviceIdHash ?? null,
      }
    : null;

  return {
    userId,
    evaluatedAt: signals.at.toISOString(),
    security: assessSessionRisk(baseline, signals),
    ...financialPart,
    // Dismissed coach messages over the last 24 hours (Step 10d).
    receptivity: computeReceptivity(signals.localHour, dismissedLast24h),
  };
}
