import { Router } from 'express';
import { z } from 'zod';
import type { EnrichedTransactionsResponse, SpendingByCategoryResponse } from '@kairos/shared';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import {
  ANALYSIS_WINDOW_DAYS,
  getLinkedCustomerId,
  loadBankSnapshot,
} from '../services/bank.service.js';
import {
  enrichTransactions,
  summarizeSpendingByCategory,
} from '../services/transaction-insights.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** 4 periods of 30 days fit in the 120-day analysis window (1 current + 3 for habits). */
const SPENDING_PERIOD_DAYS = 30;

const transactionsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(ANALYSIS_WINDOW_DAYS).default(30),
});

/** Finance features (Step 10): what Kairos understands about the user's money. */
export const financeRouter = Router();
financeRouter.use(requireAuth);

/** Transactions with their category, transfer flag and spending anomaly. */
financeRouter.get('/transactions', async (req, res) => {
  const query = transactionsQuerySchema.safeParse(req.query);
  if (!query.success) {
    throw new HttpError(
      400,
      'validation_failed',
      `days: must be an integer between 1 and ${ANALYSIS_WINDOW_DAYS}`,
    );
  }
  const signals = acquireSignals(req);
  const customerId = await getLinkedCustomerId(req.auth?.userId ?? '');
  const { accounts, transactions } = await loadBankSnapshot(customerId, signals.at);
  const result = await enrichTransactions(accounts, transactions, {
    now: signals.at,
    days: query.data.days,
    timezone: signals.effectiveTimezone,
  });

  const body: EnrichedTransactionsResponse = result;
  req.log.info(
    {
      event: 'transactions_enriched',
      count: result.transactions.length,
      uncategorized: result.transactions.filter((tx) => tx.category === null).length,
      anomalies: result.transactions.filter((tx) => tx.anomaly !== null).length,
      models: result.models,
    },
    'transactions enriched',
  );
  // Personal financial data: never stored by browsers or intermediate caches.
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

/** Spending per category over the last 30 days compared with the user's habits. */
financeRouter.get('/spending', async (req, res) => {
  const signals = acquireSignals(req);
  const customerId = await getLinkedCustomerId(req.auth?.userId ?? '');
  const { accounts, transactions } = await loadBankSnapshot(customerId, signals.at);
  const result = await enrichTransactions(accounts, transactions, {
    now: signals.at,
    days: ANALYSIS_WINDOW_DAYS,
    timezone: signals.effectiveTimezone,
    scoreAnomalies: false,
  });

  const body: SpendingByCategoryResponse = {
    periodDays: SPENDING_PERIOD_DAYS,
    from: new Date(signals.at.getTime() - SPENDING_PERIOD_DAYS * DAY_MS).toISOString(),
    to: signals.at.toISOString(),
    categories: summarizeSpendingByCategory(result.transactions, signals.at, SPENDING_PERIOD_DAYS),
    models: result.models,
  };
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});
