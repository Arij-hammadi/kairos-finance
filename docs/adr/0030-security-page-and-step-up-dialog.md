# ADR 0030: Security page and step-up dialog

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The API already supports TOTP enrollment (ADR 0010), the sign-in history and trusted
devices (ADR 0015), and step-up for sensitive actions (ADR 0026). The web client offered
none of it: users could not turn the second factor on, so the adaptive login could only
allow or block them, and a `step_up_required` answer had nowhere to go.

## Decision

- **MFA status endpoint:** `GET /api/auth/mfa/status` returns `{ enabled }` for the
  signed-in account, so the page offers the right action without exposing any secret.
- **Enrollment in the browser:** setup shows the QR code (and the key for manual entry),
  the first valid code enables the factor; the secret is kept in memory only during the
  enrollment and the API serves it with `Cache-Control: no-store`. Turning the factor off
  requires a code.
- **One step-up dialog:** a single native modal `<dialog>` in the application shell and a
  `StepUpService` that wraps sensitive actions: on `step_up_required` it asks for a code,
  verifies it with `POST /api/auth/mfa/step-up`, then retries the action once.
- **Explainable history:** each sign-in shows its outcome, place, device, whether the place
  was simulated, the reasons, and the hybrid score with its rule and AI parts (ADR 0006).
- **Control:** trusted devices can be forgotten from the page.

## Alternatives considered

- **Returning `mfaEnabled` in `/api/auth/me`:** would change a contract used by every page
  and by the session check; a dedicated read-only endpoint is smaller.
- **A step-up form inside each page:** duplicated code and inconsistent behaviour; one
  service keeps the retry rule in one place.
- **Retrying automatically more than once:** a second refusal means the context still
  requires attention; the user decides again.

## Consequences

- The QR code is a `data:` image: the Content Security Policy of Step 14 must allow
  `img-src data:` for the web client.
- Goal contributions reuse `StepUpService` without new security code.
