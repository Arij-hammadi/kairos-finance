import { type Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guards';
import { Home } from './pages/home/home';
import { Login } from './pages/login/login';

export const routes: Routes = [
  { path: 'login', component: Login, canActivate: [guestGuard], title: 'Sign in · Kairos' },
  { path: '', component: Home, canActivate: [authGuard], title: 'Kairos' },
  { path: '**', redirectTo: '' },
];
