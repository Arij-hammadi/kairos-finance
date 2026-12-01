/**
 * Open-banking-style contracts shared by the mock bank (producer) and the API (consumer).
 * Money is always an integer number of minor units (millimes for TND: 1 TND = 1000):
 * floating-point numbers cannot represent money exactly.
 */
export const BANK_CURRENCY = 'TND' as const;

export type CreditDebit = 'CREDIT' | 'DEBIT';
export type TransactionChannel = 'CARD' | 'TRANSFER' | 'DIRECT_DEBIT' | 'ATM';

export interface BankAccount {
  accountId: string;
  customerId: string;
  type: 'CURRENT' | 'SAVINGS';
  name: string;
  /** Fictitious IBAN: no real banking data is ever generated. */
  iban: string;
  currency: typeof BANK_CURRENCY;
  balanceMinor: number;
}

export interface BankTransaction {
  transactionId: string;
  accountId: string;
  /** ISO 8601 date-time. */
  bookedAt: string;
  /** Negative for debits, positive for credits. */
  amountMinor: number;
  currency: typeof BANK_CURRENCY;
  creditDebit: CreditDebit;
  counterpartyName: string;
  /** Raw bank statement label, e.g. "CB CARREFOUR LA MARSA". Categorization is Kairos's job. */
  description: string;
  channel: TransactionChannel;
  location: { city: string; country: string } | null;
}

export interface BankAccountsResponse {
  accounts: BankAccount[];
}

export interface BankTransactionsResponse {
  transactions: BankTransaction[];
}

/** Returned by Kairos when a bank account is linked. */
export interface BankLinkResponse {
  accounts: BankAccount[];
}

/** Moves money between two accounts of the same customer (internal transfer). */
export interface BankTransferRequest {
  fromAccountId: string;
  toAccountId: string;
  /** Positive amount, in minor units. */
  amountMinor: number;
  /** Short reference shown on both statements (letters, digits, spaces, . : _ -). */
  reference: string;
}

export interface BankTransferResponse {
  transferId: string;
  /** ISO 8601 date-time, identical on the debit and the credit. */
  bookedAt: string;
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
}
