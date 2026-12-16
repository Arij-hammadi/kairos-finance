import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Nudge } from '@kairos/shared';
import { arbitrate } from './coach.service.js';
import { computeReceptivity } from './receptivity.service.js';

function nudge(key: string, kind: Nudge['kind']): Nudge {
  return { key, kind, title: key, message: key, reason: key, dismissible: kind !== 'security' };
}

const TIPS = ['a', 'b', 'c', 'd', 'e'].map((key) => nudge(key, 'tip'));
const ALERT = nudge('session:drift', 'security');

describe('computeReceptivity', () => {
  it('holds messages back between 22:00 and 07:00', () => {
    assert.deepEqual(
      [21, 22, 3, 6, 7].map((hour) => computeReceptivity(hour, 0).quietHours),
      [false, true, true, true, false],
    );
  });

  it('stops suggesting after 3 dismissed tips in a day', () => {
    assert.equal(computeReceptivity(12, 2).receptive, true);
    assert.equal(computeReceptivity(12, 3).receptive, false);
  });
});

describe('arbitrate (non-intrusive coach, R1)', () => {
  const calm = { receptivity: computeReceptivity(12, 0), snoozedKeys: new Set<string>() };

  it('shows at most 3 messages and counts the others as held', () => {
    const result = arbitrate(TIPS, { ...calm, dismissalsLast7Days: 0 });
    assert.equal(result.nudges.length, 3);
    assert.equal(result.heldCount, 2);
  });

  it('shows only 1 message to a user tired of them (5 dismissals in 7 days)', () => {
    assert.equal(arbitrate(TIPS, { ...calm, dismissalsLast7Days: 5 }).nudges.length, 1);
  });

  it('hides a dismissed message during its snooze', () => {
    const result = arbitrate(TIPS, {
      ...calm,
      snoozedKeys: new Set(['a']),
      dismissalsLast7Days: 0,
    });
    assert.ok(!result.nudges.some((item) => item.key === 'a'));
  });

  it('always shows security alerts, even at night', () => {
    const night = { receptivity: computeReceptivity(23, 0), snoozedKeys: new Set<string>() };
    const result = arbitrate([...TIPS, ALERT], { ...night, dismissalsLast7Days: 0 });
    assert.deepEqual(result.nudges, [ALERT]);
    assert.equal(result.heldCount, TIPS.length);
  });
});
