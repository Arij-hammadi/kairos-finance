import { BANK_CURRENCY, type BankAccount, type BankTransaction } from '@kairos/shared';
import { hashString, SeededRandom } from '../lib/random.js';
import {
  DISCRETIONARY_MERCHANTS,
  HOME_CITIES,
  RECURRING_BILLS,
  type MerchantTemplate,
  type SpendingCategory,
} from './merchants.js';

/** Internal transaction: carries its ground-truth category (never exposed by the API). */
export interface LabelledTransaction extends BankTransaction {
  category: SpendingCategory;
}

export interface CustomerData {
  accounts: BankAccount[];
  transactions: LabelledTransaction[];
}

const EMPLOYERS = ['VERMEG', 'TELNET', 'SOFRECOM TUNISIE', 'BIAT', 'POULINA GROUP'] as const;
const MONTHS = [
  'JAN',
  'FEV',
  'MAR',
  'AVR',
  'MAI',
  'JUIN',
  'JUIL',
  'AOUT',
  'SEPT',
  'OCT',
  'NOV',
  'DEC',
] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

type Template = Pick<MerchantTemplate, 'name' | 'label' | 'category' | 'channel'>;

/**
 * About 1 customer in 4 has only a current account (no savings account, no automatic
 * transfer to savings). Drawn from its own hash, so the profiles of the other customers
 * (salary, bills, spending) do not change.
 */
export function hasSavingsAccount(customerId: string): boolean {
  return hashString(`${customerId}:savings-account`) % 4 !== 0;
}

export function accountIdFor(type: 'CURRENT' | 'SAVINGS', customerId: string): string {
  return `${type === 'CURRENT' ? 'cur' : 'sav'}_${customerId}`;
}

/** Account IDs encode their owner, so lookups survive a service restart. */
export function parseAccountId(
  accountId: string,
): { type: 'CURRENT' | 'SAVINGS'; customerId: string } | null {
  const separator = accountId.indexOf('_');
  if (separator === -1) return null;
  const prefix = accountId.slice(0, separator);
  const customerId = accountId.slice(separator + 1);
  if (customerId.length === 0) return null;
  if (prefix === 'cur') return { type: 'CURRENT', customerId };
  if (prefix === 'sav') return { type: 'SAVINGS', customerId };
  return null;
}

/** Round to 100 millimes (0.100 TND), like real prices. */
function roundMinor(value: number): number {
  return Math.round(value / 100) * 100;
}

/** Fictitious IBAN with a Tunisian prefix: no real account number is ever produced. */
function fakeIban(random: SeededRandom): string {
  let digits = '';
  for (let i = 0; i < 20; i++) digits += String(random.int(0, 9));
  return `TN59${digits}`;
}

function atTime(day: Date, random: SeededRandom, minHour: number, maxHour: number): Date {
  const date = new Date(day);
  date.setHours(random.int(minHour, maxHour), random.int(0, 59), random.int(0, 59), 0);
  return date;
}

/**
 * Generates a customer's accounts and transaction history.
 * Deterministic: the profile depends only on the customer ID, and each day's
 * transactions only on the customer ID and that date, so the past never changes.
 */
export function generateCustomerData(
  customerId: string,
  historyDays: number,
  now: Date,
): CustomerData {
  // --- Customer profile: drawn once from the customer ID ---
  const profile = new SeededRandom(hashString(customerId));
  const currentId = accountIdFor('CURRENT', customerId);
  const savingsId = accountIdFor('SAVINGS', customerId);
  const salaryMinor = roundMinor(profile.int(2_200_000, 4_800_000));
  const employer = profile.pick(EMPLOYERS);
  const homeCity = profile.pick(HOME_CITIES);
  const savingsTransferMinor = roundMinor(salaryMinor * (0.05 + profile.next() * 0.1));
  const bills = RECURRING_BILLS.filter(
    (bill) => bill.category === 'housing' || bill.category === 'utilities' || profile.chance(0.6),
  );
  const openingCurrentMinor = roundMinor(profile.int(500_000, 3_000_000));
  const openingSavingsMinor = roundMinor(profile.int(1_000_000, 8_000_000));
  // Everyday spending follows income (about 45% of the salary on average), with a personal
  // lifestyle factor: some customers save easily, others are tight. Drawn last, so the
  // profile values above (salary, employer, bills, balances) do not change.
  const spendScale = (salaryMinor / 4_660_000) * (0.8 + profile.next() * 0.35);
  const withSavings = hasSavingsAccount(customerId);

  const transactions: LabelledTransaction[] = [];
  let sequence = 0;

  const push = (
    accountId: string,
    bookedAt: Date,
    amountMinor: number,
    template: Template,
    creditDebit: 'CREDIT' | 'DEBIT',
    city: string | null,
  ): void => {
    if (bookedAt > now) return; // never generate future transactions
    sequence += 1;
    transactions.push({
      transactionId: `tx_${hashString(customerId).toString(36)}_${sequence}`,
      accountId,
      bookedAt: bookedAt.toISOString(),
      amountMinor: creditDebit === 'DEBIT' ? -Math.abs(amountMinor) : Math.abs(amountMinor),
      currency: BANK_CURRENCY,
      creditDebit,
      counterpartyName: template.name,
      description: template.label
        .replace('{city}', city ?? homeCity)
        .replace('{month}', MONTHS[bookedAt.getMonth()] ?? ''),
      channel: template.channel,
      location: city ? { city, country: 'TN' } : null,
      category: template.category,
    });
  };

  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setTime(start.getTime() - historyDays * DAY_MS);

  for (let dayIndex = 0; dayIndex <= historyDays; dayIndex++) {
    const day = new Date(start.getTime() + dayIndex * DAY_MS);
    // One generator per calendar day: past days never change when "now" moves forward.
    const daily = new SeededRandom(hashString(`${customerId}:${day.toISOString().slice(0, 10)}`));
    const dayOfMonth = day.getDate();
    const isWeekend = day.getDay() === 0 || day.getDay() === 6;

    if (dayOfMonth === 25) {
      push(
        currentId,
        atTime(day, daily, 7, 9),
        salaryMinor,
        {
          name: employer,
          label: `VIR SALAIRE ${employer}`,
          category: 'income',
          channel: 'TRANSFER',
        },
        'CREDIT',
        null,
      );
    }

    // Customers with a single account have no automatic transfer to savings.
    if (dayOfMonth === 26 && withSavings) {
      const when = atTime(day, daily, 9, 11);
      push(
        currentId,
        when,
        savingsTransferMinor,
        {
          name: 'Kairos Savings',
          label: 'VIR PERMANENT EPARGNE',
          category: 'savings',
          channel: 'TRANSFER',
        },
        'DEBIT',
        null,
      );
      push(
        savingsId,
        when,
        savingsTransferMinor,
        {
          name: 'Current account',
          label: 'VIR RECU COMPTE COURANT',
          category: 'savings',
          channel: 'TRANSFER',
        },
        'CREDIT',
        null,
      );
    }

    for (const bill of bills) {
      if (bill.dayOfMonth === dayOfMonth) {
        push(
          currentId,
          atTime(day, daily, 6, 9),
          roundMinor(daily.int(bill.minMinor, bill.maxMinor)),
          bill,
          'DEBIT',
          null,
        );
      }
    }

    const purchases = daily.int(0, isWeekend ? 2 : 1);
    for (let i = 0; i < purchases; i++) {
      const merchant = daily.pick(DISCRETIONARY_MERCHANTS);
      const city = daily.chance(0.8) ? homeCity : daily.pick(HOME_CITIES);
      push(
        currentId,
        atTime(day, daily, 8, 22),
        roundMinor(daily.int(merchant.minMinor, merchant.maxMinor) * spendScale),
        merchant,
        'DEBIT',
        city,
      );
    }

    if (daily.chance(1 / 7)) {
      const city = daily.pick(HOME_CITIES);
      push(
        currentId,
        atTime(day, daily, 9, 20),
        Math.max(1, Math.round(daily.int(5, 30) * spendScale)) * 10_000,
        { name: 'ATM', label: `RETRAIT DAB ${city}`, category: 'cash', channel: 'ATM' },
        'DEBIT',
        city,
      );
    }
  }

  // Most recent first, like a bank statement.
  transactions.sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));

  const balanceOf = (accountId: string, opening: number): number =>
    transactions
      .filter((tx) => tx.accountId === accountId)
      .reduce((sum, tx) => sum + tx.amountMinor, opening);

  const ibanRandom = new SeededRandom(hashString(`${customerId}:iban`));
  const allAccounts: BankAccount[] = [
    {
      accountId: currentId,
      customerId,
      type: 'CURRENT',
      name: 'Compte courant',
      iban: fakeIban(ibanRandom),
      currency: BANK_CURRENCY,
      balanceMinor: balanceOf(currentId, openingCurrentMinor),
    },
    {
      accountId: savingsId,
      customerId,
      type: 'SAVINGS',
      name: 'Compte epargne',
      iban: fakeIban(ibanRandom),
      currency: BANK_CURRENCY,
      balanceMinor: balanceOf(savingsId, openingSavingsMinor),
    },
  ];
  const accounts = allAccounts.filter((account) => withSavings || account.type !== 'SAVINGS');

  return { accounts, transactions };
}
