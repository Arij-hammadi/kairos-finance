import type {
  BankAccount,
  BankTransaction,
  FinancialContext,
  PressureLevel,
  UpcomingBill,
} from '@kairos/shared';

/**
 * Financial context engine (requirements R2, R3): turns raw bank transactions into an
 * interpretable financial situation. Pure functions only (no I/O): deterministic,
 * explainable and testable.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Minimum amount for a credit to be considered regular income (500 TND). */
const MIN_INCOME_MINOR = 500_000;
/** A bill is "regular" if it is paid within +/- this many days of its usual day. */
const BILL_DAY_TOLERANCE = 3;
/** Spending ratio thresholds (current month vs habits at the same point of the month). */
const HIGH_PRESSURE_RATIO = 1.15;
const MEDIUM_PRESSURE_RATIO = 0.9;

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}`;
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Local calendar date as YYYY-MM-DD (no time zone shift, unlike toISOString). */
function toLocalDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Next date (today included) falling on the given day of the month. */
function nextOccurrence(dayOfMonth: number, now: Date): Date {
  const today = startOfDay(now);
  const candidate = new Date(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (candidate < today) candidate.setMonth(candidate.getMonth() + 1);
  return candidate;
}

/**
 * Start of the current pay cycle: the last payday (one calendar month before the next one).
 * Without a detected payday, the last 30 days.
 */
export function payCycleStart(daysToPayday: number | null, now: Date): Date {
  if (daysToPayday === null) return new Date(now.getTime() - 30 * DAY_MS);
  const nextPayday = new Date(startOfDay(now).getTime() + daysToPayday * DAY_MS);
  return new Date(nextPayday.getFullYear(), nextPayday.getMonth() - 1, nextPayday.getDate());
}

function mostFrequent(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

function groupByCounterparty(transactions: BankTransaction[]): Map<string, BankTransaction[]> {
  const groups = new Map<string, BankTransaction[]>();
  for (const tx of transactions) {
    const list = groups.get(tx.counterpartyName) ?? [];
    list.push(tx);
    groups.set(tx.counterpartyName, list);
  }
  return groups;
}

/**
 * Removes transfers between the user's own accounts: a debit matched by a credit of the
 * same amount at the same instant. Moving money to savings is not spending.
 */
export function excludeInternalTransfers(transactions: BankTransaction[]): BankTransaction[] {
  const creditKeys = new Set(
    transactions.filter((tx) => tx.amountMinor > 0).map((tx) => `${tx.bookedAt}|${tx.amountMinor}`),
  );
  const internalDebitIds = new Set(
    transactions
      .filter((tx) => tx.amountMinor < 0 && creditKeys.has(`${tx.bookedAt}|${-tx.amountMinor}`))
      .map((tx) => tx.transactionId),
  );
  const internalCreditKeys = new Set(
    transactions
      .filter((tx) => internalDebitIds.has(tx.transactionId))
      .map((tx) => `${tx.bookedAt}|${-tx.amountMinor}`),
  );
  return transactions.filter(
    (tx) =>
      !internalDebitIds.has(tx.transactionId) &&
      !(tx.amountMinor > 0 && internalCreditKeys.has(`${tx.bookedAt}|${tx.amountMinor}`)),
  );
}

/** Usual day of the month of a regular income (same payer in at least 2 months). */
export function detectPayday(transactions: BankTransaction[]): number | null {
  const incomes = transactions.filter((tx) => tx.amountMinor >= MIN_INCOME_MINOR);
  for (const list of groupByCounterparty(incomes).values()) {
    const months = new Set(list.map((tx) => monthKey(new Date(tx.bookedAt))));
    if (months.size >= 2) {
      return mostFrequent(list.map((tx) => new Date(tx.bookedAt).getDate()));
    }
  }
  return null;
}

/**
 * Payday detected on the current account, internal transfers excluded (Accounts page).
 */
export function detectPaydayOf(
  accounts: BankAccount[],
  allTransactions: BankTransaction[],
): number | null {
  const current = accounts.find((account) => account.type === 'CURRENT');
  if (!current) return null;
  return detectPayday(
    excludeInternalTransfers(allTransactions).filter((tx) => tx.accountId === current.accountId),
  );
}

/**
 * Recurring bills: same payee in at least 2 months, at most about once a month,
 * around the same day. Returns the next expected occurrence of each.
 */
export function detectRecurringBills(transactions: BankTransaction[], now: Date): UpcomingBill[] {
  const bills: UpcomingBill[] = [];
  const debits = transactions.filter((tx) => tx.amountMinor < 0 && tx.channel !== 'ATM');

  for (const [counterpartyName, list] of groupByCounterparty(debits)) {
    const months = new Set(list.map((tx) => monthKey(new Date(tx.bookedAt))));
    // Frequent merchants (e.g. groceries several times a month) are not bills.
    if (months.size < 2 || list.length > months.size + 1) continue;

    const days = list.map((tx) => new Date(tx.bookedAt).getDate());
    const typicalDay = mostFrequent(days);
    if (typicalDay === null) continue;
    const regular = days.filter((day) => Math.abs(day - typicalDay) <= BILL_DAY_TOLERANCE).length;
    if (regular < list.length * 0.8) continue;

    const averageMinor = Math.round(
      list.reduce((sum, tx) => sum + -tx.amountMinor, 0) / list.length,
    );
    const paidThisMonth = list.some((tx) => monthKey(new Date(tx.bookedAt)) === monthKey(now));
    let expected = nextOccurrence(typicalDay, now);
    if (paidThisMonth && expected.getMonth() === now.getMonth()) {
      expected = new Date(expected.getFullYear(), expected.getMonth() + 1, typicalDay);
    }
    bills.push({
      counterpartyName,
      expectedDate: toLocalDate(expected),
      amountMinor: averageMinor,
    });
  }

  return bills.sort((a, b) => a.expectedDate.localeCompare(b.expectedDate));
}

function spendingBetween(transactions: BankTransaction[], from: Date, to: Date): number {
  return transactions
    .filter((tx) => tx.amountMinor < 0)
    .filter((tx) => {
      const at = new Date(tx.bookedAt);
      return at >= from && at < to;
    })
    .reduce((sum, tx) => sum + -tx.amountMinor, 0);
}

/** What the user's goals and habits add to the bank data (Step 10c). */
export interface BudgetInputs {
  /** Goal savings still to put aside before the next payday (0 without goals). */
  goalsReserveMinor?: number;
  /** Usual variable spending per day (recurring bills excluded), for the forecast. */
  usualDailySpendingMinor?: number | null;
  /** Goal savings kept inside the current account (no savings account): not spendable. */
  goalSavingsHeldMinor?: number;
  /** Payday set by the user (Step 12b); replaces the detected one when not null. */
  paydayOverride?: number | null;
}

/** Builds the financial context of the user's current account. */
export function computeFinancialContext(
  accounts: BankAccount[],
  allTransactions: BankTransaction[],
  now: Date,
  {
    goalsReserveMinor = 0,
    usualDailySpendingMinor = null,
    goalSavingsHeldMinor = 0,
    paydayOverride = null,
  }: BudgetInputs = {},
): FinancialContext {
  const current = accounts.find((account) => account.type === 'CURRENT');
  const transactions = excludeInternalTransfers(allTransactions).filter(
    (tx) => tx.accountId === current?.accountId,
  );

  // --- Payday ---
  const payday = paydayOverride ?? detectPayday(transactions);
  const daysToPayday =
    payday === null
      ? null
      : Math.round((nextOccurrence(payday, now).getTime() - startOfDay(now).getTime()) / DAY_MS);

  // --- Spending this month vs the same point of the previous months ---
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const elapsedDays = Math.max(
    1,
    Math.round((startOfDay(now).getTime() - monthStart.getTime()) / DAY_MS) + 1,
  );
  const monthToDate = spendingBetween(transactions, monthStart, now);

  const previous: number[] = [];
  for (let back = 1; back <= 3; back++) {
    const start = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const samePoint = new Date(start.getTime() + elapsedDays * DAY_MS);
    // Only compare with months fully covered by the available history.
    const covered = transactions.some((tx) => new Date(tx.bookedAt) < start);
    if (covered) previous.push(spendingBetween(transactions, start, samePoint));
  }
  const expected =
    previous.length > 0
      ? Math.round(previous.reduce((sum, value) => sum + value, 0) / previous.length)
      : null;

  // --- Bills ---
  const upcomingBills = detectRecurringBills(transactions, now);
  const in7Days = toLocalDate(new Date(startOfDay(now).getTime() + 7 * DAY_MS));
  const billsDueIn7Days = upcomingBills.filter((bill) => bill.expectedDate <= in7Days).length;

  // --- Safe to spend per day until payday ("pay yourself first") ---
  // Bills due before payday and this cycle's goal savings are set aside first; what is left
  // is spread over the remaining days.
  const balanceMinor = current?.balanceMinor ?? 0;
  let safeToSpendPerDayMinor: number | null = null;
  let projectedBalanceAtPaydayMinor: number | null = null;
  // Without a savings account, goal savings stay in the current account: not spendable.
  const spendableMinor = balanceMinor - goalSavingsHeldMinor;
  if (daysToPayday !== null && daysToPayday > 0) {
    const paydayDate = toLocalDate(new Date(startOfDay(now).getTime() + daysToPayday * DAY_MS));
    const billsBeforePayday = upcomingBills
      .filter((bill) => bill.expectedDate < paydayDate)
      .reduce((sum, bill) => sum + bill.amountMinor, 0);
    safeToSpendPerDayMinor = Math.max(
      0,
      Math.floor((spendableMinor - billsBeforePayday - goalsReserveMinor) / daysToPayday),
    );
    // Forecast: the balance left at payday if spending continues at the usual pace.
    if (usualDailySpendingMinor !== null) {
      projectedBalanceAtPaydayMinor =
        spendableMinor - billsBeforePayday - usualDailySpendingMinor * daysToPayday;
    }
  }

  // --- Budget pressure ---
  let budgetPressure: PressureLevel = 'LOW';
  const ratio = expected && expected > 0 ? monthToDate / expected : 1;
  if (balanceMinor < 0 || safeToSpendPerDayMinor === 0 || ratio > HIGH_PRESSURE_RATIO) {
    budgetPressure = 'HIGH';
  } else if (ratio > MEDIUM_PRESSURE_RATIO) {
    budgetPressure = 'MEDIUM';
  }

  return {
    balanceMinor,
    daysToPayday,
    monthToDateSpendingMinor: monthToDate,
    expectedSpendingToDateMinor: expected,
    budgetPressure,
    upcomingBills,
    billsDueIn7Days,
    safeToSpendPerDayMinor,
    goalsReserveMinor,
    goalSavingsHeldMinor,
    projectedBalanceAtPaydayMinor,
  };
}
