import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  type DeviceView,
  type LoginEventView,
  type LoginOutcome,
  type MfaSetupResponse,
  type SecurityLevel,
} from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { KairosApi } from '../../core/kairos-api';

const OUTCOME_LABELS: Record<LoginOutcome, string> = {
  succeeded: 'Signed in',
  mfa_challenged: 'Asked for a code',
  mfa_failed: 'Wrong code',
  failed_password: 'Wrong password',
  blocked: 'Blocked',
};

const LEVEL_LABELS: Record<SecurityLevel, string> = {
  LOW: 'usual',
  MEDIUM: 'unusual',
  HIGH: 'suspicious',
};

type MfaStep = 'idle' | 'enrolling' | 'disabling';

/**
 * Security page (Step 11c): turn the second factor on or off, and see what Kairos noticed
 * about each sign-in (transparency, R1) and which devices it trusts (control).
 */
@Component({
  selector: 'kai-security',
  imports: [ReactiveFormsModule, DatePipe, NgTemplateOutlet],
  templateUrl: './security.html',
  styleUrl: './security.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Security {
  private readonly api = inject(KairosApi);

  protected readonly outcomeLabels = OUTCOME_LABELS;
  protected readonly levelLabels = LEVEL_LABELS;

  protected readonly mfaEnabled = signal<boolean | null>(null);
  protected readonly mfaStep = signal<MfaStep>('idle');
  /** Holds the secret only while enrolling: cleared as soon as the step ends. */
  protected readonly setup = signal<MfaSetupResponse | null>(null);
  protected readonly mfaBusy = signal(false);
  protected readonly mfaError = signal<string | null>(null);
  protected readonly mfaNotice = signal<string | null>(null);

  protected readonly logins = signal<LoginEventView[] | null>(null);
  protected readonly devices = signal<DeviceView[] | null>(null);
  protected readonly listError = signal<string | null>(null);

  protected readonly codeForm = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.listError.set(null);
    try {
      const [status, logins, devices] = await Promise.all([
        this.api.getMfaStatus(),
        this.api.getLogins(),
        this.api.getDevices(),
      ]);
      this.mfaEnabled.set(status.enabled);
      this.logins.set(logins.logins);
      this.devices.set(devices.devices);
    } catch (err) {
      this.listError.set(apiErrorMessage(err));
    }
  }

  protected async startEnrolment(): Promise<void> {
    await this.mfaTask(async () => {
      this.setup.set(await this.api.startMfaSetup());
      this.openStep('enrolling');
    });
  }

  protected startDisabling(): void {
    this.mfaNotice.set(null);
    this.openStep('disabling');
  }

  protected async submitCode(): Promise<void> {
    if (this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }
    const { code } = this.codeForm.getRawValue();
    await this.mfaTask(async () => {
      if (this.mfaStep() === 'enrolling') {
        await this.api.enableMfa(code);
        this.mfaEnabled.set(true);
        this.mfaNotice.set(
          'Two-step verification is on. Kairos will ask for a code only when something looks unusual.',
        );
      } else {
        await this.api.disableMfa(code);
        this.mfaEnabled.set(false);
        this.mfaNotice.set('Two-step verification is off.');
      }
      this.closeStep();
    });
  }

  protected closeStep(): void {
    this.mfaStep.set('idle');
    this.setup.set(null);
    this.codeForm.reset();
  }

  protected async forget(device: DeviceView): Promise<void> {
    this.listError.set(null);
    try {
      await this.api.forgetDevice(device.id);
      this.devices.update((list) => list?.filter((d) => d.id !== device.id) ?? null);
    } catch (err) {
      this.listError.set(apiErrorMessage(err));
    }
  }

  /** "Risk 0.85 (rules 0.85, AI 0.68)": the hybrid score and its two sources (ADR 0006). */
  protected scores(login: LoginEventView): string {
    const parts = [
      login.ruleScore === null ? null : `rules ${login.ruleScore.toFixed(2)}`,
      login.aiScore === null ? null : `AI ${login.aiScore.toFixed(2)}`,
    ].filter((part) => part !== null);
    const detail = parts.length > 0 ? ` (${parts.join(', ')})` : '';
    return `Risk ${login.risk.riskScore.toFixed(2)}${detail}`;
  }

  private openStep(step: MfaStep): void {
    this.codeForm.reset();
    this.mfaError.set(null);
    this.mfaStep.set(step);
  }

  private async mfaTask(task: () => Promise<void>): Promise<void> {
    this.mfaBusy.set(true);
    this.mfaError.set(null);
    try {
      await task();
    } catch (err) {
      this.mfaError.set(apiErrorMessage(err));
    } finally {
      this.mfaBusy.set(false);
    }
  }
}
