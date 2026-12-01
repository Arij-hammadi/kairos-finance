import type { GeoLocation, SecurityContext, SecurityFeatures, SecurityLevel } from '@kairos/shared';
import type { AiLoginScore } from '../lib/ai-client.js';
import type { ContextSignals } from '../lib/context-signals.js';
import { distanceKm } from '../lib/geo.js';
import { isBlocklisted } from '../lib/ip-blocklist.js';

/**
 * Security context interpretation (requirement R3): signals + history -> features -> risk.
 * Pure functions only (no I/O): deterministic, explainable and testable.
 */

export interface PastLogin {
  at: Date;
  geo: GeoLocation | null;
  localHour: number;
}

export interface SecurityHistory {
  /** Past successful logins, most recent first. */
  successfulLogins: PastLogin[];
  deviceSeenCount: number;
  failedAttempts1h: number;
}

/** Generous distance threshold: robust to approximate (country-level) geolocation. */
const IMPOSSIBLE_TRAVEL_MIN_KM = 500;
/** Faster than a commercial flight. */
const IMPOSSIBLE_TRAVEL_SPEED_KMH = 900;
const UNUSUAL_HOUR_DEVIATION = 4;
const MIN_HISTORY_FOR_HOUR = 3;
const FAILED_ATTEMPTS_THRESHOLD = 3;

/** Distance between two hours on a 24-hour clock (23:00 and 01:00 are 2 hours apart). */
function circularHourDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 24;
  return Math.min(diff, 24 - diff);
}

export function computeSecurityFeatures(
  signals: ContextSignals,
  history: SecurityHistory,
): SecurityFeatures {
  const logins = history.successfulLogins;
  const last = logins[0];

  const knownCountries = new Set(
    logins
      .map((login) => login.geo?.country)
      .filter((country): country is string => Boolean(country)),
  );
  // Without history there is no "usual" country to compare with.
  const isNewCountry =
    signals.geo !== null && knownCountries.size > 0 && !knownCountries.has(signals.geo.country);

  let distanceFromLastKm: number | null = null;
  let travelSpeedKmh: number | null = null;
  if (signals.geo && last?.geo) {
    distanceFromLastKm = Math.round(distanceKm(last.geo, signals.geo));
    // At least one minute, so two logins in the same second never divide by zero.
    const hours = Math.max((signals.at.getTime() - last.at.getTime()) / 3_600_000, 1 / 60);
    travelSpeedKmh = Math.round(distanceFromLastKm / hours);
  }
  const impossibleTravel =
    distanceFromLastKm !== null &&
    travelSpeedKmh !== null &&
    distanceFromLastKm >= IMPOSSIBLE_TRAVEL_MIN_KM &&
    travelSpeedKmh > IMPOSSIBLE_TRAVEL_SPEED_KMH;

  const hourDeviation =
    logins.length >= MIN_HISTORY_FOR_HOUR
      ? Math.min(...logins.map((login) => circularHourDistance(login.localHour, signals.localHour)))
      : null;

  return {
    historySize: logins.length,
    isNewDevice: history.deviceSeenCount === 0,
    deviceSeenCount: history.deviceSeenCount,
    isNewCountry,
    distanceFromLastKm,
    travelSpeedKmh,
    impossibleTravel,
    hourDeviation,
    failedAttempts1h: history.failedAttempts1h,
    ipBlocklisted: isBlocklisted(signals.ip),
    timezoneMismatch: signals.timezoneMismatch,
  };
}

/** One explainable rule: when it applies, it adds its weight and its reason. */
interface Rule {
  applies: (features: SecurityFeatures, signals: ContextSignals) => boolean;
  weight: number;
  reason: (features: SecurityFeatures, signals: ContextSignals) => string;
}

/**
 * Declarative rule table (the single place to tune the baseline risk model).
 * One weak signal stays LOW (non-intrusive); two combine to MEDIUM; one strong signal is HIGH.
 */
const RULES: readonly Rule[] = [
  {
    applies: (f) => f.ipBlocklisted,
    weight: 0.6,
    reason: () => 'Network address belongs to an anonymizing network (blocklist)',
  },
  {
    applies: (f) => f.impossibleTravel,
    weight: 0.6,
    reason: (f) =>
      `Impossible travel: ${f.distanceFromLastKm} km from the previous login at about ${f.travelSpeedKmh} km/h`,
  },
  {
    applies: (f) => f.isNewCountry,
    weight: 0.3,
    reason: (_f, s) => `First login from this country (${s.geo?.country ?? 'unknown'})`,
  },
  {
    applies: (f) => f.isNewDevice && f.historySize > 0,
    weight: 0.25,
    reason: () => 'New or unrecognized device',
  },
  {
    applies: (f) => f.historySize === 0,
    weight: 0.2,
    reason: () => 'No login history yet',
  },
  {
    applies: (f) => f.failedAttempts1h >= FAILED_ATTEMPTS_THRESHOLD,
    weight: 0.2,
    reason: (f) => `${f.failedAttempts1h} failed attempts in the last hour`,
  },
  {
    applies: (f) => f.timezoneMismatch,
    weight: 0.15,
    reason: () => 'Device time zone does not match the network location',
  },
  {
    applies: (f) => f.hourDeviation !== null && f.hourDeviation >= UNUSUAL_HOUR_DEVIATION,
    weight: 0.15,
    reason: (_f, s) => `Unusual login hour (${s.localHour}:00)`,
  },
];

/** Single definition of the risk levels (login risk and session risk). */
export function levelFor(score: number): SecurityLevel {
  if (score >= 0.6) return 'HIGH';
  if (score >= 0.3) return 'MEDIUM';
  return 'LOW';
}

/** Rule-based baseline risk (combined with the AI score in Step 8). */
export function assessRisk(features: SecurityFeatures, signals: ContextSignals): SecurityContext {
  const matched = RULES.filter((rule) => rule.applies(features, signals));
  const total = matched.reduce((sum, rule) => sum + rule.weight, 0);
  const riskScore = Math.min(1, Math.round(total * 100) / 100);
  return {
    level: levelFor(riskScore),
    riskScore,
    reasons: matched.map((rule) => rule.reason(features, signals)),
  };
}

/** Readable names of the model's features, for the explanation shown to the user. */
const AI_FEATURE_LABELS: Readonly<Record<string, string>> = {
  isNewDevice: 'new device',
  isNewCountry: 'new country',
  distanceFromLastKm: 'distance from the previous login',
  travelSpeedKmh: 'travel speed',
  hourDeviation: 'login hour',
  failedAttempts1h: 'recent failed attempts',
  ipBlocklisted: 'network reputation',
  timezoneMismatch: 'device time zone',
};

/**
 * Hybrid risk (ADR 0006): the rules decide, and the AI can only RAISE the risk, and only
 * when it is confident (isAnomaly). It never lowers a rule decision: a blocklisted network
 * stays HIGH even if the model has seen similar logins. Without an AI score, rules only.
 */
export function combineRisk(rules: SecurityContext, ai: AiLoginScore | null): SecurityContext {
  if (!ai?.isAnomaly || ai.anomalyScore <= rules.riskScore) {
    return rules;
  }
  const riskScore = Math.min(1, Math.round(ai.anomalyScore * 100) / 100);
  const unusual = ai.unusualFeatures.map((name) => AI_FEATURE_LABELS[name] ?? name);
  const reason =
    unusual.length > 0
      ? `Unusual combination for normal logins (AI): ${unusual.join(', ')}`
      : 'Unusual combination for normal logins (AI)';
  return { level: levelFor(riskScore), riskScore, reasons: [...rules.reasons, reason] };
}

/** What the session remembers about its login (see SessionSecuritySnapshot). */
export interface SessionBaseline {
  riskScore: number;
  reasons: string[];
  country: string | null;
  deviceIdHash: string | null;
}

/** Applied when a session has no recorded login context (created before 7c). */
const UNKNOWN_BASELINE_RISK = 0.3;

/** One drift rule: a change since login that suggests a stolen session. */
interface DriftRule {
  applies: (baseline: SessionBaseline, signals: ContextSignals) => boolean;
  weight: number;
  reason: (baseline: SessionBaseline, signals: ContextSignals) => string;
}

const DRIFT_RULES: readonly DriftRule[] = [
  {
    // Same cookie, other device: the classic sign of session hijacking.
    applies: (b, s) =>
      b.deviceIdHash !== null && s.deviceIdHash !== null && b.deviceIdHash !== s.deviceIdHash,
    weight: 0.6,
    reason: () => 'Session used from a different device than at login',
  },
  {
    applies: (b, s) => b.deviceIdHash !== null && s.deviceIdHash === null,
    weight: 0.3,
    reason: () => 'Device identifier missing since login',
  },
  {
    // An unknown position (no geolocation) is not treated as a change.
    applies: (b, s) => b.country !== null && s.geo !== null && b.country !== s.geo.country,
    weight: 0.4,
    reason: (b, s) =>
      `Network location changed country since login (${b.country} -> ${s.geo?.country})`,
  },
];

/**
 * Continuous evaluation (Zero Trust): risk of the CURRENT request within a session
 * = risk measured at login + drift since login (capped at 1).
 */
export function assessSessionRisk(
  baseline: SessionBaseline | null,
  signals: ContextSignals,
): SecurityContext {
  if (!baseline) {
    // Secure default: no recorded context is not the same as a safe context.
    return {
      level: levelFor(UNKNOWN_BASELINE_RISK),
      riskScore: UNKNOWN_BASELINE_RISK,
      reasons: ['No login context recorded for this session (sign in again to refresh it)'],
    };
  }
  const matched = DRIFT_RULES.filter((rule) => rule.applies(baseline, signals));
  const total = baseline.riskScore + matched.reduce((sum, rule) => sum + rule.weight, 0);
  const riskScore = Math.min(1, Math.round(total * 100) / 100);
  return {
    level: levelFor(riskScore),
    riskScore,
    reasons: [
      ...baseline.reasons.map((reason) => `At login: ${reason}`),
      ...matched.map((rule) => rule.reason(baseline, signals)),
    ],
  };
}
