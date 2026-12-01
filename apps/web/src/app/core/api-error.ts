import { HttpErrorResponse } from '@angular/common/http';
import { type ApiErrorBody } from '@kairos/shared';

/** No answer from the API itself: network down, or the dev proxy could not reach it. */
const UNREACHABLE_STATUSES = new Set([0, 502, 503, 504]);

/** Narrows an unknown HTTP error body to the API's uniform error shape. */
function errorBody(err: unknown): ApiErrorBody['error'] | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const body: unknown = err.error;
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const inner: unknown = body.error;
  if (typeof inner !== 'object' || inner === null) return null;
  if (!('code' in inner) || !('message' in inner)) return null;
  if (typeof inner.code !== 'string' || typeof inner.message !== 'string') return null;
  return { code: inner.code, message: inner.message };
}

/** Stable machine-readable code ("step_up_required", "invalid_credentials"...), or null. */
export function apiErrorCode(err: unknown): string | null {
  return errorBody(err)?.code ?? null;
}

/** Message safe to display: the API never puts internal details in it (ApiErrorBody). */
export function apiErrorMessage(err: unknown): string {
  const body = errorBody(err);
  if (body) return body.message;
  if (err instanceof HttpErrorResponse && UNREACHABLE_STATUSES.has(err.status)) {
    return 'Kairos is unreachable. Check that the API is running.';
  }
  return 'Something went wrong. Please try again.';
}
