import { z } from 'zod';
import { SPENDING_CATEGORIES, type BankTransaction, type SecurityFeatures } from '@kairos/shared';
import { env } from '../config/env.js';
import { logger } from './logger.js';

/**
 * Client of the internal AI engine (services/ai-engine).
 * The AI is an extra opinion, never a single point of failure: any problem (disabled,
 * timeout, network error, error status, unexpected response) returns null and the caller
 * keeps its rule-based result.
 */

/** Limits of the AI engine endpoints (see services/ai-engine/app/main.py). */
export const AI_MAX_CATEGORIZE_ITEMS = 500;
export const AI_MAX_SCORED_TRANSACTIONS = 2000;

// Responses from another service are validated, never trusted (OWASP API10).
const loginScoreSchema = z.object({
  model: z.string().max(100),
  modelVersion: z.string().max(100),
  anomalyScore: z.number().min(0).max(1),
  isAnomaly: z.boolean(),
  unusualFeatures: z.array(z.string().max(100)).max(20),
});

const confidenceSchema = z.number().min(0).max(1);

const categorizationSchema = z.object({
  model: z.string().max(100),
  modelVersion: z.string().max(100),
  results: z
    .array(
      z.object({
        id: z.string().max(100),
        // An unknown category is a contract violation: the whole answer is rejected.
        category: z.enum(SPENDING_CATEGORIES).nullable(),
        confidence: confidenceSchema,
        alternatives: z
          .array(z.object({ category: z.enum(SPENDING_CATEGORIES), confidence: confidenceSchema }))
          .max(5),
      }),
    )
    .max(AI_MAX_CATEGORIZE_ITEMS),
});

const spendingScoresSchema = z.object({
  model: z.string().max(100),
  modelVersion: z.string().max(100),
  results: z
    .array(
      z.object({
        transactionId: z.string().max(100),
        anomalyScore: z.number().min(0).max(1),
        isAnomaly: z.boolean(),
        unusualFeatures: z.array(z.string().max(100)).max(20),
      }),
    )
    .max(AI_MAX_SCORED_TRANSACTIONS),
});

export type AiLoginScore = z.infer<typeof loginScoreSchema>;
export type AiCategorization = z.infer<typeof categorizationSchema>;
export type AiSpendingScores = z.infer<typeof spendingScoresSchema>;

/** A statement label to categorize (the id links the answer back to the transaction). */
export interface CategorizeItem {
  id: string;
  description: string;
}

export interface ScoreTransactionsInput {
  /** IANA time zone of the user: night-time spending is judged in local time. */
  timezone: string;
  /** Only debits booked at or after this instant are scored; older ones are the history. */
  since: Date;
  transactions: BankTransaction[];
}

/** Abstraction used by the services: tests can provide a fake implementation. */
export interface AiClient {
  scoreLogin(features: SecurityFeatures): Promise<AiLoginScore | null>;
  categorize(items: CategorizeItem[]): Promise<AiCategorization | null>;
  scoreTransactions(input: ScoreTransactionsInput): Promise<AiSpendingScores | null>;
}

/**
 * Only the fields the spending model needs, clipped to the engine's limits: one unusual
 * statement must not make the engine reject the whole batch.
 */
function toAiTransaction(tx: BankTransaction) {
  return {
    transactionId: tx.transactionId,
    bookedAt: tx.bookedAt,
    amountMinor: tx.amountMinor,
    counterpartyName: tx.counterpartyName.slice(0, 120) || 'UNKNOWN',
    location: tx.location
      ? { city: tx.location.city.slice(0, 80) || 'UNKNOWN', country: tx.location.country }
      : null,
  };
}

if (!env.AI_ENGINE_API_KEY) {
  logger.warn({ event: 'ai_disabled' }, 'AI engine disabled (no AI_ENGINE_API_KEY): rules only');
}

async function callAi<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T | null> {
  if (!env.AI_ENGINE_API_KEY) return null;
  try {
    const response = await fetch(new URL(path, env.AI_ENGINE_URL), {
      method: 'POST',
      headers: {
        'X-Api-Key': env.AI_ENGINE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(env.AI_ENGINE_TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.warn(
        { event: 'ai_unavailable', path, status: response.status },
        'AI engine error, rules only',
      );
      return null;
    }
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) {
      logger.warn({ event: 'ai_invalid_response', path }, 'unexpected AI response, rules only');
      return null;
    }
    return parsed.data;
  } catch (err) {
    // TimeoutError (too slow) or TypeError (unreachable): the details stay in the logs.
    const reason = err instanceof Error ? err.name : 'unknown';
    logger.warn({ event: 'ai_unavailable', path, reason }, 'AI engine unreachable, rules only');
    return null;
  }
}

/** HTTP implementation used by the application. */
export const httpAiClient: AiClient = {
  scoreLogin: (features) => callAi('/v1/score/login', features, loginScoreSchema),

  categorize: (items) => callAi('/v1/categorize', { transactions: items }, categorizationSchema),

  scoreTransactions: ({ timezone, since, transactions }) =>
    callAi(
      '/v1/score/transactions',
      { timezone, since: since.toISOString(), transactions: transactions.map(toAiTransaction) },
      spendingScoresSchema,
    ),
};
