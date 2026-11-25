/**
 * Uniform error body returned by every API endpoint.
 * Messages are always safe to display: never stack traces or internal details.
 */
export interface ApiErrorBody {
  error: {
    /** Stable machine-readable code, e.g. "not_found", "rate_limited". */
    code: string;
    /** Human-readable message, safe to show to the user. */
    message: string;
    /** Correlates this response with server logs. */
    requestId?: string;
  };
}
