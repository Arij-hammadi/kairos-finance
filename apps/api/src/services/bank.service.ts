import { randomUUID } from 'node:crypto';
import type { BankAccount, BankTransaction, ContributionMode } from '@kairos/shared';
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

export interface GoalMoneyMovement {
  mode: ContributionMode;
  /** Bank transfer reference; null in envelope mode. */
  transferId: string | null;
}

/**
 * Moves the money of a goal contribution (Step 9b-2). With a savings account, the money
 * really moves: current to savings for a contribution, savings to current for a withdrawal.
 * Without one (single account, or no bank linked), the savings stay in the current account
 * as an envelope (ADR 0024) and nothing moves at the bank.
 */
export async function moveMoneyForGoal(
  userId: string,
  goalId: string,
  amountMinor: number,
  connector: BankConnector = httpBankConnector,
): Promise<GoalMoneyMovement> {
  let customerId: string;
  try {
    customerId = await getLinkedCustomerId(userId);
  } catch (err) {
    if (err instanceof HttpError && err.code === 'bank_not_linked') {
      return { mode: 'envelope', transferId: null };
    }
    throw err;
  }

  const accounts = await connector.getAccounts(customerId);
  const current = accounts.find((account) => account.type === 'CURRENT');
  const savings = accounts.find((account) => account.type === 'SAVINGS');
  if (!current || !savings) return { mode: 'envelope', transferId: null };

  const toSavings = amountMinor > 0;
  const transfer = await connector.transfer(
    customerId,
    {
      fromAccountId: toSavings ? current.accountId : savings.accountId,
      toAccountId: toSavings ? savings.accountId : current.accountId,
      amountMinor: Math.abs(amountMinor),
      // Goal reference on the statement, without personal data (no goal name).
      reference: `KAIROS GOAL ${goalId.slice(-6)}`,
    },
    randomUUID(),
  );
  return { mode: 'bank_transfer', transferId: transfer.transferId };
}
