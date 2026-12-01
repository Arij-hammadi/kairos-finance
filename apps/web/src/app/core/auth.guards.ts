import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Resolves the session state once (first navigation), then uses the cached signal. */
async function signedIn(auth: AuthService): Promise<boolean> {
  const user = auth.user();
  if (user !== undefined) return user !== null;
  return (await auth.refresh()) !== null;
}

/** Private pages. The guard is for navigation comfort only: the API enforces access. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await signedIn(auth)) ? true : router.createUrlTree(['/login']);
};

/** The sign-in page is pointless once signed in. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await signedIn(auth)) ? router.createUrlTree(['/']) : true;
};
