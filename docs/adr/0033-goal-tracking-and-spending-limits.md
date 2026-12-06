# ADR 0033: Goal tracking and spending limits

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

With the planner (ADR 0032), the user accepts a plan and spending limits for a goal. Nothing
yet showed how the goals were progressing, let the user add money from the interface, or
checked that the accepted limits were kept. Without that follow-up, the advice is given once
and forgotten (R4, personalisation).

## Decision

- **A "Your goals" page:** one card per goal with what is saved, a mark where the plan
  expects the savings today, the status, the monthly saving needed and the realistic date
  when the goal is too ambitious. Amounts follow the privacy screen of ADR 0029.
- **Money in and out from the page:** "Add money" and "Take back" call
  `POST /api/goals/:id/contributions`, protected by the step-up of ADR 0026 through
  `StepUpService`. After a movement, all plans are reloaded: goals share one capacity.
- **Limits followed against real spending:** `GET /api/goals/commitments` compares each
  accepted limit with the spending of its category over the last 30 days (rolling window,
  as the coach and the planner). `trackCommitments()` is a pure function: achieved goals
  no longer count, the strictest limit applies when two goals limit the same category, and
  a limit is "close" from 90 % and "over" above 100 %.
- **The coach speaks only when a limit is passed:** one warning per category above its
  limit, naming the goals it protects; the generic "spending is up" message is not repeated
  for that category (one message per topic, R1).
- **Goal names in coach titles are quoted** ("Your goal “a car” leaves no margin"), so a
  title reads well whatever the case the user typed.

## Alternatives considered

- **Calendar month instead of the last 30 days:** easier to explain, but meaningless in the
  first days of a month; the rolling window is the one the rest of Kairos already uses.
- **Warning from 90 %:** more help, but more messages; the page shows "close", the coach
  stays quiet until the limit is actually passed.
- **Storing the follow-up:** not needed, it is recomputed from the bank on each request.

## Consequences

- Following the limits needs a linked bank and the AI categorizer; without them the limits
  are listed without spending.
- Deleting a goal deletes its limits; the money already moved stays in the user's accounts.
