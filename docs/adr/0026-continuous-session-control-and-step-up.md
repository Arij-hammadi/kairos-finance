# ADR 0026: Continuous session control and step-up for sensitive actions

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The adaptive login policy (ADR 0021) protects the entrance. A session then lives up to
8 hours, and its risk is re-evaluated on each request (login risk plus drift, ADR 0016),
but nothing acted on that risk: a cookie replayed from another device stayed valid, and
sensitive actions (moving money, linking or unlinking a bank) were allowed in any context.

## Decision

- **Revocation on device change:** when a request carries the session cookie with a device
  identifier different from the one recorded at login, the session is deleted, the cookie
  cleared and the event logged (`401 session_revoked`). A missing identifier only raises
  the risk (cleared browser storage is common); it does not revoke.
- **Sensitive actions** are guarded by a middleware (`requireCalmContext`) that evaluates
  the risk of the current request and applies one pure policy (`decideSensitiveAction`):
  LOW allows; MEDIUM or HIGH requires a second factor confirmed in the last 5 minutes
  (`403 step_up_required`), or refuses the action when the account has no second factor
  (`403 action_blocked`).
- **Step-up:** `POST /api/auth/mfa/step-up` verifies a fresh code (attempt limiter, replay
  protection) and records it on the current session only.
- **Covered actions:** goal contributions and withdrawals, linking and unlinking the bank.
  Reading data is not a sensitive action.

## Alternatives considered

- **Revoking on any drift (country change included):** travelling or switching networks
  would sign users out constantly; a country change raises the risk and triggers step-up
  for sensitive actions instead.
- **Asking for a code on every sensitive action:** secure but intrusive (R1); the context
  decides when proof is needed.
- **A step-up valid for the whole session:** a stolen session after one confirmation would
  keep the privilege; 5 minutes limits it to the action at hand.

## Consequences

- A stolen cookie used from another device signs both the thief and the owner out; the
  owner signs in again (without a code on a trusted device, ADR 0021).
- The coach (ADR 0025) no longer sees HIGH sessions caused by a device change (they are
  revoked first); amounts stay masked for MEDIUM sessions.
- Step 9b-2 adds real bank transfers behind the same guard.
