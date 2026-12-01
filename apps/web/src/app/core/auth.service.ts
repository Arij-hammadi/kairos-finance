import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  type AuthResponse,
  type AuthUser,
  type LoginResponse,
  type MfaCodeRequest,
  type RegisterRequest,
} from '@kairos/shared';

/**
 * Who is signed in, as far as the browser knows.
 * The session itself lives in an HttpOnly cookie that JavaScript can never read:
 * the only way to learn whether it is valid is to ask the API (GET /api/auth/me).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  /** undefined = not checked yet, null = signed out. */
  private readonly currentUser = signal<AuthUser | null | undefined>(undefined);

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this.currentUser());

  /** Asks the API whether the session cookie is still valid. */
  async refresh(): Promise<AuthUser | null> {
    try {
      const body = await firstValueFrom(this.http.get<AuthResponse>('/api/auth/me'));
      this.currentUser.set(body.user);
    } catch {
      this.currentUser.set(null);
    }
    return this.currentUser() ?? null;
  }

  async register(request: RegisterRequest): Promise<void> {
    await firstValueFrom(this.http.post<AuthResponse>('/api/auth/register', request));
  }

  /** Either signs in, or reports that the context requires a second factor. */
  async login(request: RegisterRequest): Promise<LoginResponse> {
    const body = await firstValueFrom(this.http.post<LoginResponse>('/api/auth/login', request));
    if (body.status === 'authenticated') this.currentUser.set(body.user);
    return body;
  }

  /** Second factor of a challenged login (pending session → full session). */
  async verifyMfa(code: string): Promise<void> {
    const request: MfaCodeRequest = { code };
    const body = await firstValueFrom(
      this.http.post<LoginResponse>('/api/auth/mfa/verify', request),
    );
    if (body.status === 'authenticated') this.currentUser.set(body.user);
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>('/api/auth/logout', null));
    } finally {
      // Signed out locally even if the API is unreachable.
      this.currentUser.set(null);
    }
  }

  /** Called when the API ends the session on its own (expiry, revocation). */
  markSignedOut(): void {
    this.currentUser.set(null);
  }
}
