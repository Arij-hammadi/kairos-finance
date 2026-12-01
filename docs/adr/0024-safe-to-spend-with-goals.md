# ADR 0024: Safe-to-spend with goals

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The financial context (ADR 0013) computes a daily safe-to-spend amount: balance minus the
bills due before payday, spread over the days left. It ignores the savings goals
(ADR 0023): a user who follows it reaches payday with nothing left for the goals, so the
goal plans stay theoretical. Many users also have a single bank account: their goal
savings stay in the current account, mixed with the money they spend.

## Decision

- **Pay yourself first:** the goal savings of the current pay cycle are set aside before
  the daily budget is computed: (balance - goal savings held - bills before payday - goals
  reserve) / days to payday.
- **Goals reserve per pay cycle** (from the last payday to the next one): for each goal
  that is feasible and not achieved, its required monthly saving minus what was already
  contributed since the cycle started. Unrealistic goals reserve nothing: their plan cannot
  work, so reserving for them would reduce the daily budget for nothing; the user adjusts
  them first (suggested date, ADR 0023).
- **Two places for goal savings, detected automatically:**
  - with a savings account, goal savings live there, outside the current balance: nothing
    more is subtracted;
  - with a single account, goal savings are envelopes inside the current account: the
    amount already saved for all goals is promised money and is subtracted from the
    spendable balance. A contribution then moves money from "to set aside" to "set aside"
    without changing what can be spent.
- **Forecast:** the free money expected at payday if variable spending continues at its
  usual pace (average of the last 3 months), bills paid and held goal savings excluded. A
  forecast below the goals reserve is an early warning for the coach (Step 10d).
- **Where it lives:** the calculation stays in the pure `computeFinancialContext()` with
  optional inputs (reserve, savings held, usual daily spending); `budget.service.ts` is the
  only place where bank data and stored goals meet, and where the mode is chosen. Both the
  unified context (`GET /api/context`) and `GET /api/context/financial` use it.
- **Mock bank:** about 1 customer in 4 now has only a current account and no automatic
  transfer to savings (`hasSavingsAccount`, drawn from its own hash so that the other
  customers do not change; 109 of 400 generated customers, 0 of 50 two-account customers
  modified).

## Alternatives considered

- **Reserving a daily share of the goals** (monthly saving / 30 per day): the money is
  only set aside at the end of the cycle, which is exactly when it is usually gone.
- **Reserving for unrealistic goals too:** the daily budget would shrink for a plan that
  cannot be kept.
- **Asking the user where their savings are:** an extra setting to maintain; the account
  list from the bank already answers the question.
- **Computing the reserve inside the financial context service:** it would need database
  access and lose its purity (testability without I/O).

## Consequences

- `FinancialContext` gains `goalsReserveMinor`, `goalSavingsHeldMinor` and
  `projectedBalanceAtPaydayMinor`.
- **Known limitation (users with a savings account only):** contributions are declared
  (ADR 0023) and do not move money at the bank, so a contribution lowers the reserve
  without lowering the current balance. Step 9b makes "move money to a goal" a real
  transfer (protected by a second factor in a risky context). Single-account users are not
  affected: their savings stay in the account by design.
