# ADR 0002: Monorepo with npm workspaces

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

Kairos is made of several parts: an Angular client, an Express API (with the Context
Engine), a simulated bank API, and a Python AI service. The client and the API must
agree on the same data contracts (notably the context model, requirement R2).
The project must be easy to clone, run and grade.

## Decision

All parts live in a single Git repository:

- `apps/*` and `packages/*` are **npm workspaces** (one `node_modules`, one lockfile).
- `packages/shared` holds TypeScript contracts shared by the API and the client, and is
  compiled to `dist/` so both consume it as a regular package.
- `services/ai-engine` (Python) sits outside npm workspaces.

## Alternatives considered

- **One repository per service:** strong isolation, but four histories to synchronize,
  duplicated tooling and CI, and contracts that drift apart.
- **Nx or Turborepo:** powerful build orchestration, but unnecessary complexity at this
  scale; npm workspaces are built into npm.

## Consequences

- One clone, one install, one CI pipeline, one `docker compose up`.
- A change to a shared contract is type-checked against every consumer.
- `packages/shared` must be rebuilt after each change (`npm run build:shared`).
