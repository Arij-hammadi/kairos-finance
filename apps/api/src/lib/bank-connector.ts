import { z } from 'zod';
import type {
  BankAccount,
  BankTransaction,
  BankTransferRequest,
  BankTransferResponse,
} from '@kairos/shared';
import { env } from '../config/env.js';
import { HttpError } from './http-error.js';

/**
 * Abstraction over the bank provider. The rest of the API depends on this interface only,
 * so the mock bank can be replaced by a real open-banking provider (ADR 0004).
 */
export interface BankConnector {
  getAccounts(customerId: string): Promise<BankAccount[]>;
  getTransactions(accountId: string, from: Date, to: Date): Promise<BankTransaction[]>;
  /** Moves money between two accounts of the customer; the key makes retries safe. */
  transfer(
    customerId: string,
    request: BankTransferRequest,
    idempotencyKey: string,
  ): Promise<BankTransferResponse>;
}

// --- Responses from a third-party system are validated, never trusted (OWASP API10). ---

const accountSchema = z.object({
  accountId: z.string().min(1).max(100),
  customerId: z.string().min(1).max(100),
  type: z.enum(['CURRENT', 'SAVINGS']),
  name: z.string().max(100),
  iban: z.string().max(40),
  currency: z.literal('TND'),
  balanceMinor: z.number().int(),
});

const transactionSchema = z.object({
  transactionId: z.string().min(1).max(100),
  accountId: z.string().min(1).max(100),
  bookedAt: z.iso.datetime(),
  amountMinor: z.number().int(),
  currency: z.literal('TND'),
  creditDebit: z.enum(['CREDIT', 'DEBIT']),
  counterpartyName: z.string().max(200),
  description: z.string().max(200),
  channel: z.enum(['CARD', 'TRANSFER', 'DIRECT_DEBIT', 'ATM']),
  location: z.object({ city: z.string().max(100), country: z.string().length(2) }).nullable(),
});

const transferResponseSchema = z.object({
  transferId: z.string().min(1).max(100),
  bookedAt: z.iso.datetime(),
  fromAccountId: z.string().min(1).max(100),
  toAccountId: z.string().min(1).max(100),
  amountMinor: z.number().int().positive(),
});

/** Error body of the bank: only the code is read, to map known refusals. */
const bankErrorSchema = z.object({ error: z.object({ code: z.string().max(100) }) });

// Upper bounds protect memory against oversized responses.
const accountsResponseSchema = z.object({ accounts: z.array(accountSchema).max(20) });
const transactionsResponseSchema = z.object({
  transactions: z.array(transactionSchema).max(5000),
});

/** Calls the bank with a timeout and validates the response; maps failures to safe errors. */
async function callBank<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(new URL(path, env.MOCK_BANK_URL), {
      headers: { 'X-Api-Key': env.MOCK_BANK_API_KEY, Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Network error or timeout: details stay server-side.
    throw new HttpError(502, 'bank_unavailable', 'The bank is temporarily unavailable.');
  }

  if (response.status === 404) {
    throw new HttpError(404, 'bank_account_not_found', 'The bank account was not found.');
  }
  if (!response.ok) {
    throw new HttpError(502, 'bank_unavailable', 'The bank is temporarily unavailable.');
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new HttpError(502, 'bank_invalid_response', 'The bank returned unexpected data.');
  }
  return parsed.data;
}

/** HTTP implementation used by the application (mock bank in development). */
export const httpBankConnector: BankConnector = {
  async getAccounts(customerId) {
    const data = await callBank(
      `/v1/customers/${encodeURIComponent(customerId)}/accounts`,
      accountsResponseSchema,
    );
    return data.accounts;
  },

  async getTransactions(accountId, from, to) {
    const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    const data = await callBank(
      `/v1/accounts/${encodeURIComponent(accountId)}/transactions?${query.toString()}`,
      transactionsResponseSchema,
    );
    return data.transactions;
  },

  async transfer(customerId, request, idempotencyKey) {
    let response: Response;
    try {
      response = await fetch(
        new URL(`/v1/customers/${encodeURIComponent(customerId)}/transfers`, env.MOCK_BANK_URL),
        {
          method: 'POST',
          headers: {
            'X-Api-Key': env.MOCK_BANK_API_KEY,
            'Idempotency-Key': idempotencyKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(5_000),
        },
      );
    } catch {
      // Timeout or network error: the transfer may or may not have happened. Retrying with
      // the same Idempotency-Key is safe; here the error is reported and nothing is recorded.
      throw new HttpError(502, 'bank_unavailable', 'The bank is temporarily unavailable.');
    }

    if (!response.ok) {
      const body = bankErrorSchema.safeParse(await response.json().catch(() => null));
      if (
        response.status === 409 &&
        body.success &&
        body.data.error.code === 'insufficient_funds'
      ) {
        throw new HttpError(
          409,
          'insufficient_funds',
          'The account balance is too low for this transfer.',
        );
      }
      if (response.status === 404) {
        throw new HttpError(404, 'bank_account_not_found', 'The bank account was not found.');
      }
      throw new HttpError(502, 'bank_unavailable', 'The bank is temporarily unavailable.');
    }

    const parsed = transferResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new HttpError(502, 'bank_invalid_response', 'The bank returned unexpected data.');
    }
    return parsed.data;
  },
};
