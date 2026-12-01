import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@kairos/shared';
import { apiErrorCode, apiErrorMessage } from '../../core/api-error';
import { AuthService } from '../../core/auth.service';
import { ContextDial, type DialState } from '../../shared/context-dial/context-dial';

type Mode = 'signin' | 'register' | 'mfa';

/** Why the user landed here (set by the session-expiry interceptor). */
const REASONS: Record<string, string> = {
  revoked:
    'Your session was used from another device, so Kairos closed it to protect your account.',
  expired: 'Your session has ended. Please sign in again.',
};

@Component({
  selector: 'kai-login',
  imports: [ReactiveFormsModule, ContextDial],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly minLength = PASSWORD_MIN_LENGTH;
  protected readonly mode = signal<Mode>('signin');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The dial mirrors what the sign-in is doing: reading the context, or asking for proof. */
  protected readonly dialState = computed<DialState>(() =>
    this.busy() ? 'checking' : this.mode() === 'mfa' ? 'confirm' : 'idle',
  );
  protected readonly notice = signal<string | null>(
    REASONS[inject(ActivatedRoute).snapshot.queryParamMap.get('reason') ?? ''] ?? null,
  );

  protected readonly credentials = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: [
      '',
      [
        Validators.required,
        Validators.minLength(PASSWORD_MIN_LENGTH),
        Validators.maxLength(PASSWORD_MAX_LENGTH),
      ],
    ],
  });

  protected readonly mfa = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  protected switchMode(mode: Mode): void {
    this.mode.set(mode);
    this.error.set(null);
    this.mfa.reset();
  }

  protected async submitCredentials(): Promise<void> {
    // Sign-in only checks presence: the password policy applies to new passwords.
    const signingIn = this.mode() === 'signin';
    const { email, password } = this.credentials.getRawValue();
    const invalid = signingIn
      ? !email || !password || this.credentials.controls.email.invalid
      : this.credentials.invalid;
    if (invalid) {
      this.credentials.markAllAsTouched();
      return;
    }

    await this.run(async () => {
      if (!signingIn) {
        await this.auth.register({ email, password });
        this.notice.set('Account created. You can now sign in.');
        this.switchMode('signin');
        return;
      }
      const result = await this.auth.login({ email, password });
      if (result.status === 'mfa_required') {
        // The context looked unusual (ADR 0021): prove it is you with the second factor.
        this.switchMode('mfa');
        return;
      }
      this.credentials.reset();
      await this.router.navigateByUrl('/');
    });
  }

  protected async submitCode(): Promise<void> {
    if (this.mfa.invalid) {
      this.mfa.markAllAsTouched();
      return;
    }
    await this.run(async () => {
      await this.auth.verifyMfa(this.mfa.getRawValue().code);
      this.credentials.reset();
      await this.router.navigateByUrl('/');
    });
  }

  /** Runs one request at a time and turns API errors into a readable message. */
  private async run(task: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await task();
    } catch (err) {
      // The 5-minute pending session expired: start again from the password.
      if (this.mode() === 'mfa' && apiErrorCode(err) === 'unauthenticated') {
        this.switchMode('signin');
      }
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
