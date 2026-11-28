import { Router } from 'express';
import type { ContextSignalsView, FinancialContext } from '@kairos/shared';
import { acquireSignals, toSignalsView } from '../lib/context-signals.js';
import { requireAuth } from '../middleware/require-auth.js';
import { getLinkedCustomerId, loadBankSnapshot } from '../services/bank.service.js';
import { computeFinancialContext } from '../services/financial-context.service.js';

export const contextRouter = Router();
contextRouter.use(requireAuth);

/** Financial part of the context (the unified /api/context endpoint comes in 7c). */
contextRouter.get('/financial', async (req, res) => {
  const customerId = await getLinkedCustomerId(req.auth?.userId ?? '');
  const now = new Date();
  const { accounts, transactions } = await loadBankSnapshot(customerId, now);
  const body: FinancialContext = computeFinancialContext(accounts, transactions, now);
  res.json(body);
});

/** What the server perceives about the current request (transparency, testing). */
contextRouter.get('/signals', (req, res) => {
  const body: ContextSignalsView = toSignalsView(acquireSignals(req));
  res.json(body);
});
