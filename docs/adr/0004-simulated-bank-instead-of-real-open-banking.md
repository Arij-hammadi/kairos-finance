# ADR 0004: Simulated bank instead of real open banking

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

Kairos needs transaction histories (income, expenses, subscriptions, balances) to build
the financial context. Connecting real bank accounts requires a licensed open-banking
provider, is not realistically available for Tunisian banks within the project
timeline, and would mean storing real financial data in a student project.
The demo must also be reproducible, including suspicious transactions.

## Decision

- Build `apps/mock-bank`, a small service exposing an open-banking-style API with
  generated, realistic data, plus an endpoint to inject a fraudulent transaction on demand.
- Support CSV statement import as a second data source.
- Access bank data only through a `BankConnector` interface in the API, so a real
  provider could replace the mock without changing the rest of the system.

## Alternatives considered

- **Real open-banking provider:** realistic, but licensing, availability and data
  protection risks are out of scope for an academic project.
- **CSV import only:** simple, but cannot simulate live transactions during the demo.

## Consequences

- No real personal financial data is ever processed (privacy by design).
- Demo scenarios (normal spending, fraud) are reproducible on demand.
- The `BankConnector` abstraction keeps the design open to a real provider.
