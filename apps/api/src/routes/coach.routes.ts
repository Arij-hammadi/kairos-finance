import { Router } from 'express';
import mongoose from 'mongoose';
import type {
  CategorySpending,
  CoachResponse,
  MonthlyCashflow,
  SpendingCategory,
} from '@kairos/shared';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { Goal } from '../models/goal.model.js';
import { LoginEvent } from '../models/login-event.model.js';
import { NudgeDismissal } from '../models/nudge-dismissal.model.js';
import {
  ANALYSIS_WINDOW_DAYS,
  getLinkedCustomerId,
  loadBankSnapshot,
} from '../services/bank.service.js';
import {
  SNOOZE_DAYS,
  arbitrate,
  daysSince,
  proposeNudges,
  type CoachGoal,
} from '../services/coach.service.js';
import { buildKairosContext } from '../services/context.service.js';
import { payCycleStart } from '../services/financial-context.service.js';
import { applyIncome, loadIncomeSettings } from '../services/income.service.js';
import {
  computeMonthlyCashflow,
  planGoals,
  toIsoDay,
  type GoalFacts,
} from '../services/goal-planning.service.js';
import {
  enrichTransactions,
  summarizeSpendingByCategory,
} from '../services/transaction-insights.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Keys look like "goal:<id>:behind" or "category:restaurants" (no free text stored). */
const NUDGE_KEY_PATTERN = /^[a-z]+(?::[a-z0-9-]+){1,3}$/;
/** Abuse limit: dismissals stored per user and per day. */
const MAX_DISMISSALS_PER_DAY = 100;

/** Bank-derived parts of the coach input; empty when the bank is not available. */
async function loadBankInsights(
  userId: string,
  now: Date,
  timezone: string,
): Promise<{ cashflow: MonthlyCashflow | null; categories: CategorySpending[] | null }> {
  const customerId = await getLinkedCustomerId(userId);
  const { accounts, transactions } = await loadBankSnapshot(customerId, now);
  const enriched = await enrichTransactions(accounts, transactions, {
    now,
    days: ANALYSIS_WINDOW_DAYS,
    timezone,
    scoreAnomalies: false,
  });
  return {
    cashflow: applyIncome(
      computeMonthlyCashflow(accounts, transactions, now),
      await loadIncomeSettings(userId),
    ),
    // Without the AI categorizer, categories are unknown: no category advice at all.
    categories: enriched.models.categorizer
      ? summarizeSpendingByCategory(enriched.transactions, now)
      : null,
  };
}

/** Savings coach (Step 10d): advice adapted to the context, shown at the right moment. */
export const coachRouter = Router();
coachRouter.use(requireAuth);

coachRouter.get('/', async (req, res) => {
  const auth = req.auth;
  if (!auth) throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  const signals = acquireSignals(req);
  const now = signals.at;

  const [context, goalDocs, lastBlocked, dismissals] = await Promise.all([
    buildKairosContext(auth.userId, auth.sessionId, signals),
    Goal.find({ userId: auth.userId }).sort({ targetDate: 1 }).lean(),
    LoginEvent.findOne({
      userId: auth.userId,
      outcome: 'blocked',
      // Server-written operators, explicitly trusted (sanitizeFilter is on in db/mongo.ts).
      at: mongoose.trusted({ $gt: new Date(now.getTime() - 7 * DAY_MS) }),
    })
      .sort({ at: -1 })
      .lean(),
    NudgeDismissal.find({
      userId: auth.userId,
      at: mongoose.trusted({ $gt: new Date(now.getTime() - SNOOZE_DAYS * DAY_MS) }),
    }).lean(),
  ]);

  const insights =
    context.financialStatus === 'available'
      ? await loadBankInsights(auth.userId, now, signals.effectiveTimezone)
      : { cashflow: null, categories: null };

  const facts: GoalFacts[] = goalDocs.map((doc) => ({
    id: String(doc._id),
    targetMinor: doc.targetMinor,
    savedMinor: doc.savedMinor,
    initialSavedMinor: doc.initialSavedMinor,
    targetDate: doc.targetDate,
    createdAt: doc.createdAt,
  }));
  const { plans } = planGoals(facts, insights.cashflow, now);
  const goals: CoachGoal[] = goalDocs.flatMap((doc) => {
    const plan = plans.get(String(doc._id));
    return plan
      ? [
          {
            id: String(doc._id),
            name: doc.name,
            savedMinor: doc.savedMinor,
            targetDate: toIsoDay(doc.targetDate),
            plan,
            commitments: doc.commitments.map((item) => ({
              category: item.category as SpendingCategory,
              monthlyLimitMinor: item.monthlyLimitMinor,
            })),
          },
        ]
      : [];
  });

  const daysToPayday = context.financial?.daysToPayday ?? null;
  const { nudges: candidates, amountsMasked } = proposeNudges({
    security: context.security,
    lastBlockedLogin: lastBlocked
      ? { at: lastBlocked.at, country: lastBlocked.geo?.country ?? null }
      : null,
    financial: context.financial,
    goals,
    categories: insights.categories,
    daysSincePayday:
      daysToPayday === null ? null : daysSince(payCycleStart(daysToPayday, now), now),
  });

  const { nudges, heldCount } = arbitrate(candidates, {
    receptivity: context.receptivity,
    snoozedKeys: new Set(dismissals.map((dismissal) => dismissal.key)),
    dismissalsLast7Days: dismissals.filter((d) => d.at.getTime() > now.getTime() - 7 * DAY_MS)
      .length,
  });

  req.log.info(
    {
      event: 'coach_evaluated',
      candidates: candidates.length,
      shown: nudges.map((nudge) => nudge.key),
      heldCount,
      receptive: context.receptivity.receptive,
      amountsMasked,
    },
    'coach evaluated',
  );
  const body: CoachResponse = {
    nudges,
    heldCount,
    receptivity: context.receptivity,
    amountsMasked,
    evaluatedAt: now.toISOString(),
  };
  // Personal financial data: never stored by browsers or intermediate caches.
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

/** "Not now": the message is hidden for SNOOZE_DAYS days and counts towards receptivity. */
coachRouter.post('/nudges/:key/dismiss', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const key = String(req.params.key);
  if (!NUDGE_KEY_PATTERN.test(key) || key.length > 100) {
    throw new HttpError(400, 'invalid_nudge_key', 'Invalid message identifier.');
  }
  if (key.startsWith('security:')) {
    throw new HttpError(400, 'not_dismissible', 'Security alerts cannot be dismissed.');
  }
  const now = new Date();
  const today = await NudgeDismissal.countDocuments({
    userId,
    at: mongoose.trusted({ $gt: new Date(now.getTime() - DAY_MS) }),
  });
  if (today >= MAX_DISMISSALS_PER_DAY) {
    throw new HttpError(429, 'too_many_dismissals', 'Too many dismissals today.');
  }
  await NudgeDismissal.create({ userId, key, at: now });
  req.log.info({ userId, key, event: 'nudge_dismissed' }, 'nudge dismissed');
  res.status(204).end();
});

/** "Show me everything again": the user resets the coach's memory of dismissed messages. */
coachRouter.delete('/dismissals', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const result = await NudgeDismissal.deleteMany({ userId });
  req.log.info(
    { userId, event: 'nudge_dismissals_reset', count: result.deletedCount },
    'nudge dismissals reset',
  );
  res.status(204).end();
});
