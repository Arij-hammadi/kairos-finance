# ADR 0011: Mock bank design

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

ADR 0004 replaced real open banking with a simulated bank. That bank must provide
realistic, stable transaction histories (for the financial context and the AI models),
allow suspicious transactions to be injected live for the demo, and behave like an
external system protected by credentials.

## Decision

- **Separate service** (`apps/mock-bank`, port 4000) sharing only the data contracts
  (`@kairos/shared`) with the API, like a real third-party bank.
- **Money as integers** in minor units (millimes, 1 TND = 1000) to avoid floating-point errors.
- **Deterministic generation:** the customer profile is seeded by the customer ID, and each
  day's transactions by the customer ID and the date, so history never changes as time
  passes. Seeded PRNG (mulberry32) for simulation only; secrets always use `node:crypto`.
- **Realistic Tunisian statement labels** (CB, PRLV, VIR prefixes), salary on the 25th,
  monthly bills and subscriptions, daily purchases, ATM withdrawals.
- **Ground-truth categories stay internal:** the API returns raw labels only;
  categorization is Kairos's job (Step 8).
- **API key** in `X-Api-Key`, compared in constant time (`timingSafeEqual` on SHA-256
  digests); redacted from logs. `/health` is public for container healthchecks.
- **Demo injection** (`fraud` preset or `custom`) is strictly validated and only exists
  when `MOCK_BANK_SIMULATION_ENABLED=true` (otherwise the route returns 404).
- **Fictitious IBANs** only: no real banking data anywhere.

## Alternatives considered

- **Static JSON fixtures:** simple, but dates go stale and volume is limited.
- **Mock bank storing data in MongoDB:** persistent, but couples the "external" bank to
  Kairos's database and adds setup; deterministic generation needs no storage.
- **OAuth 2 client credentials + mTLS:** realistic for open banking, but out of scope.

## Consequences

- Any customer ID yields a complete, reproducible history: no seeding step needed.
- Injected transactions are kept in memory and disappear when the service restarts
  (verified during testing).
- Labels are fixed templates: a production categorizer would face more varied text.
