import mongoose, { type Types } from 'mongoose';
import type { GeoLocation, LoginOutcome, SecurityContext, SecurityFeatures } from '@kairos/shared';
import { type AiClient, type AiLoginScore, httpAiClient } from '../lib/ai-client.js';
import type { ContextSignals } from '../lib/context-signals.js';
import { Device } from '../models/device.model.js';
import { LoginEvent } from '../models/login-event.model.js';
import {
  assessRisk,
  combineRisk,
  computeSecurityFeatures,
  type PastLogin,
} from './security-features.service.js';
import type { SessionSecuritySnapshot } from './session.service.js';

/** Number of past successful logins used as the user's behavioural baseline. */
const HISTORY_LIMIT = 50;
const HOUR_MS = 60 * 60 * 1000;

export interface RiskEvaluation {
  features: SecurityFeatures;
  /** Rule-based risk alone (kept for auditing and evaluation). */
  ruleRisk: SecurityContext;
  /** AI opinion, or null when the AI is disabled or unavailable. */
  ai: AiLoginScore | null;
  /** Final hybrid risk: what the adaptation engine and the user see. */
  risk: SecurityContext;
}

/** Loads the user's history and evaluates the risk of the current login attempt. */
export async function evaluateLoginRisk(
  userId: Types.ObjectId,
  signals: ContextSignals,
  aiClient: AiClient = httpAiClient,
): Promise<RiskEvaluation> {
  const [pastEvents, device, failedAttempts1h] = await Promise.all([
    LoginEvent.find({ userId, outcome: 'succeeded' }).sort({ at: -1 }).limit(HISTORY_LIMIT).lean(),
    signals.deviceIdHash
      ? Device.findOne({ userId, deviceIdHash: signals.deviceIdHash }).lean()
      : null,
    LoginEvent.countDocuments({
      userId,
      // Server-written operators are explicitly trusted (sanitizeFilter, Step 5).
      outcome: mongoose.trusted({ $in: ['failed_password', 'mfa_failed'] }),
      at: mongoose.trusted({ $gt: new Date(signals.at.getTime() - HOUR_MS) }),
    }),
  ]);

  const successfulLogins: PastLogin[] = pastEvents.map((event) => ({
    at: event.at,
    geo: (event.geo as GeoLocation | null) ?? null,
    localHour: event.localHour,
  }));

  const features = computeSecurityFeatures(signals, {
    successfulLogins,
    deviceSeenCount: device?.seenCount ?? 0,
    failedAttempts1h,
  });
  const ruleRisk = assessRisk(features, signals);
  const ai = await aiClient.scoreLogin(features);
  return { features, ruleRisk, ai, risk: combineRisk(ruleRisk, ai) };
}

/** Stores a login attempt with its context and risk evaluation (no raw IP). */
export async function recordLoginEvent(
  userId: Types.ObjectId,
  signals: ContextSignals,
  outcome: LoginOutcome,
  evaluation: RiskEvaluation,
): Promise<void> {
  await LoginEvent.create({
    userId,
    at: signals.at,
    outcome,
    geo: signals.geo,
    deviceIdHash: signals.deviceIdHash,
    browser: signals.browser,
    os: signals.os,
    localHour: signals.localHour,
    timezoneMismatch: signals.timezoneMismatch,
    demoOverride: signals.demoOverride,
    features: evaluation.features,
    riskScore: evaluation.risk.riskScore,
    riskLevel: evaluation.risk.level,
    reasons: evaluation.risk.reasons,
    ruleScore: evaluation.ruleRisk.riskScore,
    aiScore: evaluation.ai?.anomalyScore ?? null,
    aiModelVersion: evaluation.ai?.modelVersion ?? null,
  });
}

/**
 * Marks the device as known for this user. Call ONLY after a fully successful
 * authentication: a password alone must never make an attacker's device trusted.
 */
export async function registerDevice(
  userId: Types.ObjectId,
  signals: ContextSignals,
): Promise<void> {
  if (!signals.deviceIdHash) return;
  await Device.updateOne(
    { userId, deviceIdHash: signals.deviceIdHash },
    {
      $set: { browser: signals.browser, os: signals.os, lastSeenAt: signals.at },
      $setOnInsert: { firstSeenAt: signals.at },
      $inc: { seenCount: 1 },
    },
    { upsert: true },
  );
}

/** Baseline stored in the session at login, used later to detect drift. */
export function toSessionSnapshot(
  signals: ContextSignals,
  evaluation: RiskEvaluation,
): SessionSecuritySnapshot {
  return {
    riskScore: evaluation.risk.riskScore,
    riskLevel: evaluation.risk.level,
    reasons: evaluation.risk.reasons,
    country: signals.geo?.country ?? null,
    deviceIdHash: signals.deviceIdHash,
  };
}
