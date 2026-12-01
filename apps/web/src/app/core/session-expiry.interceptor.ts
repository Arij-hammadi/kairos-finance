import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { apiErrorCode } from './api-error';
import { AuthService } from './auth.service';

/** Endpoints where a 401 is an expected answer (not signed in, wrong password or code). */
const AUTH_ENDPOINTS = ['/api/auth/me', '/api/auth/login', '/api/auth/mfa/verify'];

/**
 * When the API ends the session on its own (expired, or revoked by continuous session
 * control, ADR 0026), the UI must not keep showing private data: back to sign-in,
 * with the reason so the user understands what happened.
 */
export const sessionExpiryInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);

      // A revocation is always worth explaining, even when it is detected by /me.
      const code = apiErrorCode(err);
      const lostSession = code === 'session_revoked' || !AUTH_ENDPOINTS.includes(req.url);
      if (lostSession) {
        auth.markSignedOut();
        const reason = code === 'session_revoked' ? 'revoked' : 'expired';
        void router.navigate(['/login'], { queryParams: { reason } });
      }
      return throwError(() => err);
    }),
  );
};
