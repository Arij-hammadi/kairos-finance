# ADR 0029: Dashboard and privacy screen

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Safe-to-spend (ADR 0024) and the savings coach (ADR 0025) exist in the API. The user now
needs one screen that shows them, without the client recomputing any money and without
exposing amounts in a session the context does not trust.

## Decision

- **Two calls, no client-side finance:** the dashboard reads `GET /api/context` and
  `GET /api/coach` in parallel and only presents them (millimes shown as dinars with three
  decimals). All money logic stays in the API, where it is tested.
- **One figure first:** the amount the user can spend today is the largest element; a
  payday runway (one bar per day until payday, bills placed on their day) explains why it
  is a daily amount.
- **Privacy screen:** amounts are replaced by `•••` whenever the session risk is not LOW,
  the same rule the coach applies to its messages.
- **Explainability:** the session level and its reasons are shown; each coach message has
  a "Why am I seeing this?" section with the reason computed by the API, and the number of
  messages held back by the arbiter is stated (quiet hours, fatigue).
- **Graceful states:** no bank linked (an explicit, simulated consent button), bank
  unavailable, no regular income, loading and errors each have their own message.
- **Navigation:** the signed-in area is a layout with section links and a nested router
  outlet (child routes); every section is lazy-loaded.

## Alternatives considered

- **Masking amounts in the API responses:** stronger, but the masked fields would need a
  separate contract; a thief holding a valid session is already handled by revocation and
  step-up (ADR 0026), so the screen is a privacy measure (R1), not an access control.
- **Polling or push updates:** the context changes slowly; a manual refresh avoids
  needless traffic and keeps the interface calm.
- **A chart library for the runway and the month pace:** two simple shapes do not justify
  a dependency; they are plain HTML and CSS.

## Consequences

- The API still returns amounts in MEDIUM and HIGH sessions; the report must present the
  masking as a privacy screen, not as a security barrier.
- Linking the bank is a sensitive action: in a risky session the API answers
  `step_up_required`, which the step-up dialog of Step 11c handles.
- New sections (security in 11c, goals in 11d) are added as child routes and links.
