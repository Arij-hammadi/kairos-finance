import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { getClientTimezone } from '../../core/device-id';

/** What the dial is telling the user right now. */
export type DialState = 'idle' | 'checking' | 'confirm';

/**
 * Display copy of the coach's quiet hours (receptivity.service.ts in the API):
 * Kairos sends no suggestions between these hours. The API stays the reference.
 */
const QUIET_START_HOUR = 22;
const QUIET_END_HOUR = 7;

const CENTER = 100;
const RING_RADIUS = 78;

/** Point on a circle where 0 h is at the top and the day turns clockwise. */
function pointAt(hour: number, radius: number): { x: number; y: number } {
  const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
  return { x: CENTER + radius * Math.cos(angle), y: CENTER + radius * Math.sin(angle) };
}

/** SVG arc path along the ring between two hours (clockwise, may wrap past midnight). */
function arcPath(fromHour: number, toHour: number, radius: number): string {
  const span = (toHour - fromHour + 24) % 24;
  const start = pointAt(fromHour, radius);
  const end = pointAt(toHour, radius);
  const largeArc = span > 12 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

/** Hours and minutes of "now" in a given IANA time zone. */
function localTime(timeZone: string | null): { hour: number; minute: number; label: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(timeZone ? { timeZone } : {}),
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return {
    hour,
    minute,
    label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

/**
 * A 24-hour dial of the user's day: the current local time, the quiet hours, and what
 * Kairos is doing with the context (checking it, or asking for a confirmation).
 * It makes the context-awareness visible instead of hidden (R1, R2).
 */
@Component({
  selector: 'kai-context-dial',
  templateUrl: './context-dial.html',
  styleUrl: './context-dial.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-state]': 'state()', '[class.compact]': 'compact()' },
})
export class ContextDial {
  readonly state = input<DialState>('idle');
  /** Small dial beside its caption (dialogs, narrow screens). */
  readonly compact = input(false);

  protected readonly timeZone = getClientTimezone();
  private readonly now = signal(localTime(this.timeZone));

  protected readonly ticks = Array.from({ length: 24 }, (_, hour) => {
    const major = hour % 6 === 0;
    const outer = pointAt(hour, RING_RADIUS + 12);
    const inner = pointAt(hour, RING_RADIUS + (major ? 2 : 7));
    return { hour, major, x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y };
  });

  protected readonly quietArc = arcPath(QUIET_START_HOUR, QUIET_END_HOUR, RING_RADIUS);
  protected readonly quietStart = `${QUIET_START_HOUR}:00`;
  protected readonly quietEnd = `0${QUIET_END_HOUR}:00`;
  protected readonly radius = RING_RADIUS;

  protected readonly time = computed(() => this.now().label);
  /** Rotation of the hand in degrees (0 = midnight at the top). */
  protected readonly handAngle = computed(() => {
    const { hour, minute } = this.now();
    return ((hour + minute / 60) / 24) * 360;
  });
  protected readonly isQuiet = computed(() => {
    const { hour } = this.now();
    return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(localTime(this.timeZone)), 20_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
