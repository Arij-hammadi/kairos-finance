import type {
  CategorySpending,
  FinancialContext,
  GoalPlan,
  Nudge,
  NudgeLink,
  ReceptivityContext,
  SecurityContext,
  SpendingCommitment,
} from '@kairos/shared';
import { trackCommitments } from './commitment-tracking.service.js';

/**
 * Savings coach and notification arbiter (Step 10d, requirements R1 and R4).
 * Pure functions: what to say (proposeNudges) and whether to say it now (arbitrate) are
 * explainable and testable without a database, a bank or an AI.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** A category is flagged when it is at least 30 % above habits... */
const CATEGORY_RATIO = 1.3;
/** ...and the difference is worth mentioning (50 TND). */
const CATEGORY_MIN_EXCESS_MINOR = 50_000;
/** At most this many category messages at once (the biggest differences). */
const MAX_CATEGORY_NUDGES = 2;
/** The payday message is shown during the first days of the pay cycle. */
const PAYDAY_WINDOW_DAYS = 2;
/** A dismissed message stays hidden this long. */
export const SNOOZE_DAYS = 7;
/** Non-urgent messages shown at once; 1 when the user dismisses a lot (fatigue). */
const MAX_VISIBLE = 3;
const MAX_VISIBLE_WHEN_TIRED = 1;
/** Dismissals over the last 7 days after which Kairos backs off. */
const FATIGUE_DISMISSALS = 5;

const KIND_ORDER: Record<Nudge['kind'], number> = {
  security: 0,
  warning: 1,
  tip: 2,
  celebration: 3,
};

export interface CoachGoal {
  id: string;
  name: string;
  savedMinor: number;
  targetDate: string;
  plan: GoalPlan;
  /** Spending limits the user accepted with the plan (Step 11f). */
  commitments: SpendingCommitment[];
}

export interface CoachInputs {
  /** Risk of the current session (login risk plus drift). */
  security: SecurityContext;
  /** Most recent blocked sign-in of the last 7 days, if any. */
  lastBlockedLogin: { at: Date; country: string | null } | null;
  financial: FinancialContext | null;
  goals: CoachGoal[];
  /** Null when the categories are unknown (no bank, or AI categorizer unavailable). */
  categories: CategorySpending[] | null;
  /** Days since the last payday, or null if no payday was detected. */
  daysSincePayday: number | null;
}

/** "1,234 TND", or "•••" when amounts must not be displayed. */
function moneyFormatter(masked: boolean): (minor: number) => string {
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  return (minor) => (masked ? '•••' : `${format.format(minor / 1000)} TND`);
}

/** A goal named as the user typed it, quoted so that titles read well whatever its case. */
function quoted(name: string): string {
  return `“${name}”`;
}

/** "a", "a and b", "a, b and c". */
function listOf(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Every message that applies to the current context, most urgent first.
 * Amounts are masked when the session is not fully trusted: someone using a stolen session
 * should not learn the user's finances from the coach.
 */
export function proposeNudges(inputs: CoachInputs): { nudges: Nudge[]; amountsMasked: boolean } {
  const amountsMasked = inputs.security.level !== 'LOW';
  const money = moneyFormatter(amountsMasked);
  const nudges: Nudge[] = [];
  const { financial } = inputs;

  // --- Security: always relevant, never dismissible ---
  if (inputs.lastBlockedLogin) {
    const day = inputs.lastBlockedLogin.at.toISOString().slice(0, 10);
    const where = inputs.lastBlockedLogin.country ?? 'an unknown location';
    nudges.push({
      key: `security:blocked-login:${day}`,
      kind: 'security',
      title: 'Blocked sign-in attempt',
      message: `Someone signed in with your password from ${where} on ${day} and was blocked. Change your password and enable two-factor authentication.`,
      reason: 'A sign-in with your correct password was blocked in the last 7 days.',
      dismissible: false,
    });
  }
  if (inputs.security.level === 'HIGH') {
    nudges.push({
      key: 'security:session-risk',
      kind: 'security',
      title: 'This session looks unusual',
      message: 'If this is not you, sign out and change your password. Amounts are hidden.',
      reason: inputs.security.reasons.join('; '),
      dismissible: false,
    });
  }

  // --- Warnings: the goal savings of this pay cycle are at risk ---
  if (financial && financial.daysToPayday !== null && financial.daysToPayday > 0) {
    const reserve = financial.goalsReserveMinor;
    const projected = financial.projectedBalanceAtPaydayMinor;
    if (financial.safeToSpendPerDayMinor === 0) {
      nudges.push({
        key: 'warning:no-safe-spending',
        kind: 'warning',
        title: 'Nothing left to spend safely',
        message: `Your bills and goal savings already use your balance until payday (in ${financial.daysToPayday} days). Any spending now comes out of them.`,
        reason: 'Your safe-to-spend amount is 0.',
        dismissible: true,
      });
    } else if (reserve > 0 && projected !== null && projected < reserve) {
      nudges.push({
        key: 'warning:goals-at-risk',
        kind: 'warning',
        title: 'Your goal savings are at risk',
        message: `At your usual pace, you would have ${money(Math.max(0, projected))} left at payday, short of the ${money(reserve)} planned for your goals. Staying under ${money(financial.safeToSpendPerDayMinor ?? 0)} a day keeps them safe.`,
        reason: 'The payday forecast is below the goal savings of this pay cycle.',
        dismissible: true,
      });
    }
  }

  // --- Goals ---
  for (const goal of inputs.goals) {
    const { plan } = goal;
    if (plan.status === 'achieved') {
      nudges.push({
        key: `goal:${goal.id}:achieved`,
        kind: 'celebration',
        title: `Your goal ${quoted(goal.name)} is fully funded`,
        message: `You saved ${money(goal.savedMinor)} for ${quoted(goal.name)}. Well done!`,
        reason: 'A goal reached its target.',
        dismissible: true,
      });
    } else if (plan.status === 'behind') {
      nudges.push({
        key: `goal:${goal.id}:behind`,
        kind: 'warning',
        title: `Your goal ${quoted(goal.name)} is behind schedule`,
        message: `${money(goal.savedMinor)} saved, ${money(plan.expectedSavedMinor)} expected by now. Saving ${money(plan.requiredMonthlyMinor)} a month gets it back on track.`,
        reason: 'The savings are below the straight line from creation to target date.',
        dismissible: true,
      });
    } else if (plan.feasibility === 'unrealistic') {
      const fix = plan.suggestedTargetDate
        ? `${plan.suggestedTargetDate} would fit your budget.`
        : 'Lowering the amount would help.';
      nudges.push({
        key: `goal:${goal.id}:unrealistic`,
        kind: 'tip',
        title: `Your goal ${quoted(goal.name)} does not fit your budget`,
        message: `Reaching it by ${goal.targetDate} needs ${money(plan.requiredMonthlyMinor)} a month. ${fix}`,
        reason: 'The monthly saving needed is above what is left of your savings capacity.',
        dismissible: true,
      });
    } else if (plan.feasibility === 'tight') {
      nudges.push({
        key: `goal:${goal.id}:tight`,
        kind: 'tip',
        title: `Your goal ${quoted(goal.name)} leaves no margin`,
        message: `It needs ${money(plan.requiredMonthlyMinor)} a month, almost all of what is left of your savings capacity. A few unplanned expenses would put it behind.`,
        reason: 'The goal uses more than 60 % of the savings capacity left for it.',
        dismissible: true,
      });
    }
  }

  // --- Right moment: just after payday, pay yourself first ---
  if (
    financial &&
    financial.goalsReserveMinor > 0 &&
    inputs.daysSincePayday !== null &&
    inputs.daysSincePayday <= PAYDAY_WINDOW_DAYS
  ) {
    nudges.push({
      key: 'tip:payday',
      kind: 'tip',
      title: 'Payday: pay yourself first',
      message: `Set ${money(financial.goalsReserveMinor)} aside for your goals now, before the month's spending starts.`,
      reason: 'Right after payday, setting money aside is easiest.',
      dismissible: true,
    });
  }

  // --- Limits the user chose with a goal and has gone over (Step 11f) ---
  const overLimits = trackCommitments(inputs.goals, inputs.categories).filter(
    (item) => item.state === 'over',
  );
  const limitsLink: NudgeLink = {
    label: 'See your spending limits',
    path: '/goals',
    fragment: 'limits',
  };
  // Several limits passed: one message instead of one per category (non-intrusive, R1).
  if (overLimits.length > 1) {
    const goalNames = [...new Set(overLimits.flatMap((item) => item.goals.map((g) => g.name)))];
    nudges.push({
      key: `commitment:several-${overLimits.length}`,
      kind: 'warning',
      title: `${overLimits.length} limits you chose are passed`,
      message: `${capitalize(listOf(overLimits.map((item) => item.category)))} are above the monthly limits you accepted for ${listOf(goalNames.map(quoted))}.`,
      reason:
        'You kept these limits when you planned your goals; each is compared with the last 30 days.',
      dismissible: true,
      link: limitsLink,
    });
  }
  // Exactly one limit passed: the detailed message.
  const singleLimit = overLimits.length === 1 ? overLimits : [];
  for (const item of singleLimit) {
    nudges.push({
      key: `commitment:${item.category}`,
      kind: 'warning',
      title: `${capitalize(item.category)}: above the limit you chose`,
      message: `${money(item.spentMinor ?? 0)} in the last 30 days, above the ${money(item.limitMinor)} a month you accepted for ${item.goals.map((goal) => quoted(goal.name)).join(' and ')}.`,
      reason:
        'You kept this limit when you planned the goal; it is compared with the last 30 days.',
      link: limitsLink,
      dismissible: true,
    });
  }
  const alreadyWarned = new Set<string>(overLimits.map((item) => item.category));

  // --- Spending categories above habits (the biggest differences first) ---
  // A category already reported against its limit is not repeated (one message per topic).
  const drifting = (inputs.categories ?? [])
    .filter(
      (item) =>
        item.category !== null &&
        !alreadyWarned.has(item.category) &&
        item.usualMinor !== null &&
        item.ratio !== null &&
        item.ratio >= CATEGORY_RATIO &&
        item.currentMinor - item.usualMinor >= CATEGORY_MIN_EXCESS_MINOR,
    )
    .sort((a, b) => b.currentMinor - (b.usualMinor ?? 0) - (a.currentMinor - (a.usualMinor ?? 0)))
    .slice(0, MAX_CATEGORY_NUDGES);
  for (const item of drifting) {
    const percent = Math.round(((item.ratio ?? 1) - 1) * 100);
    nudges.push({
      key: `category:${item.category ?? 'unknown'}`,
      kind: 'tip',
      title: `${capitalize(item.category ?? 'other')} spending is up`,
      message: `${money(item.currentMinor)} in the last 30 days, ${percent} % more than usual (${money(item.usualMinor ?? 0)}).`,
      reason: `Compared with the average of the previous 30-day periods.`,
      dismissible: true,
    });
  }

  nudges.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  return { nudges, amountsMasked };
}

export interface ArbitrationInputs {
  receptivity: ReceptivityContext;
  /** Keys dismissed in the last SNOOZE_DAYS days. */
  snoozedKeys: Set<string>;
  /** Number of dismissals in the last 7 days (fatigue). */
  dismissalsLast7Days: number;
}

/**
 * Notification arbiter (non-intrusive, R1): security alerts are always shown; other
 * messages are hidden while dismissed, held back when the user is not receptive (quiet
 * hours, too many dismissals today) and limited in number (fewer when the user is tired
 * of them). Held messages are counted, so the interface can say "more later".
 */
export function arbitrate(
  candidates: Nudge[],
  { receptivity, snoozedKeys, dismissalsLast7Days }: ArbitrationInputs,
): { nudges: Nudge[]; heldCount: number } {
  const security = candidates.filter((nudge) => nudge.kind === 'security');
  const others = candidates.filter(
    (nudge) => nudge.kind !== 'security' && !snoozedKeys.has(nudge.key),
  );

  if (!receptivity.receptive) {
    return { nudges: security, heldCount: others.length };
  }
  const limit = dismissalsLast7Days >= FATIGUE_DISMISSALS ? MAX_VISIBLE_WHEN_TIRED : MAX_VISIBLE;
  return {
    nudges: [...security, ...others.slice(0, limit)],
    heldCount: Math.max(0, others.length - limit),
  };
}

/** Whole days elapsed since the start of the pay cycle. */
export function daysSince(start: Date, now: Date): number {
  return Math.floor((now.getTime() - start.getTime()) / DAY_MS);
}
