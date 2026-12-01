import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  BankAccountsResponse,
  BankLinkResponse,
  BankTransactionsResponse,
} from '@kairos/shared';
import { httpBankConnector } from '../lib/bank-connector.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { requireCalmContext } from '../middleware/require-calm-context.js';
import { User } from '../models/user.model.js';
import { getLinkedCustomerId, loadBankSnapshot } from '../services/bank.service.js';

const transactionsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(180).default(30),
});

export const bankRouter = Router();

// Every bank route requires a fully authenticated session.
bankRouter.use(requireAuth);

/** Simulated open-banking consent: create an unguessable customer reference at the bank. */
bankRouter.post('/link', requireCalmContext, async (req, res) => {
  const user = await User.findById(req.auth?.userId);
  if (!user) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  if (user.bankCustomerId) {
    throw new HttpError(409, 'bank_already_linked', 'A bank account is already linked.');
  }

  const customerId = `kairos-${randomBytes(8).toString('hex')}`;
  // Contact the bank BEFORE saving: if it is unavailable, nothing is stored.
  const accounts = await httpBankConnector.getAccounts(customerId);
  user.bankCustomerId = customerId;
  await user.save();

  req.log.info({ userId: user.id, event: 'bank_linked' }, 'bank account linked');
  const body: BankLinkResponse = { accounts };
  res.status(201).json(body);
});

/** The user withdraws consent: Kairos forgets the bank reference. */
bankRouter.delete('/link', requireCalmContext, async (req, res) => {
  await User.updateOne({ _id: req.auth?.userId }, { bankCustomerId: null });
  req.log.info({ userId: req.auth?.userId, event: 'bank_unlinked' }, 'bank account unlinked');
  res.status(204).end();
});

bankRouter.get('/accounts', async (req, res) => {
  const customerId = await getLinkedCustomerId(req.auth?.userId ?? '');
  const body: BankAccountsResponse = {
    accounts: await httpBankConnector.getAccounts(customerId),
  };
  res.json(body);
});

bankRouter.get('/transactions', async (req, res) => {
  const query = transactionsQuerySchema.safeParse(req.query);
  if (!query.success) {
    throw new HttpError(400, 'validation_failed', 'days: must be an integer between 1 and 180');
  }
  const customerId = await getLinkedCustomerId(req.auth?.userId ?? '');
  const { transactions } = await loadBankSnapshot(customerId, new Date(), query.data.days);
  const body: BankTransactionsResponse = {
    transactions: transactions.sort((a, b) => b.bookedAt.localeCompare(a.bookedAt)),
  };
  res.json(body);
});
