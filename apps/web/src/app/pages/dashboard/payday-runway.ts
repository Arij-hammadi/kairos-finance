import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { type UpcomingBill } from '@kairos/shared';
import { getClientTimezone } from '../../core/device-id';

/** Beyond this, one bar per day would be too thin to read. */
const MAX_DAYS = 35;

interface RunwayDay {
  date: string;
  isToday: boolean;
  bills: UpcomingBill[];
}

/** YYYY-MM-DD of a date in the user's time zone (the API uses the same calendar days). */
function isoDay(date: Date, timeZone: string | null): string {
  return new Intl.DateTimeFormat('en-CA', timeZone ? { timeZone } : {}).format(date);
}

/**
 * The days left until payday, one bar each, with the bills placed on the day they are
 * expected. It shows why "safe to spend" is a daily amount: the same share every day,
 * with the bills already taken out.
 */
@Component({
  selector: 'kai-payday-runway',
  template: `
    <ol class="runway" aria-hidden="true" [style.--count]="days().length">
      @for (day of days(); track day.date; let i = $index) {
        <li [class.today]="day.isToday" [class.bill]="day.bills.length > 0" [style.--i]="i">
          <span class="bar"></span>
        </li>
      }
      <li class="payday"><span class="bar"></span></li>
    </ol>
    <p class="sr-only">{{ summary() }}</p>
    <div class="ends" aria-hidden="true">
      <span>Today</span>
      <span>Payday in {{ daysToPayday() }} {{ daysToPayday() === 1 ? 'day' : 'days' }}</span>
    </div>
  `,
  styleUrl: './payday-runway.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaydayRunway {
  readonly daysToPayday = input.required<number>();
  readonly bills = input<UpcomingBill[]>([]);

  private readonly timeZone = getClientTimezone();

  protected readonly days = computed<RunwayDay[]>(() => {
    const count = Math.min(Math.max(this.daysToPayday(), 0), MAX_DAYS);
    const now = Date.now();
    return Array.from({ length: count }, (_, i) => {
      const date = isoDay(new Date(now + i * 86_400_000), this.timeZone);
      return {
        date,
        isToday: i === 0,
        bills: this.bills().filter((bill) => bill.expectedDate === date),
      };
    });
  });

  protected readonly summary = computed(() => {
    const due = this.days().flatMap((day) => day.bills).length;
    const bills =
      due === 0 ? 'no bill expected' : `${due} ${due === 1 ? 'bill' : 'bills'} expected`;
    return `${this.daysToPayday()} days until payday, ${bills} before then.`;
  });
}
