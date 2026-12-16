import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURRENT, SAVINGS, tx } from '../test/fixtures.js';
import {
  computeFinancialContext,
  detectPayday,
  detectRecurringBills,
  excludeInternalTransfers,
} from './financial-context.service.js';

const NOW = new Date(2026, 11, 16, 12);
const day = (month: number, date: number) => new Date(2026, month, date, 9);

/** Salary on the 25th and rent on the 2nd, for September, October and November. */
const HISTORY = [8, 9, 10].flatMap((month) => [
  tx(day(month, 25), 2_400_000, 'ACME SARL', { channel: 'TRANSFER' }),
  tx(day(month, 2), -700_000, 'Landlord', { channel: 'TRANSFER' }),
]);

describe('excludeInternalTransfers', () => {
  it("removes money moved between the user's own accounts", () => {
    const at = day(11, 10);
    const toSavings = [
      tx(at, -100_000, 'Savings account'),
      tx(at, 100_000, 'Current account', { accountId: SAVINGS.accountId }),
    ];
    const coffee = tx(at, -3_500, 'Cafe');
    assert.deepEqual(excludeInternalTransfers([...toSavings, coffee]), [coffee]);
  });
});

describe('detectPayday', () => {
  it('finds the usual day of a regular income', () => {
    assert.equal(detectPayday(HISTORY), 25);
  });

  it('finds no payday with one month of income only (a freelancer with one client)', () => {
    assert.equal(detectPayday([tx(day(10, 25), 2_400_000, 'Client A')]), null);
  });

  it('ignores small credits (below 500 TND)', () => {
    assert.equal(
      detectPayday([tx(day(9, 5), 50_000, 'Friend'), tx(day(10, 5), 50_000, 'Friend')]),
      null,
    );
  });
});

describe('detectRecurringBills', () => {
  it('expects the rent next month when it is already paid this month', () => {
    const bills = detectRecurringBills([...HISTORY, tx(day(11, 2), -700_000, 'Landlord')], NOW);
    assert.deepEqual(bills, [
      { counterpartyName: 'Landlord', expectedDate: '2027-01-02', amountMinor: 700_000 },
    ]);
  });

  it('does not call a frequent merchant a bill', () => {
    const groceries = [9, 10].flatMap((month) =>
      [3, 10, 17, 24].map((date) => tx(day(month, date), -40_000, 'Monoprix')),
    );
    assert.deepEqual(detectRecurringBills(groceries, NOW), []);
  });
});

describe('computeFinancialContext (safe to spend per day)', () => {
  const account = { ...CURRENT, balanceMinor: 1_000_000 };

  it('spreads the money over the days left until payday', () => {
    const context = computeFinancialContext([account], HISTORY, NOW);
    // 16 December 12:00 -> payday on the 25th: 9 days; rent (2 January) comes after payday.
    assert.equal(context.daysToPayday, 9);
    assert.equal(context.safeToSpendPerDayMinor, Math.floor(1_000_000 / 9));
  });

  it('sets the goals reserve and the goal savings kept in the account aside first', () => {
    const context = computeFinancialContext([account], HISTORY, NOW, {
      goalsReserveMinor: 100_000,
      goalSavingsHeldMinor: 200_000,
    });
    assert.equal(context.safeToSpendPerDayMinor, Math.floor((1_000_000 - 200_000 - 100_000) / 9));
  });

  it('cannot compute a daily amount without a payday', () => {
    const context = computeFinancialContext([account], [], NOW);
    assert.equal(context.daysToPayday, null);
    assert.equal(context.safeToSpendPerDayMinor, null);
  });

  it('uses the payday the user set (Step 12b) instead of the detected one', () => {
    const context = computeFinancialContext([account], [], NOW, { paydayOverride: 28 });
    assert.equal(context.daysToPayday, 12);
    assert.equal(context.safeToSpendPerDayMinor, Math.floor(1_000_000 / 12));
  });

  it('never proposes a negative daily amount, and reports HIGH pressure', () => {
    const context = computeFinancialContext([{ ...account, balanceMinor: 50_000 }], HISTORY, NOW, {
      goalsReserveMinor: 500_000,
    });
    assert.equal(context.safeToSpendPerDayMinor, 0);
    assert.equal(context.budgetPressure, 'HIGH');
  });
});
