import type {
  BankAccount,
  BankTransaction,
  CategorySpending,
  EnrichedTransaction,
  FinanceModelsInfo,
  SpendingCategory,
} from '@kairos/shared';
import {
  AI_MAX_CATEGORIZE_ITEMS,
  AI_MAX_SCORED_TRANSACTIONS,
  httpAiClient,
  type AiClient,
} from '../lib/ai-client.js';
import { detectRecurringBills, excludeInternalTransfers } from './financial-context.service.js';

/**
 * Transaction understanding (Step 10a, requirements R3 and R5).
 * Hybrid like the login risk (ADR 0006): deterministic rules for what is certain,
 * the AI for the meaning of statement labels, and a safe result when the AI is unavailable.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

interface CategoryDecision {
  category: SpendingCategory | null;
  source: EnrichedTransaction['categorySource'];
  confidence: number | null;
}

/** Facts that need no AI: the channel or the account structure says it all. */
export function categorizeByRule(
  tx: BankTransaction,
  internalTransfer: boolean,
): SpendingCategory | null {
  if (internalTransfer) return 'savings';
  if (tx.channel === 'ATM') return 'cash';
  return null;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/** Rule first, AI for the rest; a missing or unsure AI leaves the transaction uncategorized. */
async function decideCategories(
  transactions: BankTransaction[],
  internalIds: Set<string>,
  ai: AiClient,
): Promise<{ decisions: Map<string, CategoryDecision>; modelVersion: string | null }> {
  const decisions = new Map<string, CategoryDecision>();
  const forAi: BankTransaction[] = [];

  for (const tx of transactions) {
    const ruled = categorizeByRule(tx, internalIds.has(tx.transactionId));
    if (ruled) {
      decisions.set(tx.transactionId, { category: ruled, source: 'rule', confidence: null });
    } else if (tx.description.trim().length > 0) {
      forAi.push(tx);
    }
  }

  let modelVersion: string | null = null;
  for (const batch of chunk(forAi, AI_MAX_CATEGORIZE_ITEMS)) {
    const answer = await ai.categorize(
      batch.map((tx) => ({ id: tx.transactionId, description: tx.description })),
    );
    if (!answer) break; // AI unavailable: the remaining transactions stay uncategorized.
    modelVersion = answer.modelVersion;
    for (const result of answer.results) {
      decisions.set(result.id, {
        category: result.category,
        source: result.category ? 'ai' : 'none',
        confidence: result.confidence,
      });
    }
  }

  return { decisions, modelVersion };
}

export interface EnrichOptions {
  now: Date;
  /** Only transactions of the last `days` days are returned (older ones are history). */
  days: number;
  /** IANA time zone of the user, for the spending model's notion of night time. */
  timezone: string;
  /** False skips the spending model (not needed for category totals). Default true. */
  scoreAnomalies?: boolean;
  ai?: AiClient;
}

export interface EnrichResult {
  transactions: EnrichedTransaction[];
  models: FinanceModelsInfo;
}

/**
 * Enriches the current account's transactions: category, internal transfer flag and
 * spending anomaly. The whole snapshot is analysed (habits need history); only the
 * requested window is returned, newest first.
 */
export async function enrichTransactions(
  accounts: BankAccount[],
  allTransactions: BankTransaction[],
  { now, days, timezone, scoreAnomalies = true, ai = httpAiClient }: EnrichOptions,
): Promise<EnrichResult> {
  const current = accounts.find((account) => account.type === 'CURRENT');
  if (!current) return { transactions: [], models: { categorizer: null, spending: null } };

  const notInternal = new Set(
    excludeInternalTransfers(allTransactions).map((tx) => tx.transactionId),
  );
  const internalIds = new Set(
    allTransactions
      .filter((tx) => !notInternal.has(tx.transactionId))
      .map((tx) => tx.transactionId),
  );

  const since = new Date(now.getTime() - days * DAY_MS);
  const history = allTransactions
    .filter((tx) => tx.accountId === current.accountId)
    .sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
  const inWindow = history.filter((tx) => new Date(tx.bookedAt) >= since);
  // Same bill detection as the financial context: one definition of "fixed cost".
  const billPayees = new Set(
    detectRecurringBills(
      history.filter((tx) => !internalIds.has(tx.transactionId)),
      now,
    ).map((bill) => bill.counterpartyName),
  );

  // Only the window is categorized (the AI works per label, it needs no history)...
  const categories = await decideCategories(inWindow, internalIds, ai);

  // ...but the spending model compares each recent debit with everything before it.
  const spendingHistory = history
    .filter((tx) => !internalIds.has(tx.transactionId))
    .slice(0, AI_MAX_SCORED_TRANSACTIONS);
  const scores =
    scoreAnomalies && spendingHistory.length > 0
      ? await ai.scoreTransactions({ timezone, since, transactions: spendingHistory })
      : null;
  const anomalies = new Map(
    (scores?.results ?? [])
      .filter((result) => result.isAnomaly)
      .map((result) => [
        result.transactionId,
        { score: result.anomalyScore, unusualFeatures: result.unusualFeatures },
      ]),
  );

  const transactions: EnrichedTransaction[] = inWindow.map((tx) => {
    const decision = categories.decisions.get(tx.transactionId);
    return {
      ...tx,
      category: decision?.category ?? null,
      categorySource: decision?.source ?? 'none',
      categoryConfidence: decision?.source === 'ai' ? decision.confidence : null,
      internalTransfer: internalIds.has(tx.transactionId),
      recurring: tx.amountMinor < 0 && billPayees.has(tx.counterpartyName),
      anomaly: anomalies.get(tx.transactionId) ?? null,
    };
  });

  return {
    transactions,
    models: { categorizer: categories.modelVersion, spending: scores?.modelVersion ?? null },
  };
}

/** Variable spending (positive millimes) per category between two instants. */
function spendingPerCategory(
  transactions: EnrichedTransaction[],
  from: Date,
  to: Date,
): Map<SpendingCategory | null, { totalMinor: number; count: number }> {
  const totals = new Map<SpendingCategory | null, { totalMinor: number; count: number }>();
  for (const tx of transactions) {
    if (tx.amountMinor >= 0 || tx.internalTransfer || tx.recurring) continue;
    const at = new Date(tx.bookedAt);
    if (at < from || at >= to) continue;
    const entry = totals.get(tx.category) ?? { totalMinor: 0, count: 0 };
    entry.totalMinor += -tx.amountMinor;
    entry.count += 1;
    totals.set(tx.category, entry);
  }
  return totals;
}

/** Number of previous periods averaged to define the user's habits. */
const USUAL_PERIODS = 3;

/**
 * Variable spending per category over the last `periodDays` days compared with the average
 * of the previous periods of the same length. A rolling window stays meaningful on any day
 * (a calendar month is almost empty on the 1st). Recurring bills are left out: a monthly bill
 * falls in a 30-day window 0, 1 or 2 times, which would create false "spikes".
 * Expects enriched transactions covering the analysis window (4 periods of 30 days).
 */
export function summarizeSpendingByCategory(
  transactions: EnrichedTransaction[],
  now: Date,
  periodDays = 30,
): CategorySpending[] {
  const periodMs = periodDays * DAY_MS;
  const current = spendingPerCategory(transactions, new Date(now.getTime() - periodMs), now);

  const previous: ReturnType<typeof spendingPerCategory>[] = [];
  for (let back = 1; back <= USUAL_PERIODS; back++) {
    const end = new Date(now.getTime() - back * periodMs);
    const start = new Date(end.getTime() - periodMs);
    // Only periods fully covered by the available history are comparable.
    if (!transactions.some((tx) => new Date(tx.bookedAt) < start)) continue;
    previous.push(spendingPerCategory(transactions, start, end));
  }

  const allCategories = new Set([...current.keys(), ...previous.flatMap((p) => [...p.keys()])]);

  return [...allCategories]
    .map((category): CategorySpending => {
      const latest = current.get(category) ?? { totalMinor: 0, count: 0 };
      const usual =
        previous.length > 0
          ? Math.round(
              previous.reduce((sum, p) => sum + (p.get(category)?.totalMinor ?? 0), 0) /
                previous.length,
            )
          : null;
      return {
        category,
        currentMinor: latest.totalMinor,
        usualMinor: usual,
        ratio: usual ? Math.round((latest.totalMinor / usual) * 100) / 100 : null,
        transactionCount: latest.count,
      };
    })
    .sort((a, b) => b.currentMinor - a.currentMinor);
}
