import type {
  CategorySpending,
  CommitmentProgress,
  CommitmentState,
  GoalStatus,
  SpendingCommitment,
} from '@kairos/shared';

/**
 * Follow-up of the spending limits accepted with a goal's plan (Step 11f, R4).
 * Pure function: the same rule feeds the goals page and the coach, testable without a bank.
 */

/** From 90 % of the limit, the user is told they are getting close. */
export const CLOSE_SHARE = 0.9;

export interface CommittedGoal {
  id: string;
  name: string;
  plan: { status: GoalStatus };
  commitments: SpendingCommitment[];
}

const STATE_ORDER: Record<CommitmentState, number> = { over: 0, close: 1, within: 2 };

function stateOf(spentMinor: number, limitMinor: number): CommitmentState {
  if (spentMinor > limitMinor) return 'over';
  if (limitMinor > 0 && spentMinor >= CLOSE_SHARE * limitMinor) return 'close';
  return 'within';
}

/**
 * One line per committed category, compared with the spending of the current period.
 * Achieved goals no longer need their limits. When two goals limit the same category, the
 * strictest limit applies (respecting it respects both). `categories` null = spending unknown.
 */
export function trackCommitments(
  goals: CommittedGoal[],
  categories: CategorySpending[] | null,
): CommitmentProgress[] {
  const byCategory = new Map<string, CommitmentProgress>();
  for (const goal of goals) {
    if (goal.plan.status === 'achieved') continue;
    for (const commitment of goal.commitments) {
      const existing = byCategory.get(commitment.category);
      if (existing) {
        existing.limitMinor = Math.min(existing.limitMinor, commitment.monthlyLimitMinor);
        existing.goals.push({ id: goal.id, name: goal.name });
      } else {
        byCategory.set(commitment.category, {
          category: commitment.category,
          limitMinor: commitment.monthlyLimitMinor,
          spentMinor: null,
          state: null,
          goals: [{ id: goal.id, name: goal.name }],
        });
      }
    }
  }

  const items = [...byCategory.values()];
  if (categories) {
    for (const item of items) {
      const spent = categories.find((c) => c.category === item.category)?.currentMinor ?? 0;
      item.spentMinor = spent;
      item.state = stateOf(spent, item.limitMinor);
    }
  }

  // The limits that need attention first, then the most used.
  const usage = (item: CommitmentProgress): number =>
    item.limitMinor > 0 ? (item.spentMinor ?? 0) / item.limitMinor : 0;
  return items.sort(
    (a, b) =>
      (a.state ? STATE_ORDER[a.state] : 3) - (b.state ? STATE_ORDER[b.state] : 3) ||
      usage(b) - usage(a) ||
      b.limitMinor - a.limitMinor,
  );
}
