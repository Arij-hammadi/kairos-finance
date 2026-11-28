import { Router } from 'express';
import type { FinancialContext } from '@kairos/shared';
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
