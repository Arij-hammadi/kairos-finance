import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { BANK_CURRENCY } from '@kairos/shared';
import { parseAccountId, type LabelledTransaction } from '../data/generator.js';
import { injectTransaction } from '../data/store.js';
import { accountIdSchema } from '../lib/ids.js';

/** Fully specified demo transaction. */
const customSchema = z.object({
  scenario: z.literal('custom'),
  amountMinor: z.number().int().min(1).max(100_000_000),
  creditDebit: z.enum(['CREDIT', 'DEBIT']).default('DEBIT'),
  counterpartyName: z.string().min(1).max(80),
  description: z.string().min(1).max(120),
  channel: z.enum(['CARD', 'TRANSFER', 'DIRECT_DEBIT', 'ATM']).default('CARD'),
  city: z.string().min(1).max(60).default('TUNIS'),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('TN'),
  bookedAt: z.iso.datetime().optional(),
});

/** Preset suspicious transaction: large amount, unknown merchant, foreign country. */
const fraudSchema = z.object({
  scenario: z.literal('fraud'),
  bookedAt: z.iso.datetime().optional(),
});

const simulationSchema = z.discriminatedUnion('scenario', [fraudSchema, customSchema]);

/** Demo-only router: mounted only when MOCK_BANK_SIMULATION_ENABLED=true. */
export const simulationRouter = Router();

simulationRouter.post('/accounts/:accountId/simulate', (req, res) => {
  const accountId = accountIdSchema.safeParse(req.params.accountId);
  const input = simulationSchema.safeParse(req.body);
  if (!accountId.success || !input.success) {
    res.status(400).json({
      error: { code: 'invalid_request', message: 'Invalid account or simulation payload.' },
    });
    return;
  }
  const account = parseAccountId(accountId.data);
  if (!account) {
    res.status(404).json({ error: { code: 'account_not_found', message: 'Account not found.' } });
    return;
  }

  const data = input.data;
  const base = {
    transactionId: `tx_sim_${randomUUID()}`,
    accountId: accountId.data,
    bookedAt: data.bookedAt ?? new Date().toISOString(),
    currency: BANK_CURRENCY,
  };

  const transaction: LabelledTransaction =
    data.scenario === 'fraud'
      ? {
          ...base,
          amountMinor: -1_890_000,
          creditDebit: 'DEBIT',
          counterpartyName: 'ElectroWorld Ltd',
          description: 'CB ELECTROWORLD LTD LAGOS',
          channel: 'CARD',
          location: { city: 'LAGOS', country: 'NG' },
          category: 'shopping',
        }
      : {
          ...base,
          amountMinor: data.creditDebit === 'DEBIT' ? -data.amountMinor : data.amountMinor,
          creditDebit: data.creditDebit,
          counterpartyName: data.counterpartyName,
          description: data.description,
          channel: data.channel,
          location: { city: data.city, country: data.country },
          category: 'shopping',
        };

  injectTransaction(account.customerId, transaction);
  req.log.info(
    { event: 'transaction_injected', scenario: data.scenario, accountId: base.accountId },
    'transaction injected',
  );

  const { category: _category, ...publicTransaction } = transaction;
  res.status(201).json({ transaction: publicTransaction });
});
