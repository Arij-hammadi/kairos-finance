import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { type BankAccount, type KairosContext } from '@kairos/shared';
import { apiErrorCode, apiErrorMessage } from '../../core/api-error';
import { KairosApi } from '../../core/kairos-api';
import { StepUpService } from '../../core/step-up.service';
import { TndPipe } from '../../core/tnd.pipe';
import { IncomeCard } from './income-card';

type BankState = 'loading' | 'not_linked' | 'linked' | 'unavailable';

const TYPE_LABELS: Record<BankAccount['type'], string> = {
  CURRENT: 'Current account',
  SAVINGS: 'Savings account',
};

/**
 * Accounts (Step 11d): the user's consent to the (simulated) bank, in one place.
 * Connecting and disconnecting are sensitive actions: in an unusual session the API
 * asks for a code first, through the shared step-up dialog (ADR 0026, ADR 0030).
 */
@Component({
  selector: 'kai-accounts',
  imports: [TndPipe, IncomeCard],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Accounts {
  private readonly api = inject(KairosApi);
  private readonly stepUp = inject(StepUpService);

  protected readonly typeLabels = TYPE_LABELS;
  protected readonly state = signal<BankState>('loading');
  protected readonly accounts = signal<BankAccount[]>([]);
  protected readonly level = signal<KairosContext['security']['level'] | null>(null);
  protected readonly busy = signal(false);
  protected readonly confirmingUnlink = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  /** Same privacy screen as Today (ADR 0029): balances only in a trusted session. */
  protected readonly masked = computed(() => this.level() !== 'LOW');
  protected readonly hasSavings = computed(() =>
    this.accounts().some((account) => account.type === 'SAVINGS'),
  );
  protected readonly totalMinor = computed(() =>
    this.accounts().reduce((sum, account) => sum + account.balanceMinor, 0),
  );

  constructor() {
    void this.load();
  }

  /** Only the last 4 characters of the (fictitious) IBAN are shown. */
  protected shortIban(iban: string): string {
    return `•••• ${iban.replace(/\s+/g, '').slice(-4)}`;
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const context = await this.api.getContext();
      this.level.set(context.security.level);
      if (context.financialStatus === 'bank_not_linked') {
        this.accounts.set([]);
        this.state.set('not_linked');
        return;
      }
      if (context.financialStatus === 'bank_unavailable') {
        this.state.set('unavailable');
        return;
      }
      this.accounts.set((await this.api.getAccounts()).accounts);
      this.state.set('linked');
    } catch (err) {
      if (apiErrorCode(err) === 'bank_not_linked') {
        this.state.set('not_linked');
      } else {
        this.error.set(apiErrorMessage(err));
      }
    }
  }

  protected async connect(): Promise<void> {
    await this.task(async () => {
      const result = await this.stepUp.run(() => this.api.linkBank());
      this.accounts.set(result.accounts);
      this.state.set('linked');
      this.notice.set('Your bank is connected. Today now shows what you can spend.');
    });
  }

  protected async disconnect(): Promise<void> {
    await this.task(async () => {
      await this.stepUp.run(() => this.api.unlinkBank());
      this.accounts.set([]);
      this.confirmingUnlink.set(false);
      this.state.set('not_linked');
      this.notice.set('Kairos has forgotten your bank. Your goals are kept.');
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
