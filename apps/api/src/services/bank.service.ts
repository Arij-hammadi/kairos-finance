import type { BankAccount, BankTransaction } from '@kairos/shared';
import { httpBankConnector, type BankConnector } from '../lib/bank-connector.js';
import { HttpError } from '../lib/http-error.js';
import { User } from '../models/user.model.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 3 full previous months + the current one: enough to compare spending with habits. */
export const ANALYSIS_WINDOW_DAYS = 120;

export interface BankSnapshot {
  accounts: BankAccount[];
  transactions: BankTransaction[];
}

/** Returns the user's bank customer reference, or 409 if no bank is linked. */
export async function getLinkedCustomerId(userId: string): Promise<string> {
  const user = await User.findById(userId);
  if (!user?.bankCustomerId) {
    throw new HttpError(409, 'bank_not_linked', 'Link a bank account first.');
  }
  return user.bankCustomerId;
}

/**
 * Loads all accounts and their transactions over the analysis window.
 * The connector is injectable so tests can run without a bank (Step 13).
 */
export async function loadBankSnapshot(
  customerId: string,
  now: Date,
  days = ANALYSIS_WINDOW_DAYS,
  connector: BankConnector = httpBankConnector,
): Promise<BankSnapshot> {
  const from = new Date(now.getTime() - days * DAY_MS);
  const accounts = await connector.getAccounts(customerId);
  const perAccount = await Promise.all(
    accounts.map((account) => connector.getTransactions(account.accountId, from, now)),
  );
  return { accounts, transactions: perAccount.flat() };
}
