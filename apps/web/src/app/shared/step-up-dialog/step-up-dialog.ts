import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../core/api-error';
import { StepUpService } from '../../core/step-up.service';
import { ContextDial } from '../context-dial/context-dial';

/** The app's single step-up dialog: a native modal <dialog> (focus trap, Escape to close). */
@Component({
  selector: 'kai-step-up-dialog',
  imports: [ReactiveFormsModule, ContextDial],
  templateUrl: './step-up-dialog.html',
  styleUrl: './step-up-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepUpDialog {
  protected readonly stepUp = inject(StepUpService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  constructor() {
    // The service decides when the dialog is open; the element follows.
    effect(() => {
      const element = this.dialog().nativeElement;
      if (this.stepUp.open() && !element.open) {
        this.form.reset();
        this.error.set(null);
        element.showModal();
      } else if (!this.stepUp.open() && element.open) {
        element.close();
      }
    });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.stepUp.confirm(this.form.getRawValue().code);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Escape key or the Cancel button. */
  protected cancel(): void {
    this.stepUp.cancel();
  }
}
