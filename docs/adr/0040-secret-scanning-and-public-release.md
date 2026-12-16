# ADR 0040: Secret scanning and public release

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The repository was private during development. Publishing it publishes its whole history: a
secret committed once, even if a later commit removed it, would be readable by anyone, and
public repositories are scanned for secrets by bots within minutes.

## Decision

- **Before publishing:** the whole history is scanned with gitleaks (v8.30.1, in its official
  container, with `--redact` so findings never print a secret), and Git confirms that no `.env`
  file and no trained model was ever committed. The repository becomes public only if both are
  clean. The first scan covered 115 commits and found no leak.
- **After publishing:** a CI job scans the full history (`fetch-depth: 0`) on every push and
  fails if a secret appears; GitHub secret scanning and push protection are turned on.
- **Version 1.0.0:** the root package is versioned 1.0.0 and the release is marked by the Git
  tag `v1.0.0`.

## Alternatives considered

- **gitleaks-action:** an extra action to trust; running the official container gives the same
  scan with one pinned version.
- **Rewriting the history after a leak:** a secret that was public must be changed anyway, so
  rotating it comes first; rewriting history is only a clean-up.

## Consequences

- A commit that adds a secret turns CI red; the secret must then be rotated, not only removed.
- Secrets stay in `.env` files that are never committed (ADR 0007).
