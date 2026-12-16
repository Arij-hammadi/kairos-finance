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
        children: [
          { label: 'Your income', fragment: 'income' },
          { label: 'Bank consent', fragment: 'consent' },
        ],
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

/** How long a menu shortcut keeps its part of the page in view while the page loads. */
const SETTLE_MS = 4000;

/** How long the part opened from the menu stays marked (class `arrived`, styles.scss). */
const MARK_MS = 1600;

/** What the user does to scroll by themselves: the shortcut then lets go. */
const USER_SCROLL = ['wheel', 'touchstart', 'keydown'] as const;

/**
 * Scrolls to the element with this id, and again each time the page changes size for a few
 * seconds: the router scrolls once, before the bank answers, and the content that arrives
 * later pushes the part out of view. Returns a function that stops it.
 */
function keepInView(id: string): () => void {
  let marked = false;
  const align = (): void => {
    const part = document.getElementById(id);
    if (!part) return;
    part.scrollIntoView({ block: 'start' });
    // The last part of a page can't reach the top: a short mark shows where the user is.
    if (!marked) {
      marked = true;
      part.classList.add('arrived');
      setTimeout(() => part.classList.remove('arrived'), MARK_MS);
    }
  };
  const observer = new ResizeObserver(align);
  const stop = (): void => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of USER_SCROLL) window.removeEventListener(type, stop);
  };
  const timer = setTimeout(stop, SETTLE_MS);
  for (const type of USER_SCROLL) window.addEventListener(type, stop, { passive: true });
  observer.observe(document.body);
  return stop;
}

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

  private stopKeeping: (() => void) | null = null;

  /** A shortcut to a part of a page: works after the page loads, and when clicked again. */
  protected showPart(fragment: string): void {
    this.closeIfOverlay();
    this.stopKeeping?.();
    this.stopKeeping = keepInView(fragment);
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
