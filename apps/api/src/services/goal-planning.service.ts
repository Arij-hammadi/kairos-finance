import type {
  BankAccount,
  BankTransaction,
  GoalFeasibility,
  GoalPlan,
  GoalStatus,
  MonthlyCashflow,
} from '@kairos/shared';
import { detectRecurringBills, excludeInternalTransfers } from './financial-context.service.js';

/**
 * Goal planning (Step 10b, requirements R3 and R4). Pure functions, no I/O:
 * the whole plan is explainable and testable without a database or a bank.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Average month length (365.25 / 12 days). */
export const MONTH_MS = 30.44 * DAY_MS;
/** Months of history used for the averages (fits in the 120-day bank snapshot). */
const OBSERVED_MONTHS = 3;
/** At most this share of the available capacity is "comfortable"; above 1 it cannot work. */
export const COMFORTABLE_SHARE = 0.6;
/** A goal is still "on track" when at most this share of the target behind the line. */
const ON_TRACK_TOLERANCE = 0.02;
/** Suggestions further away than this are not realistic plans (the target should change). */
const MAX_SUGGESTION_MONTHS = 120;

/**
 * Average monthly income, fixed costs and variable spending of the current account.
 * Needs no AI: credits are income, detected recurring bills are fixed costs, the rest is
 * variable spending; transfers between the user's own accounts are ignored.
 * Returns null with less than one month of history (averages would be meaningless).
 */
export function computeMonthlyCashflow(
  accounts: BankAccount[],
  allTransactions: BankTransaction[],
  now: Date,
): MonthlyCashflow | null {
  const current = accounts.find((account) => account.type === 'CURRENT');
  if (!current) return null;

  const transactions = excludeInternalTransfers(allTransactions).filter(
    (tx) => tx.accountId === current.accountId && new Date(tx.bookedAt) <= now,
  );
  if (transactions.length === 0) return null;

  const earliest = Math.min(...transactions.map((tx) => new Date(tx.bookedAt).getTime()));
  const from = Math.max(earliest, now.getTime() - OBSERVED_MONTHS * MONTH_MS);
  const months = (now.getTime() - from) / MONTH_MS;
  if (months < 1) return null;

  const billPayees = new Set(
    detectRecurringBills(transactions, now).map((bill) => bill.counterpartyName),
  );

  let income = 0;
  let fixed = 0;
  let variable = 0;
  for (const tx of transactions) {
    if (new Date(tx.bookedAt).getTime() < from) continue;
    if (tx.amountMinor > 0) income += tx.amountMinor;
    else if (billPayees.has(tx.counterpartyName)) fixed += -tx.amountMinor;
    else variable += -tx.amountMinor;
  }

  const perMonth = (total: number) => Math.round(total / months);
  return {
    incomeMinor: perMonth(income),
    fixedCostsMinor: perMonth(fixed),
    variableSpendingMinor: perMonth(variable),
    savingsCapacityMinor: perMonth(income - fixed - variable),
    monthsObserved: Math.round(months * 10) / 10,
  };
}

/** The data of a goal that the plan needs (independent of the database model). */
export interface GoalFacts {
  id: string;
  targetMinor: number;
  savedMinor: number;
  initialSavedMinor: number;
  /** UTC midnight of the target day; the goal is due at the end of that day. */
  targetDate: Date;
  createdAt: Date;
}

/** UTC calendar date as YYYY-MM-DD (target dates are stored as UTC midnight). */
export function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function feasibilityOf(
  requiredMinor: number,
  availableMinor: number | null,
): GoalFeasibility {
  if (availableMinor === null) return 'unknown';
  if (requiredMinor === 0) return 'comfortable';
  if (availableMinor <= 0 || requiredMinor > availableMinor) return 'unrealistic';
  return requiredMinor <= availableMinor * COMFORTABLE_SHARE ? 'comfortable' : 'tight';
}

/**
 * Plans every goal of a user together: goals compete for the same savings capacity, so
 * active goals are served in order of deadline (the most urgent first) and overdue goals
 * last (they need a new date anyway). When a goal is unrealistic, Kairos suggests the
 * earliest date that fits instead of silently failing (adaptation, R4). The suggestion uses
 * the same rule as the feasibility check (monthly saving <= capacity left by the earlier
 * goals), so accepting it always makes the goal feasible.
 */
export function planGoals(
  goals: GoalFacts[],
  cashflow: MonthlyCashflow | null,
  now: Date,
): {
  plans: Map<string, GoalPlan>;
  totalRequiredMonthlyMinor: number;
  /** Capacity left for each goal after the goals served before it; null if unknown. */
  availableBefore: Map<string, number | null>;
} {
  const plans = new Map<string, GoalPlan>();
  const availableBefore = new Map<string, number | null>();
  const capacity = cashflow && cashflow.incomeMinor > 0 ? cashflow.savingsCapacityMinor : null;
  let available = capacity;
  let totalRequired = 0;

  const dueAtOf = (goal: GoalFacts) => goal.targetDate.getTime() + DAY_MS;
  const isOverdue = (goal: GoalFacts) =>
    goal.savedMinor < goal.targetMinor && dueAtOf(goal) <= now.getTime();
  const ordered = [...goals].sort(
    (a, b) => Number(isOverdue(a)) - Number(isOverdue(b)) || dueAtOf(a) - dueAtOf(b),
  );

  for (const goal of ordered) {
    const dueAt = dueAtOf(goal);
    const remaining = Math.max(0, goal.targetMinor - goal.savedMinor);
    const monthsLeft = Math.max(0, (dueAt - now.getTime()) / MONTH_MS);

    // Within the last month (or overdue), everything that remains is needed now.
    const required =
      remaining === 0 ? 0 : monthsLeft <= 1 ? remaining : Math.ceil(remaining / monthsLeft);

    // Straight line from (creation, initial savings) to (target date, target).
    const span = Math.max(1, dueAt - goal.createdAt.getTime());
    const elapsed = Math.min(1, Math.max(0, (now.getTime() - goal.createdAt.getTime()) / span));
    const expected = Math.round(
      goal.initialSavedMinor + (goal.targetMinor - goal.initialSavedMinor) * elapsed,
    );

    let status: GoalStatus;
    if (remaining === 0) status = 'achieved';
    else if (dueAt <= now.getTime()) status = 'overdue';
    else if (goal.savedMinor >= expected - goal.targetMinor * ON_TRACK_TOLERANCE)
      status = 'on_track';
    else status = 'behind';

    availableBefore.set(goal.id, available);
    const feasibility = feasibilityOf(required, available);
    const suggestedTargetDate =
      feasibility === 'unrealistic' && available !== null
        ? suggestDate(remaining, available, now)
        : null;

    plans.set(goal.id, {
      remainingMinor: remaining,
      monthsLeft: Math.round(monthsLeft * 10) / 10,
      requiredMonthlyMinor: required,
      expectedSavedMinor: expected,
      status,
      feasibility,
      suggestedTargetDate,
    });

    totalRequired += required;
    // An unrealistic goal must be adjusted first: it does not block the goals after it.
    if (required > 0 && feasibility !== 'unrealistic' && available !== null) {
      available -= required;
    }
  }

  return { plans, totalRequiredMonthlyMinor: totalRequired, availableBefore };
}

/**
 * Earliest date at which saving `available` each month reaches the goal. Rounded up to whole
 * months, and the goal is due at the end of the chosen day, so the monthly saving required
 * by that date is never above `available`: accepting the suggestion makes the goal feasible.
 * Null when nothing is left after the earlier goals (they must be reached or adjusted first),
 * or when the date would be more than 10 years away (the amount must change, not the date).
 */
function suggestDate(remaining: number, available: number, now: Date): string | null {
  if (available <= 0) return null;
  const months = Math.ceil(remaining / available);
  if (months > MAX_SUGGESTION_MONTHS) return null;
  return toIsoDay(new Date(now.getTime() + months * MONTH_MS));
}
