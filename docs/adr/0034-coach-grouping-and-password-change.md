# ADR 0034: Grouped limit warnings and password change

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

With goal tracking (ADR 0033), the coach warns once per spending limit that is passed. With
several limits passed, Today opened with several warnings in a row and pushed everything
else down, against R1 (non-intrusive). Separately, the user could not change their password
from the interface, and a password change is the usual answer to a suspected compromise.

## Decision

- **One message for several limits:** when more than one accepted limit is passed, the coach
  sends a single warning listing the categories and the goals ("3 limits you chose are
  passed"). With one limit passed, the detailed message stays. The key contains the count
  (`commitment:several-3`): if one more limit is passed, the message comes back even after
  "Not now".
- **Links in coach messages:** a message can point to the page with the details
  (`Nudge.link`, an internal route only). The limit warnings link to Your goals → Spending
  limits.
- **`POST /api/auth/password`:** behind `requireAuth` and `requireCalmContext` (step-up in
  an unusual session, ADR 0026), the current password is checked again, the new one follows
  the registration policy (12 to 128 characters, NIST SP 800-63B) and must differ from the
  current one.
- **Every session ends:** all sessions of the account are deleted, this one included, and
  this browser receives a new session cookie with the same security baseline and the same
  remaining lifetime (session renewal after a change of credentials, OWASP Session
  Management). Whoever knew the old password or copied an old cookie loses access at once.
- **Guessing protection:** `passwordChangeRateLimiter` allows 5 failures per 15 minutes per
  IP; it runs after `requireCalmContext` so a step-up request is not counted.
- **Privacy:** the logs record `password_changed` with the number of sessions signed out,
  never a password.
- **A "Your account" page** shows who is signed in, whether two-step verification is on, and
  the change form. The confirmation field is checked in the browser only.

## Alternatives considered

- **Keeping the current session:** simpler, but the session identifier would survive a change
  of credentials.
- **Asking for a code for every password change:** safer for accounts with two-step
  verification, but contrary to R1 when the context is usual; the step-up already covers the
  unusual cases.
- **Grouping every coach message:** the other messages are about different topics and stay
  separate.

## Consequences

- After a password change, every other device must sign in again, and a step-up confirmed
  before the change must be confirmed again for the next sensitive action.
- The rate limit is per IP and kept in memory (single instance, as the other limiters).
