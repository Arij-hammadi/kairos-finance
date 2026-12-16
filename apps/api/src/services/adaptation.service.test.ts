import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  STEP_UP_VALIDITY_MINUTES,
  decideLogin,
  decideSensitiveAction,
  sessionTtlHours,
  shouldRevokeSession,
} from './adaptation.service.js';

describe('decideLogin (the table of ADR 0021)', () => {
  const login = (level: 'LOW' | 'MEDIUM' | 'HIGH', isNewDevice: boolean, mfaEnabled: boolean) =>
    decideLogin({ level, isNewDevice, mfaEnabled, defaultTtlHours: 8 }).action;

  it('lets a familiar context in without any extra step', () => {
    assert.equal(login('LOW', false, true), 'allow');
    assert.equal(login('LOW', false, false), 'allow');
  });

  it('asks for the second factor on a new device when MFA is on', () => {
    assert.equal(login('LOW', true, true), 'challenge');
    assert.equal(login('LOW', true, false), 'allow');
  });

  it('asks for the second factor when the risk is MEDIUM or HIGH', () => {
    assert.equal(login('MEDIUM', false, true), 'challenge');
    assert.equal(login('HIGH', false, true), 'challenge');
  });

  it('blocks a HIGH risk login when no second factor is available', () => {
    assert.equal(login('HIGH', false, false), 'block');
    assert.equal(login('MEDIUM', false, false), 'allow');
  });
});

describe('sessionTtlHours', () => {
  it('gives a less trusted context a shorter session', () => {
    assert.deepEqual(
      (['LOW', 'MEDIUM', 'HIGH'] as const).map((level) => sessionTtlHours(level, 8)),
      [8, 2, 1],
    );
  });

  it('never makes a session longer than the default', () => {
    assert.equal(sessionTtlHours('MEDIUM', 1), 1);
  });
});

describe('decideSensitiveAction (step-up during a session)', () => {
  const now = new Date(2026, 11, 16, 10);
  const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  it('allows sensitive actions in a calm session', () => {
    const decision = decideSensitiveAction({
      level: 'LOW',
      mfaEnabled: false,
      stepUpAt: null,
      now,
    });
    assert.equal(decision.action, 'allow');
  });

  it('asks for a code in an unusual session', () => {
    const decision = decideSensitiveAction({
      level: 'MEDIUM',
      mfaEnabled: true,
      stepUpAt: null,
      now,
    });
    assert.equal(decision.action, 'step_up');
  });

  it(`trusts a code confirmed less than ${STEP_UP_VALIDITY_MINUTES} minutes ago`, () => {
    const recent = decideSensitiveAction({
      level: 'HIGH',
      mfaEnabled: true,
      stepUpAt: minutesAgo(STEP_UP_VALIDITY_MINUTES - 1),
      now,
    });
    const expired = decideSensitiveAction({
      level: 'HIGH',
      mfaEnabled: true,
      stepUpAt: minutesAgo(STEP_UP_VALIDITY_MINUTES + 1),
      now,
    });
    assert.equal(recent.action, 'allow');
    assert.equal(expired.action, 'step_up');
  });

  it('blocks when the session is unusual and there is no second factor', () => {
    const decision = decideSensitiveAction({
      level: 'MEDIUM',
      mfaEnabled: false,
      stepUpAt: null,
      now,
    });
    assert.equal(decision.action, 'block');
  });

  it('ignores a step-up made before MFA was turned off', () => {
    const decision = decideSensitiveAction({
      level: 'MEDIUM',
      mfaEnabled: false,
      stepUpAt: minutesAgo(1),
      now,
    });
    assert.equal(decision.action, 'block');
  });
});

describe('shouldRevokeSession', () => {
  it('revokes a session cookie used from another device', () => {
    assert.equal(shouldRevokeSession('device-a', 'device-b'), true);
  });

  it('keeps the session on the same device, or when an identifier is missing', () => {
    assert.equal(shouldRevokeSession('device-a', 'device-a'), false);
    assert.equal(shouldRevokeSession('device-a', null), false);
    assert.equal(shouldRevokeSession(null, 'device-b'), false);
  });
});
