import type { SecurityContext } from './context.js';

/** Interpreted security features of a login attempt (requirement R3). */
export interface SecurityFeatures {
  /** Number of past successful logins considered (most recent first). */
  historySize: number;
  isNewDevice: boolean;
  deviceSeenCount: number;
  isNewCountry: boolean;
  distanceFromLastKm: number | null;
  travelSpeedKmh: number | null;
  impossibleTravel: boolean;
  /** Hours (0-12, circular) to the closest usual login hour; null with too little history. */
  hourDeviation: number | null;
  failedAttempts1h: number;
  ipBlocklisted: boolean;
  timezoneMismatch: boolean;
}

export type LoginOutcome =
  'failed_password' | 'mfa_challenged' | 'mfa_failed' | 'blocked' | 'succeeded';

/** A past login as shown in the Security Center (no IP, no device identifier). */
export interface LoginEventView {
  id: string;
  at: string;
  outcome: LoginOutcome;
  country: string | null;
  city: string | null;
  browser: string;
  os: string;
  knownDevice: boolean;
  demoOverride: boolean;
  /** Final (hybrid) risk. */
  risk: SecurityContext;
  /** Rule-based score alone (null for events recorded before Step 8e). */
  ruleScore: number | null;
  /** AI anomaly score (null when the AI was disabled or unavailable). */
  aiScore: number | null;
}

/** A trusted device as shown in the Security Center (no identifier or hash). */
export interface DeviceView {
  id: string;
  browser: string;
  os: string;
  firstSeenAt: string;
  lastSeenAt: string;
  seenCount: number;
}

export interface LoginHistoryResponse {
  logins: LoginEventView[];
}

export interface DevicesResponse {
  devices: DeviceView[];
}
