import type { BankAccount, BankTransaction } from '@kairos/shared';
import { env } from '../config/env.js';
import {
  generateCustomerData,
  hasSavingsAccount,
  parseAccountId,
  type LabelledTransaction,
} from './generator.js';

/** Demo transactions injected at runtime, per customer. In memory: lost on restart. */
const injected = new Map<string, LabelledTransaction[]>();

/** Removes the internal ground-truth category before data leaves the bank. */
function stripLabel({ category: _category, ...transaction }: LabelledTransaction): BankTransaction {
  return transaction;
}

function customerTransactions(customerId: string, now: Date): LabelledTransaction[] {
  const generated = generateCustomerData(customerId, env.HISTORY_DAYS, now).transactions;
  return [...(injected.get(customerId) ?? []), ...generated].sort((a, b) =>
    b.bookedAt.localeCompare(a.bookedAt),
  );
}

/** Accounts with balances that include injected transactions. */
export function getAccounts(customerId: string, now = new Date()): BankAccount[] {
  const { accounts } = generateCustomerData(customerId, env.HISTORY_DAYS, now);
  const extra = injected.get(customerId) ?? [];
  return accounts.map((account) => ({
    ...account,
    balanceMinor:
      account.balanceMinor +
      extra
        .filter((tx) => tx.accountId === account.accountId)
        .reduce((sum, tx) => sum + tx.amountMinor, 0),
  }));
}

/** Transactions of one account within [from, to], newest first. Null if the ID is invalid. */
export function getTransactions(
  accountId: string,
  from: Date,
  to: Date,
  now = new Date(),
): BankTransaction[] | null {
  const parsed = parseAccountId(accountId);
  if (!parsed) return null;
  // A savings account that this customer does not have does not exist (404).
  if (parsed.type === 'SAVINGS' && !hasSavingsAccount(parsed.customerId)) return null;
  return customerTransactions(parsed.customerId, now)
    .filter((tx) => tx.accountId === accountId)
    .filter((tx) => {
      const bookedAt = new Date(tx.bookedAt);
      return bookedAt >= from && bookedAt <= to;
    })
    .map(stripLabel);
}

export function injectTransaction(customerId: string, transaction: LabelledTransaction): void {
  const list = injected.get(customerId) ?? [];
  list.push(transaction);
  injected.set(customerId, list);
}
