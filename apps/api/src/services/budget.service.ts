import type { BankAccount, BankTransaction, FinancialContext, GoalPlan } from '@kairos/shared';
import { Goal } from '../models/goal.model.js';
import { computeFinancialContext, payCycleStart } from './financial-context.service.js';
import { applyIncome, loadIncomeSettings } from './income.service.js';
import {
  MONTH_MS,
  computeMonthlyCashflow,
  planGoals,
  type GoalFacts,
} from './goal-planning.service.js';

const DAYS_PER_MONTH = MONTH_MS / (24 * 60 * 60 * 1000);

/**
 * Budget (Step 10c): the financial context of the bank data combined with the user's goals.
 * The only place where bank data and stored goals meet; the calculations themselves stay
 * in the pure services (financial-context, goal-planning).
 */

export interface GoalWithContributions extends GoalFacts {
  contributions: { at: Date; amountMinor: number }[];
}

/**
 * Goal savings still to put aside in the current pay cycle ("pay yourself first"): for each
 * goal that is feasible and not achieved, its monthly saving minus what was already
 * contributed since the cycle started (withdrawals count negatively). Unrealistic goals
 * reserve nothing: they must be adjusted first, and reserving for them would starve the
 * daily budget for a plan that cannot work anyway.
 */
export function goalsReserveForCycle(
  goals: GoalWithContributions[],
  plans: Map<string, GoalPlan>,
  cycleStart: Date,
): number {
  let reserve = 0;
  for (const goal of goals) {
    const plan = plans.get(goal.id);
    if (!plan || plan.remainingMinor === 0 || plan.feasibility === 'unrealistic') continue;
    const contributed = goal.contributions
      .filter((contribution) => contribution.at >= cycleStart)
      .reduce((sum, contribution) => sum + contribution.amountMinor, 0);
    reserve += Math.max(0, Math.min(plan.remainingMinor, plan.requiredMonthlyMinor - contributed));
  }
  return reserve;
}

/** Financial context of a user whose bank snapshot is already loaded, goals included. */
export async function buildFinancialContext(
  userId: string,
  accounts: BankAccount[],
  transactions: BankTransaction[],
  now: Date,
): Promise<FinancialContext> {
  const docs = await Goal.find({ userId }).lean();
  const goals: GoalWithContributions[] = docs.map((doc) => ({
    id: String(doc._id),
    targetMinor: doc.targetMinor,
    savedMinor: doc.savedMinor,
    initialSavedMinor: doc.initialSavedMinor,
    targetDate: doc.targetDate,
    createdAt: doc.createdAt,
    contributions: doc.contributions.map((c) => ({ at: c.at, amountMinor: c.amountMinor })),
  }));

  // The user's income corrections (Step 12b) replace what was detected.
  const income = await loadIncomeSettings(userId);
  const cashflow = applyIncome(computeMonthlyCashflow(accounts, transactions, now), income);
  const { plans } = planGoals(goals, cashflow, now);
  // The pay cycle depends on the detected payday: a first pass without goals finds it.
  const { daysToPayday } = computeFinancialContext(accounts, transactions, now, {
    paydayOverride: income.payday,
  });
  // With a savings account, goal savings live there (outside the current balance). With a
  // single account, they stay in the current account: that part of the balance is promised.
  const hasSavingsAccount = accounts.some((account) => account.type === 'SAVINGS');
  const goalSavingsHeldMinor = hasSavingsAccount
    ? 0
    : goals.reduce((sum, goal) => sum + goal.savedMinor, 0);

  return computeFinancialContext(accounts, transactions, now, {
    goalsReserveMinor: goalsReserveForCycle(goals, plans, payCycleStart(daysToPayday, now)),
    usualDailySpendingMinor: cashflow
      ? Math.round(cashflow.variableSpendingMinor / DAYS_PER_MONTH)
      : null,
    goalSavingsHeldMinor,
    paydayOverride: income.payday,
  });
}
