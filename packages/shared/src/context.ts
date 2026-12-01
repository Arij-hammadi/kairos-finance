/**
 * Kairos context model (requirement R2).
 * Single source of truth shared by the API (producer) and the web client (consumer).
 * Money is always in integer minor units (millimes for TND).
 */

export const SECURITY_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

export const PRESSURE_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type PressureLevel = (typeof PRESSURE_LEVELS)[number];

/** How much the current session/action can be trusted. */
export interface SecurityContext {
  level: SecurityLevel;
  /** Normalized risk score in [0, 1]. */
  riskScore: number;
  /** Human-readable reasons, shown in the Security Center (explainability). */
  reasons: string[];
}

/** A bill expected from the user's recurring payment history. */
export interface UpcomingBill {
  counterpartyName: string;
  /** Local calendar date, YYYY-MM-DD. */
  expectedDate: string;
  /** Average past amount, positive. */
  amountMinor: number;
}

/** The user's current financial situation, derived from bank transactions. */
export interface FinancialContext {
  /** Current account balance. */
  balanceMinor: number;
  /** Days until the next detected payday, or null if no regular income was found. */
  daysToPayday: number | null;
  /** Spending since the 1st of the month (internal transfers excluded). */
  monthToDateSpendingMinor: number;
  /** Average spending at the same point of the month over the previous months. */
  expectedSpendingToDateMinor: number | null;
  budgetPressure: PressureLevel;
  upcomingBills: UpcomingBill[];
  billsDueIn7Days: number;
  /** (balance - bills due before payday - goals reserve) / days to payday, or null if unknown. */
  safeToSpendPerDayMinor: number | null;
  /** This pay cycle's goal savings not yet put aside: protected from daily spending. */
  goalsReserveMinor: number;
  /** Goal savings kept in the current account when there is no savings account: not spendable. */
  goalSavingsHeldMinor: number;
  /** Free money at payday at the usual pace (bills paid, held goal savings excluded), or null. */
  projectedBalanceAtPaydayMinor: number | null;
}

/** Whether the user is receptive to non-urgent messages right now. */
export interface ReceptivityContext {
  /** Hour of the day (0-23) in the user's effective time zone. */
  localHour: number;
  /** Night-time window during which non-urgent messages are held back. */
  quietHours: boolean;
  /** Tips dismissed today (filled by the finance features, Step 10). */
  dismissedTipsToday: number;
  /** True when a non-urgent message may be shown now. Urgent alerts ignore this. */
  receptive: boolean;
}

/** Why the financial part is present or missing (lets the UI explain it). */
export const FINANCIAL_STATUSES = ['available', 'bank_not_linked', 'bank_unavailable'] as const;
export type FinancialStatus = (typeof FINANCIAL_STATUSES)[number];

/** Unified context object produced by the Context Engine. */
export interface KairosContext {
  userId: string;
  /** ISO 8601 timestamp of the evaluation. */
  evaluatedAt: string;
  /** Risk of the current session: login risk plus any drift since login. */
  security: SecurityContext;
  financial: FinancialContext | null;
  financialStatus: FinancialStatus;
  receptivity: ReceptivityContext;
}
