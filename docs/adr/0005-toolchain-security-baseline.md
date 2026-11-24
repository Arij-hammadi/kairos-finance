# ADR 0005: Toolchain security baseline

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

Kairos is a security-oriented project. Attacks increasingly target the development
toolchain itself (compromised dependencies, malicious install scripts, leaked secrets,
forged commits), not only the running application.

## Decision

| Measure                                                                           | Threat mitigated                    |
| --------------------------------------------------------------------------------- | ----------------------------------- |
| Commits signed with an SSH key, shown as "Verified" on GitHub                     | Commit impersonation                |
| GitHub `noreply` address as commit email                                          | Personal email harvesting           |
| Repository private until a full-history secret scan (gitleaks) before publication | Accidental secret disclosure        |
| `.env*` ignored by Git; only `.env.example` committed                             | Credential leaks                    |
| `save-exact=true` and a committed `package-lock.json`                             | Silent malicious dependency updates |
| npm install scripts blocked unless explicitly approved                            | Code execution at install time      |
| `npx --no` in Git hooks (never download tools on the fly)                         | Unpinned tool execution             |
| `engine-strict=true`                                                              | Inconsistent, unsupported runtimes  |
| Git hooks (lint, format, Conventional Commits), duplicated in CI                  | Unreviewed low-quality changes      |
| PowerShell execution policy `RemoteSigned`, scoped to the current user            | Running unsigned downloaded scripts |

## Alternatives considered

- **Default settings everywhere:** faster setup, but leaves each threat above unaddressed.

## Consequences

- Some friction: approving install scripts, signing commits, passing hooks.
- A documented, defensible security posture for the development process itself.
