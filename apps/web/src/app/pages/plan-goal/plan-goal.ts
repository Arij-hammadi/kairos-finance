import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  type GoalDraft,
  type GoalFeasibility,
  type GoalPreviewResponse,
  type SpendingCut,
} from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { CATEGORY_LABELS } from '../../core/category-labels';
import { KairosApi } from '../../core/kairos-api';
import { TndPipe } from '../../core/tnd.pipe';

type Step = 'describe' | 'review' | 'done';

const FEASIBILITY_LABELS: Record<GoalFeasibility, string> = {
  comfortable: 'Comfortable',
  tight: 'Tight',
  unrealistic: 'Too ambitious for now',
  unknown: 'Not checked yet',
};

/** Dinars typed by the user → integer millimes, as the API expects. */
function toMinor(dinars: number): number {
  return Math.round(dinars * 1000);
}

/** YYYY-MM-DD of tomorrow in the user's calendar: a goal is always due in the future. */
function tomorrow(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return new Intl.DateTimeFormat('en-CA').format(date);
}

/**
 * Goal planner (Step 11e): the user describes a goal, Kairos proposes a plan and spending
 * changes drawn from their own habits, and the goal is created only when they accept it.
 */
@Component({
  selector: 'kai-plan-goal',
  imports: [ReactiveFormsModule, DatePipe, RouterLink, TndPipe],
  templateUrl: './plan-goal.html',
  styleUrl: './plan-goal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanGoal {
  private readonly api = inject(KairosApi);

  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly feasibilityLabels = FEASIBILITY_LABELS;
  protected readonly minDate = tomorrow();

  protected readonly step = signal<Step>('describe');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly draft = signal<GoalDraft | null>(null);
  protected readonly preview = signal<GoalPreviewResponse | null>(null);
  /** Categories whose proposed limit the user keeps (all of them at first). */
  protected readonly kept = signal<ReadonlySet<string>>(new Set());

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    target: [0, [Validators.required, Validators.min(1)]],
    targetDate: ['', [Validators.required]],
    saved: [0, [Validators.min(0)]],
  });

  protected readonly keptCuts = computed<SpendingCut[]>(() =>
    (this.preview()?.recommendations ?? []).filter((cut) => this.kept().has(cut.category)),
  );
  protected readonly keptFreedMinor = computed(() =>
    this.keptCuts().reduce((sum, cut) => sum + cut.cutMinor, 0),
  );
  /** What the kept changes achieve, in the API's own terms (no rule duplicated here). */
  protected readonly outcome = computed<'comfortable' | 'helps' | 'none'>(() => {
    const preview = this.preview();
    if (!preview || this.keptCuts().length === 0) return 'none';
    return this.keptFreedMinor() >= preview.gapMinor ? 'comfortable' : 'helps';
  });

  protected async review(): Promise<void> {
    const { name, target, targetDate, saved } = this.form.getRawValue();
    if (this.form.invalid || toMinor(saved) >= toMinor(target)) {
      this.form.markAllAsTouched();
      if (toMinor(saved) >= toMinor(target)) {
        this.error.set('What you have already saved must be less than the goal.');
      }
      return;
    }
    await this.loadPreview({
      name: name.trim(),
      targetMinor: toMinor(target),
      targetDate,
      savedMinor: toMinor(saved),
    });
  }

  /** "Use this date": the same goal, at the date Kairos found realistic. */
  protected async useSuggestedDate(date: string): Promise<void> {
    const draft = this.draft();
    if (!draft) return;
    this.form.controls.targetDate.setValue(date);
    await this.loadPreview({ ...draft, targetDate: date });
  }

  protected toggle(category: string, keep: boolean): void {
    this.kept.update((set) => {
      const next = new Set(set);
      if (keep) next.add(category);
      else next.delete(category);
      return next;
    });
  }

  protected async accept(): Promise<void> {
    const draft = this.draft();
    if (!draft) return;
    await this.run(async () => {
      await this.api.createGoal({
        ...draft,
        commitments: this.keptCuts().map((cut) => ({
          category: cut.category,
          monthlyLimitMinor: cut.suggestedMonthlyMinor,
        })),
      });
      this.step.set('done');
    });
  }

  protected edit(): void {
    this.error.set(null);
    this.step.set('describe');
  }

  protected restart(): void {
    this.form.reset();
    this.draft.set(null);
    this.preview.set(null);
    this.edit();
  }

  private async loadPreview(draft: GoalDraft): Promise<void> {
    await this.run(async () => {
      const preview = await this.api.previewGoal(draft);
      this.draft.set(draft);
      this.preview.set(preview);
      this.kept.set(new Set(preview.recommendations.map((cut) => cut.category)));
      this.step.set('review');
    });
  }

  private async run(task: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await task();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
