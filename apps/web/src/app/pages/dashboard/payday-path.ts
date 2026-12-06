import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { type UpcomingBill } from '@kairos/shared';
import { getClientTimezone } from '../../core/device-id';
import { TndPipe } from '../../core/tnd.pipe';

/** Beyond this, the days would be too close to point at. */
const MAX_DAYS = 45;
/** Drawing area in SVG units; the SVG is stretched to the card, the dots are HTML. */
const WIDTH = 1000;
const HEIGHT = 100;
/** Room kept above and below the line, in % of the height. */
const PAD_TOP = 10;
const PAD_BOTTOM = 6;
const DAY_MS = 86_400_000;

interface PathDay {
  index: number;
  /** Money left at the end of that day, if the daily amount is spent exactly. */
  leftMinor: number;
  label: string;
  bills: UpcomingBill[];
}

/** YYYY-MM-DD of a date in the user's time zone (the API uses the same calendar days). */
function isoDay(date: Date, timeZone: string | null): string {
  return new Intl.DateTimeFormat('en-CA', timeZone ? { timeZone } : {}).format(date);
}

/**
 * The path to payday (Step 11, redesign of the Today card): the money left each day if the
 * user spends exactly the daily amount, stepping down at each bill and landing on the goal
 * savings at payday. Pointing at a day (mouse, finger or arrow keys) shows what will be left.
 * It only draws figures the API already computed; it never decides anything.
 */
@Component({
  selector: 'kai-payday-path',
  imports: [TndPipe],
  templateUrl: './payday-path.html',
  styleUrl: './payday-path.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaydayPath {
  readonly daysToPayday = input.required<number>();
  /** Spendable balance today (goal savings held in the account already removed). */
  readonly startMinor = input.required<number>();
  readonly dailyMinor = input.required<number>();
  /** This pay cycle's goal savings: the floor the path should land on. */
  readonly reserveMinor = input.required<number>();
  readonly bills = input<UpcomingBill[]>([]);
  readonly masked = input(false);

  private readonly timeZone = getClientTimezone();
  /** The day pointed at, or null. */
  protected readonly active = signal<number | null>(null);

  protected readonly days = computed<PathDay[]>(() => {
    const count = Math.min(Math.max(this.daysToPayday(), 1), MAX_DAYS);
    const now = Date.now();
    const label = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(this.timeZone ? { timeZone: this.timeZone } : {}),
    });
    let left = this.startMinor();
    return Array.from({ length: count + 1 }, (_, index) => {
      const date = new Date(now + index * DAY_MS);
      const iso = isoDay(date, this.timeZone);
      // Bills due on payday or later are paid from the next pay, not from this path.
      const bills = index < count ? this.bills().filter((bill) => bill.expectedDate === iso) : [];
      if (index > 0) left -= this.dailyMinor();
      left -= bills.reduce((sum, bill) => sum + bill.amountMinor, 0);
      return { index, leftMinor: left, label: label.format(date), bills };
    });
  });

  private readonly scale = computed(() => {
    const values = [this.startMinor(), this.reserveMinor(), ...this.days().map((d) => d.leftMinor)];
    const top = Math.max(...values);
    const bottom = Math.min(0, ...values);
    return { top, bottom: bottom === top ? top - 1 : bottom };
  });

  /** Horizontal position of a day, in % of the width. */
  protected x(index: number): number {
    return (index / (this.days().length - 1)) * 100;
  }

  /** Vertical position of an amount, in % of the height. */
  protected y(minor: number): number {
    const { top, bottom } = this.scale();
    return PAD_TOP + (1 - (minor - bottom) / (top - bottom)) * (100 - PAD_TOP - PAD_BOTTOM);
  }

  /** The line: a step down on each bill day, a straight slope otherwise. */
  protected readonly linePath = computed(() => {
    const points: [number, number][] = [];
    for (const day of this.days()) {
      const billsMinor = day.bills.reduce((sum, bill) => sum + bill.amountMinor, 0);
      if (day.index > 0 && billsMinor > 0) {
        points.push([this.x(day.index), this.y(day.leftMinor + billsMinor)]);
      }
      points.push([this.x(day.index), this.y(day.leftMinor)]);
    }
    return points
      .map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${(px * WIDTH) / 100} ${(py * HEIGHT) / 100}`)
      .join(' ');
  });

  /** The same line closed down to the bottom: the soft area under it. */
  protected readonly areaPath = computed(
    () => `${this.linePath()} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`,
  );

  protected readonly billDays = computed(() => this.days().filter((day) => day.bills.length > 0));
  protected readonly payday = computed(() => this.days()[this.days().length - 1]);
  protected readonly activeDay = computed(() => {
    const index = this.active();
    return index === null ? null : (this.days()[index] ?? null);
  });

  protected readonly summary = computed(() => {
    const due = this.billDays().reduce((sum, day) => sum + day.bills.length, 0);
    const bills = due === 0 ? 'no bill' : `${due} ${due === 1 ? 'bill' : 'bills'}`;
    return `Money left each day until payday in ${this.daysToPayday()} days, with ${bills} on the way. Use the arrow keys to read each day.`;
  });

  /** What a screen reader announces for the day pointed at (amounts hidden when masked). */
  protected readonly valueText = computed(() => {
    const day = this.days()[this.active() ?? 0];
    if (!day) return '';
    const when =
      day.index === 0 ? 'Today' : day.index === this.payday().index ? 'Payday' : day.label;
    const left = this.masked() ? 'amount hidden' : `${(day.leftMinor / 1000).toFixed(3)} TND left`;
    const paid = day.bills.length > 0 ? `, ${this.billNames(day)} paid` : '';
    return `${when}: ${left}${paid}`;
  });

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;

  protected billNames(day: PathDay): string {
    return day.bills.map((bill) => bill.counterpartyName).join(', ');
  }

  protected point(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.active.set(Math.round(ratio * (this.days().length - 1)));
  }

  protected key(event: KeyboardEvent): void {
    const last = this.days().length - 1;
    const current = this.active() ?? 0;
    const next: Record<string, number> = {
      ArrowRight: Math.min(last, current + 1),
      ArrowLeft: Math.max(0, current - 1),
      Home: 0,
      End: last,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    this.active.set(target);
  }
}
