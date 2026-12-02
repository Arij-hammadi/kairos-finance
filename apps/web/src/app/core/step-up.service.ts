import { Injectable, inject, signal } from '@angular/core';
import { apiErrorCode } from './api-error';
import { KairosApi } from './kairos-api';

/**
 * Step-up (ADR 0026): when the API refuses a sensitive action with `step_up_required`,
 * the user confirms with a code in a dialog, then the action is retried once.
 * One dialog for the whole app (StepUpDialog in the shell); pages only call `run()`.
 */
@Injectable({ providedIn: 'root' })
export class StepUpService {
  private readonly api = inject(KairosApi);
  private pending: ((confirmed: boolean) => void) | null = null;

  /** True while the dialog is open. */
  readonly open = signal(false);

  /** Runs a sensitive action, asking for a code if the context requires one. */
  async run<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (err) {
      if (apiErrorCode(err) !== 'step_up_required') throw err;
      if (!(await this.ask())) throw err;
      return action();
    }
  }

  /** Called by the dialog: verifies the code with the API (errors go back to the dialog). */
  async confirm(code: string): Promise<void> {
    await this.api.stepUp(code);
    this.finish(true);
  }

  cancel(): void {
    this.finish(false);
  }

  private ask(): Promise<boolean> {
    this.finish(false); // A previous request left open is abandoned.
    this.open.set(true);
    return new Promise((resolve) => (this.pending = resolve));
  }

  private finish(confirmed: boolean): void {
    this.open.set(false);
    this.pending?.(confirmed);
    this.pending = null;
  }
}
