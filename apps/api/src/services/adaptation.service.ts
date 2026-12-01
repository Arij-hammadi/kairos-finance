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
