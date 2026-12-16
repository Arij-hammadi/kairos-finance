import type { BankAccount, BankTransaction, GeoLocation } from '@kairos/shared';
import type { ContextSignals } from '../lib/context-signals.js';

/**
 * Small builders shared by the unit tests: each test states only what matters to it.
 * Dates are local (new Date(year, month, day)) like the services, so the tests pass in
 * any time zone (Tunis on a laptop, UTC on GitHub Actions).
 */

export const TUNIS: GeoLocation = {
  country: 'TN',
  city: 'Tunis',
  timezone: 'Africa/Tunis',
  latitude: 36.8,
  longitude: 10.18,
};

export const PARIS: GeoLocation = {
  country: 'FR',
  city: 'Paris',
  timezone: 'Europe/Paris',
  latitude: 48.86,
  longitude: 2.35,
};

export function signals(overrides: Partial<ContextSignals> = {}): ContextSignals {
  return {
    ip: '41.230.62.10',
    geo: TUNIS,
    deviceIdHash: 'device-a',
    browser: 'Chrome',
    os: 'Windows',
    clientTimezone: 'Africa/Tunis',
    effectiveTimezone: 'Africa/Tunis',
    localHour: 10,
    timezoneMismatch: false,
    demoOverride: false,
    at: new Date(2026, 11, 16, 10),
    ...overrides,
  };
}

export const CURRENT: BankAccount = {
  accountId: 'cur',
  customerId: 'c1',
  type: 'CURRENT',
  name: 'Current account',
  iban: 'TN59 1000 6035 1835 9847 8831',
  currency: 'TND',
  balanceMinor: 1_000_000,
};

export const SAVINGS: BankAccount = { ...CURRENT, accountId: 'sav', type: 'SAVINGS' };

let nextId = 0;

/** A transaction on the current account; negative amounts are debits. */
export function tx(
  date: Date,
  amountMinor: number,
  counterpartyName: string,
  overrides: Partial<BankTransaction> = {},
): BankTransaction {
  nextId += 1;
  return {
    transactionId: `t${nextId}`,
    accountId: CURRENT.accountId,
    bookedAt: date.toISOString(),
    amountMinor,
    currency: 'TND',
    creditDebit: amountMinor >= 0 ? 'CREDIT' : 'DEBIT',
    counterpartyName,
    description: counterpartyName.toUpperCase(),
    channel: 'CARD',
    location: null,
    ...overrides,
  };
}
