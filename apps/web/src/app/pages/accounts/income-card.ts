import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { type IncomeResponse, type IncomeSettings, MAX_MANUAL_INCOME_MINOR } from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { KairosApi } from '../../core/kairos-api';
import { StepUpService } from '../../core/step-up.service';
import { TndPipe } from '../../core/tnd.pipe';

/** "1st", "2nd", "3rd", "25th": the payday as people say it. */
export function dayOfMonth(day: number): string {
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th');
  return `${day}${suffix}`;
}

/**
 * Your income (Step 12b): the monthly income and the payday every plan and the daily amount
 * are built on. Kairos detects them from the bank; the user sees them and can correct them
 * (irregular income, payday not visible in the data). A correction never hides the detected
 * value: "Use what Kairos detects" brings it back.
 */
@Component({
  selector: 'kai-income-card',
  imports: [ReactiveFormsModule, TndPipe],
  templateUrl: './income-card.html',
  styleUrl: './income-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncomeCard {
  readonly masked = input(false);

  private readonly api = inject(KairosApi);
  private readonly stepUp = inject(StepUpService);

  protected readonly dayOfMonth = dayOfMonth;
  protected readonly data = signal<IncomeResponse | null>(null);
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  /** Text fields (not type=number, which Angular reads as numbers): empty = use the detected value. */
  protected readonly form = inject(NonNullableFormBuilder).group({ income: '', payday: '' });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    try {
      this.data.set(await this.api.getIncome());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected edit(): void {
    const manual = this.data()?.manual;
    this.notice.set(null);
    this.error.set(null);
    // In an unusual session, amounts are not written into the form either.
    this.form.setValue({
      income:
        manual?.monthlyIncomeMinor != null && !this.masked()
          ? String(manual.monthlyIncomeMinor / 1000)
          : '',
      payday: manual?.payday != null ? String(manual.payday) : '',
    });
    this.editing.set(true);
  }

  protected async save(): Promise<void> {
    const settings = this.parse();
    if (!settings) return;
    await this.store(settings, 'Saved. Your goals and your daily amount now use these figures.');
  }

  protected async useDetected(): Promise<void> {
    await this.store(
      { monthlyIncomeMinor: null, payday: null },
      'Kairos uses what it detects from your bank again.',
    );
  }

  /** Form → settings, or null with an error message. The API validates again. */
  private parse(): IncomeSettings | null {
    const { income, payday } = this.form.getRawValue();
    const incomeText = income.trim();
    const paydayText = payday.trim();
    // A decimal comma is accepted too (1800,5 = 1800.5), as people write it in Tunisia.
    const monthlyIncomeMinor =
      incomeText === '' ? null : Math.round(Number(incomeText.replace(',', '.')) * 1000);
    const day = paydayText === '' ? null : Number(paydayText);

    if (
      monthlyIncomeMinor !== null &&
      (!Number.isFinite(monthlyIncomeMinor) ||
        monthlyIncomeMinor < 0 ||
        monthlyIncomeMinor > MAX_MANUAL_INCOME_MINOR)
    ) {
      this.error.set('Enter a monthly income between 0 and 100,000 TND, or leave it empty.');
      return null;
    }
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) {
      this.error.set('Enter a day between 1 and 31, or leave it empty.');
      return null;
    }
    return { monthlyIncomeMinor, payday: day };
  }

  private async store(settings: IncomeSettings, message: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.stepUp.run(() => this.api.setIncome(settings));
      this.editing.set(false);
      await this.load();
      this.notice.set(message);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
