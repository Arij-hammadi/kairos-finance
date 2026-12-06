import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  type CoachResponse,
  type KairosContext,
  type NudgeKind,
  type PressureLevel,
} from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { KairosApi } from '../../core/kairos-api';
import { StepUpService } from '../../core/step-up.service';
import { TndPipe } from '../../core/tnd.pipe';
import { PaydayPath } from './payday-path';

const KIND_LABELS: Record<NudgeKind, string> = {
  security: 'Security',
  warning: 'Heads-up',
  tip: 'Tip',
  celebration: 'Well done',
};

const PRESSURE_LABELS: Record<PressureLevel, string> = {
  LOW: 'At your usual pace',
  MEDIUM: 'A little faster than usual',
  HIGH: 'Well above your usual pace',
};

const LEVEL_LABELS: Record<KairosContext['security']['level'], string> = {
  LOW: 'Trusted',
  MEDIUM: 'Unusual',
  HIGH: 'Suspicious',
};

/**
 * Dashboard (Step 11b): the context made visible (R2) and the coach's advice (R4).
 * Everything comes from two API calls; the page only presents, it never computes money.
 */
@Component({
  selector: 'kai-dashboard',
  imports: [TndPipe, DatePipe, RouterLink, PaydayPath],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly api = inject(KairosApi);
  private readonly stepUp = inject(StepUpService);

  protected readonly context = signal<KairosContext | null>(null);
  protected readonly coach = signal<CoachResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly linking = signal(false);

  protected readonly kindLabels = KIND_LABELS;
  protected readonly pressureLabels = PRESSURE_LABELS;
  protected readonly levelLabels = LEVEL_LABELS;
  protected readonly today = new Date();

  /** The daily amount as drawn: counts up when it arrives (at once with reduced motion). */
  private readonly shownSafeMinor = signal<number | null>(null);
  private frame = 0;

  /** Same rule as the coach (ADR 0025): amounts are hidden unless the session is LOW risk. */
  protected readonly masked = computed(() => this.context()?.security.level !== 'LOW');

  /** Safe-to-spend split for display: whole dinars large, millimes small. */
  protected readonly safeParts = computed(() => {
    // The real amount decides whether there is a figure; the counting value draws its digits.
    const real = this.context()?.financial?.safeToSpendPerDayMinor;
    if (real === null || real === undefined) return null;
    const minor = this.shownSafeMinor() ?? 0;
    const sign = minor < 0 ? '-' : '';
    const abs = Math.abs(minor);
    return {
      dinars: `${sign}${Math.floor(abs / 1000).toLocaleString('en-US')}`,
      millimes: String(abs % 1000).padStart(3, '0'),
    };
  });

  /** Month pace: spent so far against the usual amount by this day (both as a 0-100 scale). */
  protected readonly pace = computed(() => {
    const fin = this.context()?.financial;
    if (!fin || fin.expectedSpendingToDateMinor === null) return null;
    const scale = Math.max(fin.monthToDateSpendingMinor, fin.expectedSpendingToDateMinor) * 1.15;
    if (scale <= 0) return null;
    return {
      spent: (fin.monthToDateSpendingMinor / scale) * 100,
      usual: (fin.expectedSpendingToDateMinor / scale) * 100,
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      // Independent calls: fetched in parallel.
      const [context, coach] = await Promise.all([this.api.getContext(), this.api.getCoach()]);
      this.context.set(context);
      this.coach.set(coach);
      this.countUp(context.financial?.safeToSpendPerDayMinor ?? null);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** 0 to the amount in under a second, slowing down at the end (ease-out). */
  private countUp(target: number | null): void {
    cancelAnimationFrame(this.frame);
    const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (target === null || reducedMotion) {
      this.shownSafeMinor.set(target);
      return;
    }
    const start = performance.now();
    const duration = 900;
    const step = (now: number): void => {
      const progress = Math.min(1, (now - start) / duration);
      this.shownSafeMinor.set(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  protected async dismiss(key: string): Promise<void> {
    this.actionError.set(null);
    try {
      await this.api.dismissNudge(key);
      // The arbiter decides again: a held-back message may now take the free place.
      this.coach.set(await this.api.getCoach());
    } catch (err) {
      this.actionError.set(apiErrorMessage(err));
    }
  }

  protected async linkBank(): Promise<void> {
    this.linking.set(true);
    this.actionError.set(null);
    try {
      // Sensitive action: in an unusual session the API asks for a code first (ADR 0026).
      await this.stepUp.run(() => this.api.linkBank());
      await this.load();
    } catch (err) {
      this.actionError.set(apiErrorMessage(err));
    } finally {
      this.linking.set(false);
    }
  }
}
