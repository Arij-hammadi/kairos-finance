import type { ReceptivityContext } from '@kairos/shared';

/** Non-urgent messages are held back between 22:00 and 07:00 (user's local time). */
const QUIET_HOURS_START = 22;
const QUIET_HOURS_END = 7;
/** After this many dismissed tips in a day, Kairos stops suggesting (no nagging). */
const MAX_DISMISSED_TIPS_PER_DAY = 3;

/**
 * Receptivity context (R2, R3): is now a good moment to interrupt the user?
 * Pure function: the notification arbiter (Step 9) decides what to do with it.
 * Urgent security alerts are never held back by receptivity.
 */
export function computeReceptivity(
  localHour: number,
  dismissedTipsToday: number,
): ReceptivityContext {
  const quietHours = localHour >= QUIET_HOURS_START || localHour < QUIET_HOURS_END;
  return {
    localHour,
    quietHours,
    dismissedTipsToday,
    receptive: !quietHours && dismissedTipsToday < MAX_DISMISSED_TIPS_PER_DAY,
  };
}
