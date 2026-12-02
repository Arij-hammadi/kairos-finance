import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { StepUpDialog } from './shared/step-up-dialog/step-up-dialog';

/** Application shell: header (brand, current user, sign out) around the routed page. */
@Component({
  selector: 'kai-root',
  imports: [RouterOutlet, RouterLink, StepUpDialog],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async signOut(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
