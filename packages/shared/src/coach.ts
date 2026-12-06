import type { ReceptivityContext } from './context.js';

/**
 * Savings coach (Step 10d): short messages that turn the context into advice.
 * The notification arbiter decides which ones are shown now (requirement R1).
 */

/** From the most to the least urgent: security alerts are never held back. */
export const NUDGE_KINDS = ['security', 'warning', 'tip', 'celebration'] as const;
export type NudgeKind = (typeof NUDGE_KINDS)[number];

/** A page the message points to, for the details (an internal route, never an external URL). */
export interface NudgeLink {
  label: string;
  path: string;
  fragment?: string;
}

export interface Nudge {
  /** Stable identifier: the same situation keeps the same key (used for dismissals). */
  key: string;
  kind: NudgeKind;
  title: string;
  message: string;
  /** Why the user sees this message (explainability). */
  reason: string;
  /** Security alerts cannot be dismissed. */
  dismissible: boolean;
  /** Where to see the details, when there is a page for them. */
  link?: NudgeLink;
}

export interface CoachResponse {
  /** Messages to show now, most urgent first. */
  nudges: Nudge[];
  /** Non-urgent messages held back for now (quiet hours, too many dismissals, limit). */
  heldCount: number;
  receptivity: ReceptivityContext;
  /** True when amounts are hidden because the session is not fully trusted. */
  amountsMasked: boolean;
  evaluatedAt: string;
}
