import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MonthlyCashflow } from '@kairos/shared';
import { applyIncome } from './income.service.js';

const DETECTED: MonthlyCashflow = {
  incomeMinor: 2_400_000,
  fixedCostsMinor: 400_000,
  variableSpendingMinor: 500_000,
  savingsCapacityMinor: 1_500_000,
  monthsObserved: 3,
};

describe('applyIncome (Step 12b)', () => {
  it('keeps what Kairos detected when the user corrected nothing', () => {
    assert.equal(applyIncome(DETECTED, { monthlyIncomeMinor: null, payday: 28 }), DETECTED);
  });

  it('replaces the income and recomputes the savings capacity from the detected spending', () => {
    const corrected = applyIncome(DETECTED, { monthlyIncomeMinor: 1_500_000, payday: null });
    assert.equal(corrected?.incomeMinor, 1_500_000);
    assert.equal(corrected?.savingsCapacityMinor, 1_500_000 - 400_000 - 500_000);
    assert.equal(corrected?.fixedCostsMinor, 400_000);
  });

  it('cannot invent a cash flow without bank history', () => {
    assert.equal(applyIncome(null, { monthlyIncomeMinor: 1_500_000, payday: null }), null);
  });
});
