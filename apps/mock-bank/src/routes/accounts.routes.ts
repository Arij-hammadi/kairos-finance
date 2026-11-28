import { Router } from 'express';
import { z } from 'zod';
import type { BankAccountsResponse, BankTransactionsResponse } from '@kairos/shared';
import { getAccounts, getTransactions } from '../data/store.js';
import { accountIdSchema, customerIdSchema } from '../lib/ids.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Optional ISO 8601 UTC bounds; defaults to the last 90 days (never "everything"). */
const rangeSchema = z
  .object({ from: z.iso.datetime().optional(), to: z.iso.datetime().optional() })
  .transform(({ from, to }) => {
    const end = to ? new Date(to) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 90 * DAY_MS);
    return { from: start, to: end };
  })
  .refine(({ from, to }) => from <= to, { message: '"from" must be before "to"' });

export const accountsRouter = Router();

accountsRouter.get('/customers/:customerId/accounts', (req, res) => {
  const customerId = customerIdSchema.safeParse(req.params.customerId);
  if (!customerId.success) {
    res.status(400).json({
      error: { code: 'invalid_customer_id', message: 'Invalid customer identifier.' },
    });
    return;
  }
  const body: BankAccountsResponse = { accounts: getAccounts(customerId.data) };
  res.json(body);
});

accountsRouter.get('/accounts/:accountId/transactions', (req, res) => {
  const accountId = accountIdSchema.safeParse(req.params.accountId);
  const range = rangeSchema.safeParse(req.query);
  if (!accountId.success || !range.success) {
    res.status(400).json({
      error: { code: 'invalid_request', message: 'Invalid account identifier or date range.' },
    });
    return;
  }
  const transactions = getTransactions(accountId.data, range.data.from, range.data.to);
  if (!transactions) {
    res.status(404).json({ error: { code: 'account_not_found', message: 'Account not found.' } });
    return;
  }
  const body: BankTransactionsResponse = { transactions };
  res.json(body);
});
