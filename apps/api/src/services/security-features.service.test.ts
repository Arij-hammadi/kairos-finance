import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SecurityFeatures } from '@kairos/shared';
import { PARIS, TUNIS, signals } from '../test/fixtures.js';
import {
  assessRisk,
  assessSessionRisk,
  combineRisk,
  computeSecurityFeatures,
  levelFor,
  type PastLogin,
} from './security-features.service.js';

const HOUR_MS = 60 * 60 * 1000;

/** Three calm logins from Tunis around 10:00 on a known device. */
function usualHistory(lastAt: Date): PastLogin[] {
  return [0, 1, 2].map((daysAgo) => ({
    at: new Date(lastAt.getTime() - daysAgo * 24 * HOUR_MS),
    geo: TUNIS,
    localHour: 10,
  }));
}

/** Features of a familiar login, changed by `overrides`. */
function features(overrides: Partial<SecurityFeatures> = {}): SecurityFeatures {
  return {
    historySize: 10,
    isNewDevice: false,
    deviceSeenCount: 8,
    isNewCountry: false,
    distanceFromLastKm: 0,
    travelSpeedKmh: 0,
    impossibleTravel: false,
    hourDeviation: 0,
    failedAttempts1h: 0,
    ipBlocklisted: false,
    timezoneMismatch: false,
    ...overrides,
  };
}

describe('levelFor', () => {
  it('uses LOW < 0.3 <= MEDIUM < 0.6 <= HIGH', () => {
    assert.deepEqual([0, 0.29, 0.3, 0.59, 0.6, 1].map(levelFor), [
      'LOW',
      'LOW',
      'MEDIUM',
      'MEDIUM',
      'HIGH',
      'HIGH',
    ]);
  });
});

describe('computeSecurityFeatures', () => {
  it('sees nothing unusual in a familiar login', () => {
    const now = signals();
    const result = computeSecurityFeatures(now, {
      successfulLogins: usualHistory(new Date(now.at.getTime() - 24 * HOUR_MS)),
      deviceSeenCount: 8,
      failedAttempts1h: 0,
    });
    assert.equal(result.isNewDevice, false);
    assert.equal(result.isNewCountry, false);
    assert.equal(result.impossibleTravel, false);
    assert.equal(result.hourDeviation, 0);
  });

  it('detects impossible travel: Tunis then Paris 30 minutes later', () => {
    const now = signals({ geo: PARIS });
    const result = computeSecurityFeatures(now, {
      successfulLogins: usualHistory(new Date(now.at.getTime() - HOUR_MS / 2)),
      deviceSeenCount: 0,
      failedAttempts1h: 0,
    });
    assert.equal(result.isNewCountry, true);
    assert.equal(result.isNewDevice, true);
    assert.equal(result.impossibleTravel, true);
    assert.ok((result.distanceFromLastKm ?? 0) > 1400);
  });

  it('does not call the first country "new" when there is no history', () => {
    const result = computeSecurityFeatures(signals({ geo: PARIS }), {
      successfulLogins: [],
      deviceSeenCount: 0,
      failedAttempts1h: 0,
    });
    assert.equal(result.isNewCountry, false);
    assert.equal(result.hourDeviation, null);
  });

  it('measures login hours on a 24-hour clock (23:00 is 2 hours from 01:00)', () => {
    const now = signals({ localHour: 1 });
    const history = usualHistory(new Date(now.at.getTime() - 24 * HOUR_MS)).map((login) => ({
      ...login,
      localHour: 23,
    }));
    const result = computeSecurityFeatures(now, {
      successfulLogins: history,
      deviceSeenCount: 3,
      failedAttempts1h: 0,
    });
    assert.equal(result.hourDeviation, 2);
  });
});

describe('assessRisk (rules)', () => {
  it('keeps a familiar login LOW with no reason', () => {
    assert.deepEqual(assessRisk(features(), signals()), {
      level: 'LOW',
      riskScore: 0,
      reasons: [],
    });
  });

  it('keeps one weak signal LOW (non-intrusive): a new device alone is 0.25', () => {
    const risk = assessRisk(features({ isNewDevice: true }), signals());
    assert.equal(risk.level, 'LOW');
    assert.equal(risk.riskScore, 0.25);
  });

  it('combines two signals to MEDIUM: new device + new country', () => {
    const risk = assessRisk(features({ isNewDevice: true, isNewCountry: true }), signals());
    assert.equal(risk.level, 'MEDIUM');
    assert.equal(risk.riskScore, 0.55);
    assert.equal(risk.reasons.length, 2);
  });

  it('makes one strong signal HIGH: an anonymizing network', () => {
    const risk = assessRisk(features({ ipBlocklisted: true }), signals());
    assert.equal(risk.level, 'HIGH');
    assert.match(risk.reasons[0] ?? '', /anonymizing network/);
  });

  it('never goes above 1', () => {
    const risk = assessRisk(
      features({
        ipBlocklisted: true,
        impossibleTravel: true,
        isNewCountry: true,
        isNewDevice: true,
        failedAttempts1h: 5,
      }),
      signals(),
    );
    assert.equal(risk.riskScore, 1);
  });
});

describe('combineRisk (hybrid: the AI can only raise the risk)', () => {
  const rules = { level: 'LOW' as const, riskScore: 0.25, reasons: ['New or unrecognized device'] };
  const ai = (anomalyScore: number, isAnomaly: boolean) => ({
    model: 'login-iforest',
    modelVersion: 'test',
    anomalyScore,
    isAnomaly,
    unusualFeatures: ['travelSpeedKmh'],
  });

  it('keeps the rules when the AI is down', () => {
    assert.equal(combineRisk(rules, null), rules);
  });

  it('ignores a high score the model is not confident about', () => {
    assert.equal(combineRisk(rules, ai(0.9, false)), rules);
  });

  it('never lowers the rules', () => {
    const high = { level: 'HIGH' as const, riskScore: 0.6, reasons: ['blocklist'] };
    assert.equal(combineRisk(high, ai(0.4, true)), high);
  });

  it('raises the risk and explains why when the AI finds an anomaly', () => {
    const risk = combineRisk(rules, ai(0.72, true));
    assert.equal(risk.level, 'HIGH');
    assert.equal(risk.riskScore, 0.72);
    assert.match(risk.reasons.at(-1) ?? '', /\(AI\): travel speed/);
  });
});

describe('assessSessionRisk (drift since login)', () => {
  const baseline = { riskScore: 0.1, reasons: [], country: 'TN', deviceIdHash: 'device-a' };

  it('stays at the login risk when nothing changed', () => {
    assert.equal(assessSessionRisk(baseline, signals()).riskScore, 0.1);
  });

  it('adds 0.4 when the country changes during the session', () => {
    const risk = assessSessionRisk(baseline, signals({ geo: PARIS }));
    assert.equal(risk.riskScore, 0.5);
    assert.equal(risk.level, 'MEDIUM');
  });

  it('adds 0.3 when the device identifier disappears', () => {
    assert.equal(assessSessionRisk(baseline, signals({ deviceIdHash: null })).riskScore, 0.4);
  });

  it('treats a session without recorded context as MEDIUM (secure default)', () => {
    assert.equal(assessSessionRisk(null, signals()).level, 'MEDIUM');
  });
});
