import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  type CommitmentState,
  type CommitmentsResponse,
  type ContributionMode,
  type GoalFeasibility,
  type GoalStatus,
  type GoalsResponse,
  type GoalView,
  type KairosContext,
} from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { CATEGORY_LABELS } from '../../core/category-labels';
import { KairosApi } from '../../core/kairos-api';
import { StepUpService } from '../../core/step-up.service';
import { TndPipe } from '../../core/tnd.pipe';

const STATUS_LABELS: Record<GoalStatus, string> = {
  achieved: 'Reached',
  on_track: 'On track',
  behind: 'Behind',
  overdue: 'Past its date',
};

const FEASIBILITY_LABELS: Record<GoalFeasibility, string> = {
  comfortable: 'Comfortable',
  tight: 'Tight',
  unrealistic: 'Too ambitious for now',
  unknown: 'Not checked yet',
};

const LIMIT_LABELS: Record<CommitmentState, string> = {
  within: 'Within your limit',
  close: 'Close to your limit',
  over: 'Above your limit',
};

const MODE_NOTICES: Record<ContributionMode, string> = {
  bank_transfer: 'The money was moved to your savings account.',
  envelope: 'The money stays in your current account, set aside for this goal.',
};

/** Dinars typed by the user → integer millimes, as the API expects. */
function toMinor(dinars: number): number {
  return Math.round(dinars * 1000);
}

/** Share of a total as a bar width, between 0 and 100. */
function percent(part: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (part / total) * 100)) : 0;
}

/**
 * Your goals (Step 11f): where each goal stands against its plan, money added or taken back,
 * and the spending limits the user accepted, compared with what they really spent (R4).
 */
@Component({
  selector: 'kai-goals',
  imports: [DatePipe, DecimalPipe, RouterLink, TndPipe],
  templateUrl: './goals.html',
  styleUrl: './goals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Goals {
  private readonly api = inject(KairosApi);
  private readonly stepUp = inject(StepUpService);

  protected readonly statusLabels = STATUS_LABELS;
  protected readonly feasibilityLabels = FEASIBILITY_LABELS;
  protected readonly limitLabels = LIMIT_LABELS;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly percent = percent;

  protected readonly loading = signal(true);
  protected readonly data = signal<GoalsResponse | null>(null);
  protected readonly limits = signal<CommitmentsResponse | null>(null);
  protected readonly level = signal<KairosContext['security']['level'] | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  /** The goal whose "Add money" form is open, and the goal waiting for a delete confirmation. */
  protected readonly moving = signal<string | null>(null);
  protected readonly deleting = signal<string | null>(null);

  /** Same privacy screen as Today (ADR 0029): amounts only in a trusted session. */
  protected readonly masked = computed(() => this.level() !== 'LOW');
  protected readonly goals = computed(() => this.data()?.goals ?? []);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const [context, goals, limits] = await Promise.all([
        this.api.getContext(),
        this.api.getGoals(),
        this.api.getCommitments(),
      ]);
      this.level.set(context.security.level);
      this.data.set(goals);
      this.limits.set(limits);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected openMoney(goal: GoalView): void {
    this.notice.set(null);
    this.deleting.set(null);
    this.moving.set(this.moving() === goal.id ? null : goal.id);
  }

  /** direction 1 = add, -1 = take back. The API refuses taking back more than is saved. */
  protected async move(goal: GoalView, value: string, direction: 1 | -1): Promise<void> {
    const amountMinor = toMinor(Number(value));
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      this.error.set('Enter an amount greater than 0.');
      return;
    }
    await this.task(async () => {
      const result = await this.stepUp.run(() =>
        this.api.contribute(goal.id, direction * amountMinor),
      );
      this.moving.set(null);
      await this.load();
      this.notice.set(
        direction === 1
          ? `Added to “${goal.name}”. ${MODE_NOTICES[result.mode]}`
          : `Taken back from “${goal.name}”.`,
      );
    });
  }

  protected async remove(goal: GoalView): Promise<void> {
    await this.task(async () => {
      await this.api.deleteGoal(goal.id);
      this.deleting.set(null);
      await this.load();
      this.notice.set(`“${goal.name}” was deleted. The money already saved stays where it is.`);
    });
  }

  private async task(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await work();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
