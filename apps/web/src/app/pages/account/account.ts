import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@kairos/shared';
import { apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { KairosApi } from '../../core/kairos-api';
import { StepUpService } from '../../core/step-up.service';

/**
 * Your account (Step 11g): who is signed in, whether two-step verification is on, and a
 * change of password. Changing the password is sensitive: in an unusual session a code is
 * asked first (StepUpService, ADR 0026), and every other session is signed out.
 */
@Component({
  selector: 'kai-account',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './account.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Account {
  private readonly api = inject(KairosApi);
  private readonly stepUp = inject(StepUpService);

  protected readonly user = inject(AuthService).user;
  protected readonly minLength = PASSWORD_MIN_LENGTH;
  protected readonly maxLength = PASSWORD_MAX_LENGTH;

  protected readonly mfaEnabled = signal<boolean | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  /** Field errors appear once the user tries to save, not while they are typing. */
  protected readonly submitted = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    current: ['', [Validators.required]],
    next: [
      '',
      [
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH),
      ],
    ],
    confirm: ['', [Validators.required]],
  });

  constructor() {
    this.api
      .getMfaStatus()
      .then((status) => this.mfaEnabled.set(status.enabled))
      .catch(() => this.mfaEnabled.set(null));
  }

  /** The confirmation is checked here only: the API never receives it. */
  protected mismatch(): boolean {
    const { next, confirm } = this.form.getRawValue();
    return confirm.length > 0 && next !== confirm;
  }

  protected async change(): Promise<void> {
    this.submitted.set(true);
    this.notice.set(null);
    this.error.set(null);
    const { current, next } = this.form.getRawValue();
    if (this.form.invalid || this.mismatch()) return;
    if (current === next) {
      this.error.set('The new password must be different from the current one.');
      return;
    }

    this.busy.set(true);
    try {
      const result = await this.stepUp.run(() =>
        this.api.changePassword({ currentPassword: current, newPassword: next }),
      );
      // The passwords do not stay in the form longer than needed.
      this.form.reset();
      this.submitted.set(false);
      const others = result.signedOutSessions;
      this.notice.set(
        others === 0
          ? 'Your password was changed.'
          : `Your password was changed. ${others} other ${others === 1 ? 'session was' : 'sessions were'} signed out.`,
      );
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
