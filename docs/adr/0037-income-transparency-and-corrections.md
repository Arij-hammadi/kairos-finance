# ADR 0037: Income transparency and corrections

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Every plan and the daily amount rest on two figures Kairos infers from the bank data: the
monthly income (average of the credits over up to 3 months) and the payday (the usual day of
a regular income, ADR 0013). They were used but never shown, and they could not be corrected.
A freelancer paid by several clients on different days has no detectable payday, so Kairos
could not spread the money over the days at all. This was raised during the project defense.

## Decision

- **Shown:** Accounts → "Your income" displays both figures and where they come from
  ("average of the last 3 months", "regular income found in your bank", or "set by you").
- **Correctable:** the user can set a monthly income and a payday (1 to 31). Each field is
  optional; an empty field keeps the detected value. "Use what Kairos detects" removes both
  corrections. Stored on the user (`manualIncomeMinor`, `manualPayday`), never as bank data.
- **Applied in one place per figure:** `applyIncome()` (pure) replaces the income in the cash
  flow and recomputes the savings capacity from the detected fixed costs and variable spending;
  `paydayOverride` replaces the detected payday in `computeFinancialContext()`. Every reader of
  the cash flow (budget, goals, coach) goes through them, so plans, reserve, daily amount and
  advice stay consistent.
- **Protected:** `PUT /api/finance/income` is validated with zod (integers, bounds, no unknown
  field) and behind `requireCalmContext`: in an unusual session a code is asked first (ADR
  0026), since the figures change every plan. The log records that a correction was made,
  never the amount.

## Alternatives considered

- **Asking for the salary at sign-up:** more friction (R1), and often wrong (bonuses, delays);
  inferring first and letting the user correct keeps the non-intrusive approach.
- **Replacing the whole cash flow by user input:** spending is better measured than declared;
  only the income and the payday are corrected.

## Consequences

- A payday of 29 to 31 falls on the 1st of the next month in shorter months.
- Corrections stay until the user removes them, even if the bank data changes.
