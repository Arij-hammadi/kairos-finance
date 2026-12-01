# ADR 0022: Transaction insights

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The savings coach (Step 10) needs to understand each transaction: what it is, whether it is
a fixed cost, and whether it is unusual. The financial context (ADR 0013) already detects
payday, recurring bills and internal transfers; the AI engine provides a categorizer
(ADR 0019) and a spending anomaly model (ADR 0020), not yet used by the API.

## Decision

- **Hybrid categorization**, like the login risk (ADR 0006): deterministic rules for certain
  facts (ATM withdrawal = cash, transfer between the user's own accounts = savings), the AI
  categorizer for the meaning of statement labels. Each transaction records who decided
  (`rule`, `ai` or `none`) and the AI confidence.
- **Abstention over guessing:** when the AI is unavailable or below its confidence
  threshold, the category is null. A wrong category would mislead the coach.
- **Untrusted AI answers:** responses are validated against the shared category list; an
  unknown category rejects the whole answer and the rules decide alone.
- **Fixed vs variable spending:** payments to detected recurring bills are flagged as
  fixed costs and excluded from category comparisons.
- **Rolling comparison:** variable spending of the last 30 days is compared with the average
  of the 3 previous 30-day periods (the 120-day analysis window), not with calendar months.
- Results are computed on demand and never stored; responses are `Cache-Control: no-store`.

## Alternatives considered

- **AI only:** ATM withdrawals and internal transfers are certain from the structure of the
  data; asking a model would only add errors.
- **Calendar month comparison:** almost empty at the start of each month.
- **Including bills in the comparison:** a monthly bill falls 0, 1 or 2 times in a 30-day
  window, creating false spikes (observed: rent at twice its usual level).
- **Storing categorized transactions:** a cache to invalidate and more personal data at
  rest; categorization is fast enough to run on each request.

## Consequences

- Endpoints `GET /api/finance/transactions` and `GET /api/finance/spending`.
- The coach (Steps 10b to 10d) builds on categories, fixed costs and anomalies.
- Unknown merchants may stay uncategorized (43.5% accuracy on unseen merchants, ADR 0019);
  user corrections could be added later.
