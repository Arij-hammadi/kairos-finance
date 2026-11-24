/**
 * Kairos context model (requirement R2).
 * Single source of truth shared by the API (producer) and the web client (consumer).
 */

export const SECURITY_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

export const PRESSURE_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type PressureLevel = (typeof PRESSURE_LEVELS)[number];

/** How much the current session/action can be trusted. */
export interface SecurityContext {
  level: SecurityLevel;
  /** Normalized risk score in [0, 1]. */
  riskScore: number;
  /** Human-readable reasons, shown in the Security Center (explainability). */
  reasons: string[];
}

/** The user's current financial situation. */
export interface FinancialContext {
  budgetPressure: PressureLevel;
  daysToPayday: number | null;
  billsDueIn7Days: number;
}

/** Whether the user is receptive to non-urgent messages right now. */
export interface ReceptivityContext {
  quietHours: boolean;
  dismissedTipsToday: number;
}

/** Unified context object produced by the Context Engine. */
export interface KairosContext {
  userId: string;
  /** ISO 8601 timestamp of the evaluation. */
  evaluatedAt: string;
  security: SecurityContext;
  financial: FinancialContext;
  receptivity: ReceptivityContext;
}
