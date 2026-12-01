import type { SecurityLevel } from '@kairos/shared';

/**
 * Adaptation policy (requirement R4): what the application DOES with the context.
 * Pure functions: the whole policy is readable in one place and testable without I/O.
 */

export type LoginAction = 'allow' | 'challenge' | 'block';

export interface LoginDecision {
  action: LoginAction;
  /** Lifetime of the full session that results from this login. */
  sessionTtlHours: number;
  /** Why (written to the server logs; never sent to the client). */
  rationale: string;
}

/** Less trusted context, shorter session: a stolen cookie stays useful for less time. */
export function sessionTtlHours(level: SecurityLevel, defaultHours: number): number {
  if (level === 'HIGH') return Math.min(1, defaultHours);
  if (level === 'MEDIUM') return Math.min(2, defaultHours);
  return defaultHours;
}

/**
 * Login decision from the hybrid risk, the device and the account's protection.
 *
 * | Context                      | MFA enabled           | No MFA                      |
 * |------------------------------|-----------------------|-----------------------------|
 * | LOW, known device            | allow (no code)       | allow                       |
 * | LOW, new device              | challenge             | allow                       |
 * | MEDIUM                       | challenge, 2 h        | allow, 2 h                  |
 * | HIGH                         | challenge, 1 h        | block                       |
 */
export function decideLogin(input: {
  level: SecurityLevel;
  isNewDevice: boolean;
  mfaEnabled: boolean;
  defaultTtlHours: number;
}): LoginDecision {
  const ttl = sessionTtlHours(input.level, input.defaultTtlHours);
  if (input.level === 'LOW' && !input.isNewDevice) {
    return { action: 'allow', sessionTtlHours: ttl, rationale: 'familiar context: no extra step' };
  }
  if (input.mfaEnabled) {
    const why = input.level === 'LOW' ? 'new device' : `${input.level} risk`;
    return { action: 'challenge', sessionTtlHours: ttl, rationale: `${why}: second factor` };
  }
  if (input.level === 'HIGH') {
    return {
      action: 'block',
      sessionTtlHours: ttl,
      rationale: 'high risk and no second factor available',
    };
  }
  return {
    action: 'allow',
    sessionTtlHours: ttl,
    rationale:
      input.level === 'MEDIUM'
        ? 'medium risk without second factor: shorter session'
        : 'low risk on a new device',
  };
}

/** A second factor confirmed during the session covers sensitive actions for this long. */
export const STEP_UP_VALIDITY_MINUTES = 5;

export type SensitiveAction = 'allow' | 'step_up' | 'block';

export interface SensitiveActionDecision {
  action: SensitiveAction;
  /** Why (written to the server logs). */
  rationale: string;
}

/**
 * Sensitive actions during a session (moving money, linking or unlinking a bank), Step 9b.
 * The login decision (decideLogin) protects the entrance; this protects what happens next,
 * with the risk of the CURRENT request (login risk plus drift since login).
 *
 * | Session risk | Second factor confirmed < 5 min | MFA enabled | No MFA |
 * |--------------|---------------------------------|-------------|--------|
 * | LOW          | -                               | allow       | allow  |
 * | MEDIUM/HIGH  | allow                           | step up     | block  |
 */
export function decideSensitiveAction(input: {
  level: SecurityLevel;
  mfaEnabled: boolean;
  stepUpAt: Date | null;
  now: Date;
}): SensitiveActionDecision {
  if (input.level === 'LOW') return { action: 'allow', rationale: 'calm context' };
  const ageMs = input.stepUpAt ? input.now.getTime() - input.stepUpAt.getTime() : Infinity;
  // A recent step-up only counts while the second factor is still enabled.
  if (input.mfaEnabled && ageMs >= 0 && ageMs <= STEP_UP_VALIDITY_MINUTES * 60 * 1000) {
    return { action: 'allow', rationale: 'second factor confirmed recently' };
  }
  if (input.mfaEnabled) {
    return { action: 'step_up', rationale: `${input.level} session risk: second factor` };
  }
  return {
    action: 'block',
    rationale: `${input.level} session risk and no second factor available`,
  };
}

/**
 * Same session cookie, different device: the classic sign of a stolen cookie. The session
 * is destroyed instead of only raising the risk. A missing device identifier is not enough
 * (cleared browser storage): it only raises the risk (drift rule).
 */
export function shouldRevokeSession(
  loginDeviceIdHash: string | null,
  currentDeviceIdHash: string | null,
): boolean {
  return (
    loginDeviceIdHash !== null &&
    currentDeviceIdHash !== null &&
    loginDeviceIdHash !== currentDeviceIdHash
  );
}
