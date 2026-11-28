/** Password policy (NIST SP 800-63B: length over composition rules). */
export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound prevents denial of service through huge inputs to the hash function. */
export const PASSWORD_MAX_LENGTH = 128;

/** Public view of a user: never includes the password hash. */
export interface AuthUser {
  id: string;
  email: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
}

export type LoginRequest = RegisterRequest;

export interface AuthResponse {
  user: AuthUser;
}
