/** Password policy (NIST SP 800-63B: length over composition rules). */
export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound prevents denial of service through huge inputs to the hash function. */
export const PASSWORD_MAX_LENGTH = 128;

/** Public view of a user: never includes the password hash or MFA secrets. */
export interface AuthUser {
  id: string;
  email: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export type LoginRequest = RegisterRequest;

/** Response of registration and /me. */
export interface AuthResponse {
  user: AuthUser;
}

/**
 * Login has two outcomes: fully authenticated, or a second factor is required.
 * The discriminant ("status") forces clients to handle both cases.
 */
export type LoginResponse =
  { status: 'authenticated'; user: AuthUser } | { status: 'mfa_required' };

/** Returned once during TOTP enrollment. Contains the secret: never cache or log it. */
export interface MfaSetupResponse {
  otpauthUri: string;
  secret: string;
  qrCodeDataUrl: string;
}

/** A 6-digit code from the authenticator app. */
export interface MfaCodeRequest {
  code: string;
}

/** Change of password from the account page (Step 11g). */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** How many other sessions (devices) were signed out by the change. */
export interface ChangePasswordResponse {
  signedOutSessions: number;
}

/** Whether two-factor authentication is on for the signed-in account (Security page). */
export interface MfaStatusResponse {
  enabled: boolean;
}
