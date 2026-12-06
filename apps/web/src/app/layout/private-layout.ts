import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth.service';

interface NavLink {
  label: string;
  fragment: string;
}

interface NavSection {
  label: string;
  link: string;
  icon: 'today' | 'target' | 'plus' | 'bank' | 'person' | 'shield';
  /** Shortcuts to a part of the page (scrolled to with the router's anchor scrolling). */
  children: NavLink[];
}

interface NavGroup {
  title: string;
  sections: NavSection[];
}

/**
 * Everything the user can do, grouped by subject, in a side menu that stays visible
 * (like the navigation of a cloud console). Pages are top-level entries; the parts of a
 * page are listed under it. New features add an entry here.
 */
const GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    sections: [{ label: 'Today', link: '/', icon: 'today', children: [] }],
  },
  {
    title: 'Goals',
    sections: [
      {
        label: 'Your goals',
        link: '/goals',
        icon: 'target',
        children: [{ label: 'Spending limits', fragment: 'limits' }],
      },
      { label: 'Plan a new goal', link: '/goals/new', icon: 'plus', children: [] },
    ],
  },
  {
    title: 'Money',
    sections: [
      {
        label: 'Accounts',
        link: '/accounts',
        icon: 'bank',
        children: [{ label: 'Bank consent', fragment: 'consent' }],
      },
    ],
  },
  {
    title: 'Account',
    sections: [
      {
        label: 'Your account',
        link: '/account',
        icon: 'person',
        children: [{ label: 'Change password', fragment: 'password' }],
      },
    ],
  },
  {
    title: 'Protection',
    sections: [
      {
        label: 'Security',
        link: '/security',
        icon: 'shield',
        children: [
          { label: 'Two-step verification', fragment: 'two-step' },
          { label: 'Recent sign-ins', fragment: 'sign-ins' },
          { label: 'Trusted devices', fragment: 'devices' },
        ],
      },
    ],
  },
];

/** Below this width the menu covers the page instead of sitting beside it. */
const NARROW = '(max-width: 60rem)';

/**
 * Layout of the signed-in area: top bar, side menu and the routed page (child routes).
 * On a wide screen the menu stays open beside the page; on a narrow one it opens over it.
 */
@Component({
  selector: 'kai-private-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './private-layout.html',
  styleUrl: './private-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeIfOverlay()' },
})
export class PrivateLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly groups = GROUPS;
  private readonly media = matchMedia(NARROW);
  protected readonly narrow = signal(this.media.matches);
  protected readonly menuOpen = signal(!this.media.matches);

  constructor() {
    const onChange = (event: MediaQueryListEvent): void => {
      this.narrow.set(event.matches);
      this.menuOpen.set(!event.matches);
    };
    this.media.addEventListener('change', onChange);

    // On a narrow screen, choosing a page closes the menu that covers it.
    const navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.closeIfOverlay());

    inject(DestroyRef).onDestroy(() => {
      this.media.removeEventListener('change', onChange);
      navigation.unsubscribe();
    });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeIfOverlay(): void {
    if (this.narrow()) this.menuOpen.set(false);
  }

  protected async signOut(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
