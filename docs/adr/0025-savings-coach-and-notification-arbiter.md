# ADR 0025: Savings coach and notification arbiter

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Kairos understands transactions (ADR 0022), plans goals (ADR 0023) and protects goal
savings in the daily budget (ADR 0024). Users still have to find these facts themselves.
Requirement R4 asks Kairos to act on the context; R1 asks it to stay non-intrusive. The
receptivity context (ADR 0016) existed, but nothing used it and dismissed messages were
not counted.

## Decision

- **Coach (`proposeNudges`, pure):** turns the context into short messages, each with a
  stable key and a reason (explainability), in four kinds from the most urgent:
  - security: a sign-in blocked in the last 7 days, a session whose risk became HIGH;
  - warning: a goal behind its straight line, a payday forecast below the goal reserve,
    nothing left to spend safely;
  - tip: a tight or unrealistic goal (with the suggested date), a spending category at
    least 30 % and 50 TND above habits (at most two, AI categories only), and "pay
    yourself first" during the first 2 days after payday;
  - celebration: a goal reached.
- **Notification arbiter (`arbitrate`, pure):** security alerts are always shown and
  cannot be dismissed; other messages are hidden for 7 days once dismissed, held back when
  the user is not receptive (quiet hours 22:00-07:00, or 3 dismissals in 24 hours), limited
  to 3 at once, and to 1 after 5 dismissals in 7 days. Held messages are counted.
- **Amounts masked when the session is not LOW:** a stolen session gets the advice, not
  the figures; a HIGH session also gets a security alert.
- **Dismissals** are stored with a 30-day automatic expiry and feed the receptivity
  context. The user can reset them ("show me everything again"). Keys are validated by a
  strict pattern and limited to 100 per day.
- This step replaces the planned separate notification step (former 9c): the arbiter is
  the delivery channel of the coach.

## Alternatives considered

- **Showing every message:** intrusive and quickly ignored (contradicts R1).
- **A learned model of when the user is receptive:** too little interaction data in a
  course project; explicit rules are explainable and testable.
- **Hiding the coach entirely in risky sessions:** the advice itself is harmless and
  useful; only the amounts are sensitive.

## Consequences

- Endpoints under `/api/coach` (messages, dismiss, reset dismissals).
- The thresholds are named constants in `coach.service.ts`, the single place to tune
  the coach.
- The coach reads the bank twice per request (context and insights); acceptable for the
  local mock bank, to optimize if the bank becomes remote.
