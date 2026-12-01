import { Router } from 'express';
import type { ContextSignalsView, FinancialContext, KairosContext } from '@kairos/shared';
import { acquireSignals, toSignalsView } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { getLinkedCustomerId, loadBankSnapshot } from '../services/bank.service.js';
import { buildKairosContext } from '../services/context.service.js';
import { buildFinancialContext } from '../services/budget.service.js';

export const contextRouter = Router();
contextRouter.use(requireAuth);

/** Unified context: security (session), financial and receptivity in one object. */
contextRouter.get('/', async (req, res) => {
  const auth = req.auth;
  if (!auth) {
    throw new HttpError(401, 'unauthenticated', 'Authentication required.');
  }
  const body: KairosContext = await buildKairosContext(
    auth.userId,
    auth.sessionId,
    acquireSignals(req),
  );
  if (body.financialStatus === 'bank_unavailable') {
    req.log.warn({ event: 'context_degraded' }, 'bank unavailable, financial context omitted');
  }
  req.log.info(
    {
      event: 'context_evaluated',
      riskLevel: body.security.level,
      riskScore: body.security.riskScore,
      financialStatus: body.financialStatus,
      receptive: body.receptivity.receptive,
    },
    'context evaluated',
  );
  // Personal financial data: never stored by browsers or intermediate caches.
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

/** Financial part of the context only. */
contextRouter.get('/financial', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const customerId = await getLinkedCustomerId(userId);
  const now = new Date();
  const { accounts, transactions } = await loadBankSnapshot(customerId, now);
  const body: FinancialContext = await buildFinancialContext(userId, accounts, transactions, now);
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

/** What the server perceives about the current request (transparency, testing). */
contextRouter.get('/signals', (req, res) => {
  const body: ContextSignalsView = toSignalsView(acquireSignals(req));
  res.json(body);
});
