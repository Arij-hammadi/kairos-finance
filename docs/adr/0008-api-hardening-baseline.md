# ADR 0008: API hardening baseline

- **Status:** Accepted
- **Date:** 2026-11-25

## Context

The API will handle authentication and financial data. Before adding these features, it
needs protection against common web API threats (OWASP API Security Top 10): missing
security headers, unlimited requests (brute force, denial of service), information
leakage through error messages, and the absence of traceable logs.

## Decision

Middleware chain, in this order:

1. **Request logging (pino-http)**: one structured log line per request with a
   server-generated UUID, returned as `X-Request-Id`. Client-supplied IDs are ignored
   (log injection). Only method, URL, status and duration are logged (data minimization);
   sensitive fields (authorization, cookies, passwords, tokens) are redacted.
2. **Security headers (helmet)**: strictest CSP (`default-src 'none'`), since the API
   serves JSON only; `X-Frame-Options: DENY` against clickjacking.
3. **Global rate limiting (express-rate-limit)**: per-IP limit over 15 minutes, IETF
   `RateLimit` headers. Placed before body parsing so floods are rejected cheaply.
4. **JSON body parsing** with a 100 KB limit.
5. Routes.
6. **JSON 404** for unmatched routes.
7. **Central error handler**: every error becomes `{ error: { code, message, requestId } }`
   (shared `ApiErrorBody` contract). Unexpected errors return a generic 500 message;
   details and stack traces go to logs only.

## Alternatives considered

- **Per-route error handling:** duplicated, inconsistent, easy to forget.
- **Morgan + console logging:** unstructured text, no redaction.

## Consequences

- Uniform, non-leaking error responses that the client can handle generically.
- Every request is traceable end-to-end through its ID.
- Rate limit counters are in memory (single instance); a shared store (e.g. Redis)
  would be needed to scale horizontally. Behind a reverse proxy, `trust proxy` must be
  configured (Step 14) so the real client IP is used.
