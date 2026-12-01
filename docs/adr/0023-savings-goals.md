# ADR 0023: Savings goals

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Savings goals are the core of Kairos: the user saves for something ("Laptop, 2 500 TND by
June") and Kairos must say whether the plan holds and adapt it when it does not. Unlike
transactions, goals belong to the user, not to the bank, so Kairos must store them.

## Decision

- **Storage:** a `Goal` collection (name, target, saved amount, amount saved at creation,
  target date, last 100 contributions), always queried with the owner's `userId`.
- **Savings capacity without AI:** average monthly income minus detected recurring bills
  (ADR 0013, same definition of fixed costs as ADR 0022) minus variable spending over the
  last 3 months. Goals keep working when the AI engine is down.
- **Plan per goal:** monthly saving required, status against a straight line from creation
  to target date (`achieved`, `on_track`, `behind`, `overdue`) and feasibility against the
  capacity (`comfortable` up to 60 %, `tight` up to 100 %, `unrealistic`, or `unknown`
  without bank data).
- **Shared capacity, adaptive suggestion (R4):** goals are served by deadline, overdue ones
  last; an unrealistic goal does not block later goals. It gets the earliest date at which
  the capacity left by the earlier goals covers its monthly saving: the same rule as the
  feasibility check, so accepting the suggestion always makes the goal feasible. No
  suggestion when nothing is left (earlier goals first) or beyond 10 years (the amount must
  change, not the date). The user accepts a suggestion explicitly (PATCH); Kairos never
  changes a goal by itself.
- **API protections:** owner-scoped queries with the same 404 for "missing" and "not
  yours" (OWASP API1); strict request schemas rejecting unknown fields (API3); at most 10
  goals and bounded amounts (API4); withdrawals checked and applied in one atomic update
  (no negative savings under concurrent requests); amounts never logged.
- **Mock bank calibration:** everyday spending is now proportional to the salary with a
  personal lifestyle factor (`spendScale`). Before, every customer had the same spending
  whatever their income: 13 of 40 generated customers spent more than they earned. After:
  40 of 40 can save, between about 260 and 2 050 TND per month.

## Alternatives considered

- **Progress from the bank's savings account balance:** one balance cannot be split
  between several goals, and money in savings is not always meant for a goal.
- **Feasibility per goal in isolation:** two goals that each fit alone may not fit
  together; served in order of deadline, the plan stays consistent.
- **Suggesting dates by saving goals one after another:** rejected after testing. The
  suggested date assumed the whole capacity once earlier goals were reached, while the
  feasibility check uses the capacity left now; an accepted suggestion stayed unrealistic
  and pointed to the same date again. Both now use one rule (checked on 2 000 random cases).
- **Adjusting goals automatically:** intrusive (R1); Kairos suggests, the user decides.

## Consequences

- Endpoints under `/api/goals` (list, create, update, contribute or withdraw, delete).
- The coach (Step 10d) builds on statuses, feasibility and suggestions; moving money to a
  goal is a sensitive action that Step 9b will protect.
- Contributions are declared by the user; they are not reconciled with bank transfers.
