# ADR 0038: Unit tests and continuous integration

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The rules that make Kairos context-aware live in the API: the risk score, the login and
step-up decisions, the daily amount, the goal plans and the coach's arbitration. Only the
Angular client had tests, and nothing re-ran the checks after a push: a wrong weight or a
broken rule could reach the main branch unnoticed.

## Decision

- **Unit tests on the pure services** (`*.service.test.ts` next to each service): risk
  features and rules, hybrid combination (the AI only raises the risk), session drift, login
  and step-up decisions, payday and bills detection, safe-to-spend, goal planning, spending
  advice, spending limits, income corrections and the coach's arbiter. These functions have
  no I/O, so the tests need no database, bank or AI model.
- **Node's built-in test runner** (`node:test`, run through `tsx`): no new dependency. The
  test files are type-checked with the API (`tsc --noEmit`), since `tsx` does not check
  types. Dates are built in local time like the services, so the tests pass in any time zone.
- **GitHub Actions** (`.github/workflows/ci.yml`) on every push to `main` and every pull
  request, in two parallel jobs:
  - Node: `npm ci --ignore-scripts`, shared types build, ESLint, Prettier, API and mock bank
    type checks, API and Angular tests, Angular production build.
  - Python: `uv sync --locked`, Ruff (lint and format) and pytest; the tests train small
    models themselves, so no trained model is needed.
- **Least privilege:** read-only `GITHUB_TOKEN`, checkout without persisted credentials, no
  repository secret, Node version from `.nvmrc`, dependencies only from the lock files.

## Alternatives considered

- **Vitest or Jest for the API:** one more dependency for what `node:test` already does.
- **Integration tests with an in-memory MongoDB:** closer to production, but they download a
  database binary at install time (install scripts). Kept for later work.

## Consequences

- The routes, middleware and database code are not covered by unit tests; they are checked
  by type checking and by manual tests (demo panel).
- A red check on GitHub shows which command failed; the same command can be run locally.
