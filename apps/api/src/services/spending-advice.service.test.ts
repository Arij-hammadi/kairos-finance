import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CategorySpending } from '@kairos/shared';
import { MAX_REDUCTION, recommendCuts } from './spending-advice.service.js';

function spending(category: CategorySpending['category'], usualMinor: number): CategorySpending {
  return { category, currentMinor: usualMinor, usualMinor, ratio: 1, transactionCount: 10 };
}

/** Usual spending per 30 days (about the same per month). */
const HABITS = [
  spending('restaurants', 300_000),
  spending('groceries', 600_000),
  spending('housing', 700_000),
  spending(null, 200_000),
];

describe('recommendCuts', () => {
  it('asks for nothing when there is no gap', () => {
    assert.deepEqual(recommendCuts(HABITS, 0), []);
  });

  it('starts with the largest possible cut and stops once the gap is covered', () => {
    const cuts = recommendCuts(HABITS, 50_000);
    assert.deepEqual(
      cuts.map((cut) => [cut.category, cut.cutMinor]),
      [['restaurants', 50_000]],
    );
  });

  it('cuts leisure by at most a quarter and everyday needs by at most a tenth', () => {
    const cuts = recommendCuts(HABITS, 1_000_000);
    const byCategory = Object.fromEntries(cuts.map((cut) => [cut.category, cut]));
    assert.ok((byCategory.restaurants?.cutMinor ?? 0) <= 0.25 * 305_000);
    assert.ok((byCategory.groceries?.cutMinor ?? 0) <= 0.1 * 609_000);
  });

  it('never touches housing or uncategorized spending', () => {
    for (const cut of recommendCuts(HABITS, 1_000_000)) {
      assert.ok(cut.category in MAX_REDUCTION, `${cut.category} must not be cut`);
      assert.notEqual(cut.category, 'housing');
    }
  });

  it('proposes limits in whole dinars', () => {
    for (const cut of recommendCuts(HABITS, 123_456)) {
      assert.equal(cut.suggestedMonthlyMinor % 1_000, 0);
    }
  });
});
