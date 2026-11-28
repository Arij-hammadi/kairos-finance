# ADR 0013: Bank connector and financial context

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

The financial part of the context (R2) must be derived from raw bank transactions (R3):
payday, recurring bills, spending compared with habits, budget pressure. The bank is a
third-party system that may be slow, unavailable or return unexpected data.

## Decision

- **`BankConnector` interface** with an HTTP implementation; services receive the
  connector as a parameter (dependency injection, testable without a bank).
- **Untrusted third-party responses:** every response is validated with zod, with size
  limits; a 5-second timeout; failures map to safe errors (`502 bank_unavailable`,
  `502 bank_invalid_response`) without technical details (OWASP API10, unsafe consumption).
- **Expected vs unexpected failures in logs:** known server-side failures (`HttpError`, e.g.
  bank unavailable) are logged as warnings without stack traces; unknown errors are logged
  as errors with full stack traces, so real bugs stand out during incidents.
- **Simulated consent:** linking creates a random, unguessable customer reference stored on
  the user; the bank is contacted before saving; unlinking forgets the reference.
- **Explainable heuristics** as pure functions over a 120-day window:
  - internal transfers excluded (matching debit and credit at the same instant);
  - payday: income of at least 500 TND from the same payer in at least 2 months;
  - recurring bills: same payee in at least 2 months, at most about once a month,
    80 % of payments within +/- 3 days of the usual day;
  - budget pressure: month-to-date spending vs the average of the previous 3 months at the
    same point of the month (HIGH above 115 % or when the balance or daily allowance is
    exhausted; MEDIUM above 90 %);
  - safe to spend per day: (balance - bills due before payday) / days to payday.
- Dates are handled as local calendar dates to avoid time zone shifts (observed bug with
  `toISOString`, fixed).

## Alternatives considered

- **Calling the bank directly from routes:** couples the API to one provider and blocks testing.
- **Machine learning for bills and payday:** unnecessary for regular patterns; explainable
  rules are easier to verify. ML is reserved for categorization and anomalies (Step 8).
- **Caching bank data in MongoDB:** faster, but duplicates financial data; not needed yet.

## Consequences

- The financial context is recomputed on demand (one bank round trip per request).
- Heuristics assume monthly patterns; irregular incomes yield `daysToPayday: null`.
- Pressure levels saturate: an overdrawn user stays at HIGH whatever happens next, so
  finer-grained signals (month-to-date spending) are kept alongside the level.
- A bank outage degrades only financial features; authentication keeps working.
