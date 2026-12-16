import type { BankTransaction } from './bank.js';
import type { FinancialStatus } from './context.js';

/**
 * Finance contracts (Step 10): what Kairos understands about the user's transactions.
 * Money is always in integer minor units (millimes for TND).
 */

/** Same list as the AI categorizer (services/ai-engine/app/transactions/corpus.py). */
export const SPENDING_CATEGORIES = [
  'groceries',
  'restaurants',
  'transport',
  'shopping',
  'health',
  'entertainment',
  'utilities',
  'telecom',
  'subscriptions',
  'housing',
  'cash',
  'income',
  'savings',
] as const;
export type SpendingCategory = (typeof SPENDING_CATEGORIES)[number];

/** Who decided the category: a deterministic rule, the AI model, or nobody (too ambiguous). */
export type CategorySource = 'rule' | 'ai' | 'none';

/** Why the spending model found a transaction unusual (explainability). */
export interface SpendingAnomaly {
  score: number;
  unusualFeatures: string[];
}

/** A bank transaction plus what Kairos understood about it. */
export interface EnrichedTransaction extends BankTransaction {
  /** Null when no rule applies and the AI is unavailable or not confident enough. */
  category: SpendingCategory | null;
  categorySource: CategorySource;
  /** AI confidence in [0, 1]; null for rules and uncategorized transactions. */
  categoryConfidence: number | null;
  /** Money moved between the user's own accounts: never counted as spending. */
  internalTransfer: boolean;
  /** Payment to a detected recurring bill (rent, utilities, subscriptions): a fixed cost. */
  recurring: boolean;
  /** Present only when the spending model flags the transaction. */
  anomaly: SpendingAnomaly | null;
}

/** Versions of the AI models used for an answer; null when a model was not used. */
export interface FinanceModelsInfo {
  categorizer: string | null;
  spending: string | null;
}

export interface EnrichedTransactionsResponse {
  transactions: EnrichedTransaction[];
  models: FinanceModelsInfo;
}

/**
 * Variable spending of one category over the last period compared with the user's habits.
 * Recurring bills are excluded: they are fixed costs, tracked as upcoming bills instead.
 */
export interface CategorySpending {
  /** Null groups the transactions that could not be categorized. */
  category: SpendingCategory | null;
  /** Spending over the current period (positive millimes; transfers and bills excluded). */
  currentMinor: number;
  /** Average over the previous periods of the same length; null without enough history. */
  usualMinor: number | null;
  /** current / usual, rounded to 2 decimals; null when there is no usual amount. */
  ratio: number | null;
  transactionCount: number;
}

/** Highest monthly income a user can enter (100,000 TND in millimes): rejects typos. */
export const MAX_MANUAL_INCOME_MINOR = 100_000_000;

/**
 * Income corrections entered by the user (Step 12b). Null means "use what Kairos detects":
 * useful for irregular incomes (freelancers) or a payday the bank data does not show.
 */
export interface IncomeSettings {
  /** Monthly income in millimes, or null to use the detected average. */
  monthlyIncomeMinor: number | null;
  /** Day of the month the income arrives (1 to 31), or null to use the detected payday. */
  payday: number | null;
}

/** What Kairos detected, what the user set, and what is used (Accounts → Your income). */
export interface IncomeResponse {
  financialStatus: FinancialStatus;
  detected: {
    monthlyIncomeMinor: number | null;
    payday: number | null;
    /** Months of history behind the detected average (null without enough history). */
    monthsObserved: number | null;
  };
  manual: IncomeSettings;
}

export interface SpendingByCategoryResponse {
  /** Length of the compared periods, in days (rolling window: meaningful on any day). */
  periodDays: number;
  /** ISO 8601 bounds of the current period. */
  from: string;
  to: string;
  categories: CategorySpending[];
  models: FinanceModelsInfo;
}
