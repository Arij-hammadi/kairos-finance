# ADR 0003: Runtime and framework versions

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

The initial plan targeted Angular 20. In November 2026, Angular 20 reaches the end of
its long-term support, meaning no more security patches. For a security-oriented
project, shipping on an unsupported framework is a weakness. Angular moved to a yearly
major release cycle; Angular 23 is planned for June 2027.

## Decision

| Component  | Version          | Reason                                                           |
| ---------- | ---------------- | ---------------------------------------------------------------- |
| Node.js    | 24 LTS (24.22.3) | LTS until April 2028; within Angular 22's supported range        |
| Angular    | 22               | Latest major, supported until June 2028                          |
| TypeScript | 6.0.x            | Required by Angular 22; pinned once at the root for all packages |
| Python     | 3.12             | Broad prebuilt wheel support for scientific libraries            |

Versions are enforced by `.nvmrc`, the `engines` field and `engine-strict=true` in `.npmrc`.

## Alternatives considered

- **Angular 20:** matches the original brief but loses security support during the project.
- **Node 26:** newer LTS line, but Node 24 has broader ecosystem compatibility and
  already outlives the project.

## Consequences

- All tooling receives security updates for the whole project lifetime.
- The deviation from the original Angular 20 brief is documented here.
