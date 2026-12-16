import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CategorySpending, GoalStatus } from '@kairos/shared';
import { trackCommitments, type CommittedGoal } from './commitment-tracking.service.js';

function committed(
  id: string,
  status: GoalStatus,
  limits: [CategorySpending['category'] & string, number][],
): CommittedGoal {
  return {
    id,
    name: id,
    plan: { status },
    commitments: limits.map(([category, monthlyLimitMinor]) => ({ category, monthlyLimitMinor })),
  };
}

function spent(category: CategorySpending['category'], currentMinor: number): CategorySpending {
  return { category, currentMinor, usualMinor: null, ratio: null, transactionCount: 1 };
}

describe('trackCommitments', () => {
  it('compares each limit with the spending of the period (within, close, over)', () => {
    const goals = [
      committed('car', 'on_track', [
        ['restaurants', 200_000],
        ['shopping', 100_000],
        ['transport', 100_000],
      ]),
    ];
    const items = trackCommitments(goals, [
      spent('restaurants', 250_000),
      spent('shopping', 95_000),
      spent('transport', 10_000),
    ]);
    assert.deepEqual(
      items.map((item) => [item.category, item.state]),
      [
        ['restaurants', 'over'],
        ['shopping', 'close'],
        ['transport', 'within'],
      ],
    );
  });

  it('applies the strictest limit when two goals limit the same category', () => {
    const items = trackCommitments(
      [
        committed('car', 'behind', [['restaurants', 200_000]]),
        committed('trip', 'on_track', [['restaurants', 150_000]]),
      ],
      [spent('restaurants', 160_000)],
    );
    assert.equal(items.length, 1);
    assert.equal(items[0]?.limitMinor, 150_000);
    assert.equal(items[0]?.state, 'over');
    assert.deepEqual(
      items[0]?.goals.map((g) => g.id),
      ['car', 'trip'],
    );
  });

  it('drops the limits of an achieved goal', () => {
    assert.deepEqual(trackCommitments([committed('phone', 'achieved', [['shopping', 1]])], []), []);
  });

  it('keeps the limits without a state when spending is unknown (bank down)', () => {
    const [item] = trackCommitments([committed('car', 'on_track', [['shopping', 100_000]])], null);
    assert.equal(item?.state, null);
    assert.equal(item?.spentMinor, null);
  });
});
