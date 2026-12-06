import type { FinancialStatus } from './context.js';
import type { SpendingCategory } from './finance.js';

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

/**
 * A spending limit the user accepted with a goal's plan (Step 11e): Kairos follows it in
 * the user's own categories. Monthly amounts in millimes.
 */
export interface SpendingCommitment {
  category: SpendingCategory;
  monthlyLimitMinor: number;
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
  /** Spending limits accepted with the plan (empty when none were needed or chosen). */
  commitments: SpendingCommitment[];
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

/** Goal described in the planner, before it exists (same rules as a new goal). */
export interface GoalDraft {
  name: string;
  targetMinor: number;
  /** YYYY-MM-DD. */
  targetDate: string;
  savedMinor?: number;
}

/** A new goal, with the spending limits the user accepted from the preview. */
export interface CreateGoalRequest extends GoalDraft {
  commitments?: SpendingCommitment[];
}

/**
 * One spending change Kairos proposes to fund a goal (Step 11e): based on the user's own
 * habits in a category they can adjust, never on rent, bills or health.
 */
export interface SpendingCut {
  category: SpendingCategory;
  /** What the user usually spends in this category per month. */
  usualMonthlyMinor: number;
  /** The proposed monthly limit. */
  suggestedMonthlyMinor: number;
  /** usual - suggested: what the change frees each month. */
  cutMinor: number;
}

/**
 * The plan Kairos proposes for a goal before it is created: nothing is saved until the
 * user accepts it (Step 11e). Feasibility takes the user's other goals into account.
 */
export interface GoalPreviewResponse {
  plan: GoalPlan;
  cashflow: MonthlyCashflow | null;
  financialStatus: FinancialStatus;
  /** Monthly savings capacity left for this goal after the earlier goals; null if unknown. */
  availableMonthlyMinor: number | null;
  /** Extra monthly saving needed to make the plan comfortable (0 when it already is). */
  gapMinor: number;
  /** Proposed spending changes, largest first (empty when none is needed or possible). */
  recommendations: SpendingCut[];
  /** Total freed per month if every recommendation is followed. */
  freedMonthlyMinor: number;
  /** Feasibility if every recommendation is followed; null when it cannot be computed. */
  feasibilityWithCuts: GoalFeasibility | null;
}

/** Where the spending in a category stands against the limit the user accepted (Step 11f). */
export const COMMITMENT_STATES = ['within', 'close', 'over'] as const;
export type CommitmentState = (typeof COMMITMENT_STATES)[number];

/** One accepted spending limit, followed against the user's real spending. */
export interface CommitmentProgress {
  category: SpendingCategory;
  /** The strictest monthly limit accepted for this category (several goals may share it). */
  limitMinor: number;
  /** Spent in this category over the last `periodDays` days; null when it is unknown. */
  spentMinor: number | null;
  /** Null when the spending is unknown. */
  state: CommitmentState | null;
  /** The goals this limit was accepted for. */
  goals: { id: string; name: string }[];
}

export interface CommitmentsResponse {
  /** Length of the rolling period the spending is measured over, in days. */
  periodDays: number;
  financialStatus: FinancialStatus;
  /** False without a bank, with the bank down, or with the AI categorizer unavailable. */
  spendingKnown: boolean;
  /** Limits of the goals not yet achieved, the ones that need attention first. */
  commitments: CommitmentProgress[];
}
