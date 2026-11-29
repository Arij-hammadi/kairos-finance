# ADR 0016: Unified context and continuous session evaluation

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The adaptation engine (Step 9) and the web client (Step 11) need one answer to the
question "what is the situation of this user, right now?" (R2). Security was only
evaluated at login (ADR 0015): a stolen session cookie bypasses that evaluation entirely.
The financial part depends on an external bank that may be unavailable.

## Decision

- **Single endpoint** `GET /api/context` returns the `KairosContext`: `security`,
  `financial`, `financialStatus` and `receptivity`, with `Cache-Control: no-store`.
- **Session security snapshot:** at full authentication, the session stores the login risk
  (score, level, reasons), the country and the device hash (never the device identifier).
- **Continuous evaluation (Zero Trust):** session risk = login risk + drift since login,
  capped at 1, using the same levels as login risk. Drift rules: different device 0.6
  (session hijacking), country change 0.4, device identifier missing 0.3. An unknown
  position is not treated as a change. Login reasons are prefixed with "At login:".
- **Secure default:** a session without a snapshot (created before this decision) is
  MEDIUM 0.3 with a reason asking the user to sign in again.
- **Receptivity:** quiet hours 22:00-07:00 in the user's effective time zone; at most
  3 dismissed tips per day; `receptive` = not quiet and under the limit. It only filters
  non-urgent messages; security alerts are never held back.
- **Graceful degradation:** `bank_not_linked` and bank 5xx errors become a
  `financialStatus` with `financial: null`; security is always evaluated. Any other error
  still propagates.

## Alternatives considered

- **Re-running the full login risk model on every request:** three database queries per
  call and the history rules (impossible travel, unusual hour) are login concepts.
- **Client-side assembly from the existing endpoints:** several round trips, duplicated
  logic in the browser, and the client would decide what is safe.
- **Failing the whole context when the bank is down:** simpler, but a third-party outage
  would also hide the security state.

## Consequences

- Drift is evaluated per request and not remembered: the adaptation engine (Step 9)
  decides when drift shortens or revokes a session.
- `dismissedTipsToday` stays 0 until the finance features record tips (Step 10).
- Each context call queries the bank (no cache yet); acceptable for the mock bank, a
  short-lived cache would be needed with a real provider.
- Manual tests must isolate client state: PowerShell web sessions keep earlier request
  headers, which once made a "missing identifier" test look like a device change.
