import type { FinancialContext, FinancialStatus, KairosContext } from '@kairos/shared';
import type { ContextSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { Session } from '../models/session.model.js';
import { getLinkedCustomerId, loadBankSnapshot } from './bank.service.js';
import { computeFinancialContext } from './financial-context.service.js';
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
      financial: computeFinancialContext(accounts, transactions, now),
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
  const [session, financialPart] = await Promise.all([
    Session.findById(sessionId).lean(),
    loadFinancialPart(userId, signals.at),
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
    // Tips are not recorded yet: the finance features (Step 10) will count dismissals.
    receptivity: computeReceptivity(signals.localHour, 0),
  };
}
