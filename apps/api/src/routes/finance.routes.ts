import { Router } from 'express';
import { z } from 'zod';
import {
  MAX_MANUAL_INCOME_MINOR,
  type EnrichedTransactionsResponse,
  type FinancialStatus,
  type IncomeResponse,
  type IncomeSettings,
  type SpendingByCategoryResponse,
} from '@kairos/shared';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { requireCalmContext } from '../middleware/require-calm-context.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/user.model.js';
import {
  ANALYSIS_WINDOW_DAYS,
  getLinkedCustomerId,
  loadBankSnapshot,
} from '../services/bank.service.js';
import { detectPaydayOf } from '../services/financial-context.service.js';
import { computeMonthlyCashflow } from '../services/goal-planning.service.js';
import { loadIncomeSettings } from '../services/income.service.js';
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

/** Income corrections: null keeps what Kairos detects; amounts in millimes. */
const incomeSchema = z.strictObject({
  monthlyIncomeMinor: z.number().int().min(0).max(MAX_MANUAL_INCOME_MINOR).nullable(),
  payday: z.number().int().min(1).max(31).nullable(),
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

/**
 * Your income (Step 12b): what Kairos detected from the bank, and the corrections the user
 * entered. Without a bank, only the corrections are known.
 */
financeRouter.get('/income', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const now = new Date();
  const body: IncomeResponse = {
    financialStatus: 'available',
    detected: { monthlyIncomeMinor: null, payday: null, monthsObserved: null },
    manual: await loadIncomeSettings(userId),
  };
  try {
    const customerId = await getLinkedCustomerId(userId);
    const { accounts, transactions } = await loadBankSnapshot(customerId, now);
    const cashflow = computeMonthlyCashflow(accounts, transactions, now);
    body.detected = {
      monthlyIncomeMinor: cashflow?.incomeMinor ?? null,
      payday: detectPaydayOf(accounts, transactions),
      monthsObserved: cashflow?.monthsObserved ?? null,
    };
  } catch (err) {
    const status: FinancialStatus | null =
      err instanceof HttpError && err.code === 'bank_not_linked'
        ? 'bank_not_linked'
        : err instanceof HttpError && err.status >= 500
          ? 'bank_unavailable'
          : null;
    if (!status) throw err;
    body.financialStatus = status;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

/**
 * Saves the user's income corrections. They change every plan and the daily amount, so in an
 * unusual session a code is asked first (step-up, ADR 0026). The log never holds an amount.
 */
financeRouter.put('/income', requireCalmContext, validateBody(incomeSchema), async (req, res) => {
  const { monthlyIncomeMinor, payday } = req.body as IncomeSettings;
  await User.updateOne(
    { _id: req.auth?.userId },
    { manualIncomeMinor: monthlyIncomeMinor, manualPayday: payday },
  );
  req.log.info(
    {
      userId: req.auth?.userId,
      event: 'income_corrected',
      income: monthlyIncomeMinor !== null,
      payday: payday !== null,
    },
    'income corrections saved',
  );
  res.status(204).end();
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
