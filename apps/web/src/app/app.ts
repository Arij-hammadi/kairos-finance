import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DemoPanel } from './shared/demo-panel/demo-panel';
import { StepUpDialog } from './shared/step-up-dialog/step-up-dialog';

/**
 * Application shell: the routed page (sign-in, or the signed-in layout with its side menu)
 * the single step-up dialog shared by every page, and the demo panel (only in demo mode).
 */
@Component({
  selector: 'kai-root',
  imports: [RouterOutlet, StepUpDialog, DemoPanel],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
