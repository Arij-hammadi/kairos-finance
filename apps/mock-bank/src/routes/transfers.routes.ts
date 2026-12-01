import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { BANK_CURRENCY, type BankTransferResponse } from '@kairos/shared';
import type { LabelledTransaction } from '../data/generator.js';
import { getAccounts, injectTransaction } from '../data/store.js';
import { accountIdSchema, customerIdSchema } from '../lib/ids.js';

/** Internal transfer between two accounts of the same customer. Unknown fields are rejected. */
const transferSchema = z.strictObject({
  fromAccountId: accountIdSchema,
  toAccountId: accountIdSchema,
  amountMinor: z.number().int().min(1).max(100_000_000),
  reference: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9 .:_-]+$/),
});

/**
 * Idempotency (like real payment APIs): a client that retries after a timeout sends the same
 * Idempotency-Key and gets the first result back instead of moving the money twice.
 * In memory, like the other simulated events: lost on restart. Bounded in size.
 */
const MAX_REMEMBERED_TRANSFERS = 10_000;
const processed = new Map<string, { fingerprint: string; result: BankTransferResponse }>();

function remember(key: string, fingerprint: string, result: BankTransferResponse): void {
  if (processed.size >= MAX_REMEMBERED_TRANSFERS) {
    const oldest = processed.keys().next().value;
    if (oldest !== undefined) processed.delete(oldest);
  }
  processed.set(key, { fingerprint, result });
}

function error(code: string, message: string) {
  return { error: { code, message } };
}

export const transfersRouter = Router();

transfersRouter.post('/customers/:customerId/transfers', (req, res) => {
  const customerId = customerIdSchema.safeParse(req.params.customerId);
  const idempotencyKey = z.uuid().safeParse(req.get('Idempotency-Key'));
  const input = transferSchema.safeParse(req.body);
  if (!customerId.success || !idempotencyKey.success || !input.success) {
    res
      .status(400)
      .json(error('invalid_request', 'Invalid customer, Idempotency-Key header or transfer.'));
    return;
  }

  const transfer = input.data;
  const storeKey = `${customerId.data}:${idempotencyKey.data}`;
  const fingerprint = createHash('sha256').update(JSON.stringify(transfer)).digest('hex');
  const previous = processed.get(storeKey);
  if (previous) {
    if (previous.fingerprint !== fingerprint) {
      res
        .status(409)
        .json(error('idempotency_key_reused', 'This key was already used for another transfer.'));
      return;
    }
    res.status(200).json(previous.result);
    return;
  }

  if (transfer.fromAccountId === transfer.toAccountId) {
    res.status(400).json(error('same_account', 'The two accounts must be different.'));
    return;
  }
  // Both accounts must belong to this customer (no transfer to someone else's account).
  const accounts = getAccounts(customerId.data);
  const from = accounts.find((account) => account.accountId === transfer.fromAccountId);
  const to = accounts.find((account) => account.accountId === transfer.toAccountId);
  if (!from || !to) {
    res.status(404).json(error('account_not_found', 'Account not found.'));
    return;
  }
  if (from.balanceMinor < transfer.amountMinor) {
    res.status(409).json(error('insufficient_funds', 'The balance is too low for this transfer.'));
    return;
  }

  // Same instant and amount on both sides: clients can recognize it as an internal transfer.
  const bookedAt = new Date().toISOString();
  const reference = transfer.reference.toUpperCase();
  const side = (
    accountId: string,
    amountMinor: number,
    counterpartyName: string,
    description: string,
  ): LabelledTransaction => ({
    transactionId: `tx_trf_${randomUUID()}`,
    accountId,
    bookedAt,
    amountMinor,
    currency: BANK_CURRENCY,
    creditDebit: amountMinor < 0 ? 'DEBIT' : 'CREDIT',
    counterpartyName,
    description,
    channel: 'TRANSFER',
    location: null,
    category: 'savings',
  });
  injectTransaction(
    customerId.data,
    side(from.accountId, -transfer.amountMinor, to.name, `VIR EMIS ${reference}`),
  );
  injectTransaction(
    customerId.data,
    side(to.accountId, transfer.amountMinor, from.name, `VIR RECU ${reference}`),
  );

  const result: BankTransferResponse = {
    transferId: `trf_${randomUUID()}`,
    bookedAt,
    fromAccountId: from.accountId,
    toAccountId: to.accountId,
    amountMinor: transfer.amountMinor,
  };
  remember(storeKey, fingerprint, result);
  req.log.info(
    { event: 'transfer_booked', transferId: result.transferId, customerId: customerId.data },
    'internal transfer booked',
  );
  res.status(201).json(result);
});
