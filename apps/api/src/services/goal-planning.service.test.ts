import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MonthlyCashflow } from '@kairos/shared';
import {
  COMFORTABLE_SHARE,
  MONTH_MS,
  feasibilityOf,
  planGoals,
  type GoalFacts,
} from './goal-planning.service.js';

const NOW = new Date(Date.UTC(2026, 11, 16));

/** 600 TND can be saved each month. */
const CASHFLOW: MonthlyCashflow = {
  incomeMinor: 2_400_000,
  fixedCostsMinor: 900_000,
  variableSpendingMinor: 900_000,
  savingsCapacityMinor: 600_000,
  monthsObserved: 3,
};

function goal(id: string, targetMinor: number, monthsAhead: number, savedMinor = 0): GoalFacts {
  return {
    id,
    targetMinor,
    savedMinor,
    initialSavedMinor: 0,
    // Due at the end of the target day: one day less keeps the months whole.
    targetDate: new Date(NOW.getTime() + monthsAhead * MONTH_MS - 24 * 60 * 60 * 1000),
    createdAt: NOW,
  };
}

describe('feasibilityOf', () => {
  it(`is comfortable up to ${COMFORTABLE_SHARE * 100} % of the capacity, then tight`, () => {
    assert.equal(feasibilityOf(360_000, 600_000), 'comfortable');
    assert.equal(feasibilityOf(361_000, 600_000), 'tight');
    assert.equal(feasibilityOf(600_000, 600_000), 'tight');
  });

  it('is unrealistic above the capacity, and unknown without bank data', () => {
    assert.equal(feasibilityOf(600_001, 600_000), 'unrealistic');
    assert.equal(feasibilityOf(100_000, 0), 'unrealistic');
    assert.equal(feasibilityOf(100_000, null), 'unknown');
  });
});

describe('planGoals', () => {
  it('asks for the remaining amount divided by the months left', () => {
    const { plans } = planGoals([goal('laptop', 1_200_000, 6)], CASHFLOW, NOW);
    const plan = plans.get('laptop');
    assert.equal(plan?.requiredMonthlyMinor, 200_000);
    assert.equal(plan?.feasibility, 'comfortable');
    assert.equal(plan?.status, 'on_track');
  });

  it('serves the most urgent goal first: the later goal gets what is left', () => {
    const { plans, availableBefore } = planGoals(
      [goal('car', 3_000_000, 12), goal('trip', 2_000_000, 5)],
      CASHFLOW,
      NOW,
    );
    assert.equal(availableBefore.get('trip'), 600_000);
    assert.equal(availableBefore.get('car'), 600_000 - 400_000);
    assert.equal(plans.get('car')?.feasibility, 'unrealistic');
  });

  it('suggests a date that fits instead of failing silently', () => {
    const { plans } = planGoals([goal('car', 6_000_000, 6)], CASHFLOW, NOW);
    const plan = plans.get('car');
    assert.equal(plan?.feasibility, 'unrealistic');
    // 6,000 TND at 600 TND a month: 10 months.
    const tenMonths = new Date(NOW.getTime() + 10 * MONTH_MS).toISOString().slice(0, 10);
    assert.equal(plan?.suggestedTargetDate, tenMonths);
  });

  it('marks a reached goal as achieved and asks nothing more', () => {
    const { plans, totalRequiredMonthlyMinor } = planGoals(
      [goal('phone', 500_000, 3, 500_000)],
      CASHFLOW,
      NOW,
    );
    assert.equal(plans.get('phone')?.status, 'achieved');
    assert.equal(totalRequiredMonthlyMinor, 0);
  });

  it('cannot judge feasibility without bank data', () => {
    const { plans } = planGoals([goal('laptop', 1_200_000, 6)], null, NOW);
    assert.equal(plans.get('laptop')?.feasibility, 'unknown');
  });
});
