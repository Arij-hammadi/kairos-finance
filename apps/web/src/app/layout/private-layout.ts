import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

/**
 * Layout of the signed-in area: section links + a nested router outlet (child routes).
 * The links stay in place; only the section below them changes.
 */
@Component({
  selector: 'kai-private-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Sections">
      <a
        routerLink="/"
        routerLinkActive="active"
        [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page"
        >Today</a
      >
      <a routerLink="/security" routerLinkActive="active" ariaCurrentWhenActive="page">Security</a>
    </nav>
    <router-outlet />
  `,
  styles: `
    nav {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 2rem;
    }
    a {
      padding: 0.45rem 1.1rem;
      border-radius: 999px;
      color: var(--ink-soft);
      font-weight: 600;
      text-decoration: none;
    }
    a:hover {
      background: var(--calm-wash);
    }
    a.active {
      background: var(--ink);
      color: var(--whitewash);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivateLayout {}
