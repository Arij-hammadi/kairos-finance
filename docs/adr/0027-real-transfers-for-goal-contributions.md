# ADR 0027: Real transfers for goal contributions

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Goal contributions were declarations (ADR 0023). For users with a savings account, a
contribution lowered the goals reserve without lowering the current balance, so the daily
safe-to-spend amount rose artificially (known limitation of ADR 0024). Moving money is also
the most sensitive action of the application.

## Decision

- **Two modes, chosen from the bank's account list:** with a savings account, a
  contribution is a real internal transfer (current to savings; savings to current for a
  withdrawal); without one, or without a bank, it stays an envelope in the current account
  (ADR 0024). The mode and the bank's transfer reference are stored with each contribution
  (audit trail) and returned to the client.
- **Mock bank transfer API** (`POST /v1/customers/{id}/transfers`), always available and
  protected by the API key: both accounts must belong to the customer, the balance must
  cover the amount, unknown fields are rejected, the reference is restricted to safe
  characters. Debit and credit share the same instant and amount, so they are recognized as
  an internal transfer (not spending).
- **Idempotency:** each transfer carries an `Idempotency-Key`; a retry with the same key
  returns the first result instead of moving the money twice, and a reused key with a
  different transfer is refused.
- **Order of operations:** check the goal, move the money, then record it atomically. A
  bank refusal or outage records nothing. If the record fails after the transfer (a
  concurrent request), a compensating transfer gives the money back, and a failure of that
  compensation is logged as an error.
- **Protection:** contributions stay behind the sensitive-action guard (ADR 0026).
- The bank statement reference contains part of the goal identifier, never its name.

## Alternatives considered

- **Recording first, transferring after:** a bank refusal would leave savings recorded that
  were never moved.
- **A distributed transaction between the bank and the database:** not available with an
  external bank API; check, act, record and compensate is the usual pattern.
- **Separate savings sub-accounts per goal at the bank:** closer to some banking apps, but
  not offered by most banks; one savings account plus Kairos's records is more general.

## Consequences

- Safe-to-spend stays stable when money is set aside: the balance and the reserve move
  together (the limitation of ADR 0024 is resolved).
- The mock bank keeps transfers in memory, like simulated events: they are lost when it
  restarts, while the goals keep their recorded savings. A real bank keeps them.
