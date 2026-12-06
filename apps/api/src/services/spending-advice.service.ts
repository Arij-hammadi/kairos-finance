import type { CategorySpending, SpendingCategory, SpendingCut } from '@kairos/shared';

/**
 * Spending advice for a goal (Step 11e, requirement R4): which of the user's own habits
 * could fund it. Pure function, no I/O: every proposal is explainable and testable.
 *
 * Only categories a person can adjust are considered, each with a maximum reduction so
 * the advice stays realistic: leisure spending by at most a quarter, everyday needs
 * (groceries, transport) by at most a tenth. Rent, utilities, telecom, health, income,
 * savings and uncategorized spending are never touched.
 */
export const MAX_REDUCTION: Partial<Record<SpendingCategory, number>> = {
  restaurants: 0.25,
  shopping: 0.25,
  entertainment: 0.25,
  subscriptions: 0.25,
  cash: 0.15,
  groceries: 0.1,
  transport: 0.1,
};

/** A 30-day window expressed per average month (30.44 days). */
const MONTH_PER_PERIOD = 30.44 / 30;
/** Proposals are rounded to whole dinars: easier to follow than millimes. */
const DINAR = 1_000;
/** Below this, a change is not worth asking for. */
const MIN_CUT_MINOR = 5 * DINAR;

/**
 * Proposes monthly limits that free `gapMinor` per month, largest possible cuts first, so
 * the user changes as few habits as possible. Each limit starts from the user's usual
 * spending (their habits), or from the last 30 days when there is no history yet.
 * May free less than the gap: the caller then reports that the plan stays tight.
 */
export function recommendCuts(categories: CategorySpending[], gapMinor: number): SpendingCut[] {
  if (gapMinor <= 0) return [];

  const candidates = categories.flatMap((item) => {
    const share = item.category ? MAX_REDUCTION[item.category] : undefined;
    if (!item.category || share === undefined) return [];
    const monthly = (item.usualMinor ?? item.currentMinor) * MONTH_PER_PERIOD;
    const usual = Math.round(monthly / DINAR) * DINAR;
    const maxCut = Math.floor((usual * share) / DINAR) * DINAR;
    if (maxCut < MIN_CUT_MINOR) return [];
    return [{ category: item.category, usual, maxCut }];
  });
  candidates.sort((a, b) => b.maxCut - a.maxCut);

  const cuts: SpendingCut[] = [];
  let remaining = gapMinor;
  for (const candidate of candidates) {
    if (remaining <= 0) break;
    const needed = Math.ceil(remaining / DINAR) * DINAR;
    const cut = Math.max(MIN_CUT_MINOR, Math.min(candidate.maxCut, needed));
    cuts.push({
      category: candidate.category,
      usualMonthlyMinor: candidate.usual,
      suggestedMonthlyMinor: candidate.usual - cut,
      cutMinor: cut,
    });
    remaining -= cut;
  }
  return cuts;
}
