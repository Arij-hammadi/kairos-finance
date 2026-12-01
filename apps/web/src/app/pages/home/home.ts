import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';

/** Temporary landing page: replaced by the dashboard in Step 11b. */
@Component({
  selector: 'kai-home',
  template: `
    <h1>Welcome</h1>
    <p>Signed in as {{ auth.user()?.email }}. Your dashboard arrives in the next step.</p>
  `,
  styles: `
    p {
      color: var(--ink-soft);
      max-width: 40rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly auth = inject(AuthService);
}
