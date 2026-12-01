import type { FinancialStatus } from './context.js';

/**
 * Savings goals (Step 10b): what the user saves for, and whether the plan holds.
 * Money is always in integer minor units (millimes for TND).
 */

/** Progress compared with a straight line from creation to the target date. */
export const GOAL_STATUSES = ['achieved', 'on_track', 'behind', 'overdue'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** Whether the required monthly saving fits the user's real savings capacity. */
export const GOAL_FEASIBILITIES = ['comfortable', 'tight', 'unrealistic', 'unknown'] as const;
export type GoalFeasibility = (typeof GOAL_FEASIBILITIES)[number];

/** Average monthly money flows of the current account (internal transfers excluded). */
export interface MonthlyCashflow {
  incomeMinor: number;
  /** Detected recurring bills (rent, utilities, subscriptions). */
  fixedCostsMinor: number;
  /** Everything else that was spent. */
  variableSpendingMinor: number;
  /** income - fixed - variable: what can realistically go to goals each month. */
  savingsCapacityMinor: number;
  /** Months of history behind the averages (1 to 3). */
  monthsObserved: number;
}

export interface GoalPlan {
  remainingMinor: number;
  /** Months until the target date (1 decimal), 0 when passed. */
  monthsLeft: number;
  /** Saving needed each month from now on to reach the target in time. */
  requiredMonthlyMinor: number;
  /** Where the savings should be today on a straight line from creation to target. */
  expectedSavedMinor: number;
  status: GoalStatus;
  feasibility: GoalFeasibility;
  /** Earliest realistic date (YYYY-MM-DD) when the goal is unrealistic; otherwise null. */
  suggestedTargetDate: string | null;
}

export interface GoalView {
  id: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  /** YYYY-MM-DD. */
  targetDate: string;
  createdAt: string;
  plan: GoalPlan;
}

export interface GoalsResponse {
  goals: GoalView[];
  /** Null when no bank is linked or the bank is unavailable (feasibility is then unknown). */
  cashflow: MonthlyCashflow | null;
  financialStatus: FinancialStatus;
  /** Sum of the required monthly savings of the goals not yet achieved. */
  totalRequiredMonthlyMinor: number;
}

export interface GoalResponse {
  goal: GoalView;
}

/**
 * Where a contribution's money went (Step 9b-2): a real transfer to the savings account, or
 * an envelope inside the current account when there is no savings account (or no bank).
 */
export const CONTRIBUTION_MODES = ['bank_transfer', 'envelope'] as const;
export type ContributionMode = (typeof CONTRIBUTION_MODES)[number];

export interface ContributionResponse extends GoalResponse {
  mode: ContributionMode;
}
