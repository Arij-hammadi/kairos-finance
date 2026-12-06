# ADR 0032: Goal planner and spending advice

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Goals (ADR 0023) were created and planned in a single call: the user learned only
afterwards whether the goal was realistic, and Kairos never said how to make room for it.
The coach should propose, and the user should decide (R4, personalisation).

## Decision

- **Preview before creation:** `POST /api/goals/preview` plans the draft goal together with
  the user's existing goals (they share one savings capacity) and stores nothing. The goal
  is created by `POST /api/goals` only when the user accepts the plan.
- **Gap to a comfortable plan:** the extra monthly saving that would bring the required
  saving under 60 % of the capacity left for this goal (the threshold of ADR 0023).
- **Advice from the user's own habits:** `recommendCuts()` (a pure function) proposes
  monthly limits in categories the user can adjust, starting from their usual spending
  (average of the previous 30-day periods), largest cuts first, rounded to whole dinars.
  Reductions are capped: leisure, restaurants, shopping and subscriptions by 25 %, cash by
  15 %, groceries and transport by 10 %. Housing, utilities, telecom, health, savings and
  uncategorised spending are never touched.
- **The user chooses:** each proposed limit can be declined; the accepted ones are stored
  with the goal (`commitments`), validated strictly (adjustable categories only, each once).
- **Privacy:** the preview logs only the feasibility and the categories, never amounts.

## Alternatives considered

- **Cutting every category by the same share:** simpler, but it asks the user to change
  every habit and touches essential spending.
- **Letting the AI propose the cuts:** less explainable; the rule is deterministic and the
  AI is used only where it is needed, to categorise the transactions (ADR 0006).
- **Creating the goal first and adjusting it afterwards:** the user would commit before
  knowing whether the goal is realistic.

## Consequences

- The advice depends on categorised history; without a linked bank the plan is still shown,
  with feasibility "unknown" and no advice.
- Step 11f follows the accepted limits against the current month's spending.
