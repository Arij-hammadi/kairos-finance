import { type Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guards';

/**
 * Single-page application: index.html is loaded once, then the router swaps components.
 * loadComponent = lazy loading: a section's code is downloaded the first time it is opened.
 */
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
    canActivate: [guestGuard],
    title: 'Sign in · Kairos',
  },
  {
    // Signed-in area: one layout (section links), each section in its nested outlet.
    path: '',
    loadComponent: () => import('./layout/private-layout').then((m) => m.PrivateLayout),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
        title: 'Today · Kairos',
      },
      {
        path: 'goals/new',
        loadComponent: () => import('./pages/plan-goal/plan-goal').then((m) => m.PlanGoal),
        title: 'Plan a goal · Kairos',
      },
      {
        path: 'goals',
        loadComponent: () => import('./pages/goals/goals').then((m) => m.Goals),
        title: 'Your goals · Kairos',
      },
      {
        path: 'accounts',
        loadComponent: () => import('./pages/accounts/accounts').then((m) => m.Accounts),
        title: 'Accounts · Kairos',
      },
      {
        path: 'account',
        loadComponent: () => import('./pages/account/account').then((m) => m.Account),
        title: 'Your account · Kairos',
      },
      {
        path: 'security',
        loadComponent: () => import('./pages/security/security').then((m) => m.Security),
        title: 'Security · Kairos',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
