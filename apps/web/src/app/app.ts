import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { StepUpDialog } from './shared/step-up-dialog/step-up-dialog';

/**
 * Application shell: the routed page (sign-in, or the signed-in layout with its side menu)
 * and the single step-up dialog shared by every page.
 */
@Component({
  selector: 'kai-root',
  imports: [RouterOutlet, StepUpDialog],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
