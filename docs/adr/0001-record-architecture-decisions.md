# ADR 0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

Kairos is an academic project that must justify its architecture (requirement R5).
Technical decisions are made progressively over several weeks and are easy to forget,
which makes them hard to explain and defend later.

## Decision

We record every significant architectural decision as an Architecture Decision Record
(ADR), following Michael Nygard's format: Context, Decision, Alternatives considered,
Consequences.

- ADRs live in `docs/adr/`, are numbered sequentially (`NNNN-short-title.md`) and are
  listed in `docs/adr/README.md`.
- An accepted ADR is never rewritten. A changed decision is recorded in a new ADR that
  marks the previous one as **Superseded**.

## Alternatives considered

- **No documentation:** fastest, but decisions become impossible to justify later.
- **A single design document:** harder to keep current; mixes decisions made at different times.

## Consequences

- The architecture section of the report can be written directly from the ADRs.
- Adds a few minutes of writing per significant decision.
