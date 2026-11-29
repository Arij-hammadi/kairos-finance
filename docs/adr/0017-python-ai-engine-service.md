# ADR 0017: Python AI engine service

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The hybrid AI approach (ADR 0006) relies on scikit-learn models (Isolation Forest,
TF-IDF + linear classifier), which have no mature JavaScript equivalent. The models must be
served to the Kairos API without being exposed to browsers, and the Python side must meet
the same reproducibility and security standards as the Node workspaces.

## Decision

- **Separate internal service** `services/ai-engine` (FastAPI), outside the npm workspaces,
  called only by the Kairos API over HTTP.
- **Toolchain:** uv manages the Python version, the virtual environment and a lockfile with
  hashes (`uv.lock`, committed; CI installs with `uv sync --locked`). Python is pinned to
  **3.14** (`.python-version`): the highest version supported by scikit-learn 1.9, while
  uv's default has moved to 3.15.
- **Configuration:** pydantic-settings with the `AI_ENGINE_` prefix, validated at startup
  (fail fast); the API key is a required `SecretStr` of at least 32 characters; validation
  reports list variable names and reasons, never values.
- **Exposure and authentication:** listens on `127.0.0.1` by default; every `/v1` route
  requires `X-Api-Key`, compared as SHA-256 digests in constant time; `/health` is public
  and reveals nothing; `/docs` and the OpenAPI schema are disabled in production; no
  `server` header; forwarded headers are not trusted.
- **Consistent errors:** `{"error": {"code", "message"}}`, as in the Kairos API; validation
  errors never echo the rejected input.
- **Quality gates:** ruff (lint including the bandit security rules, and formatting) and
  pytest, run from the root (`lint:ai`, `test:ai`) and on staged `.py` files by lint-staged.

## Alternatives considered

- **pip + requirements.txt:** universal, but no lockfile with hashes by default and no
  Python version management.
- **Poetry or conda:** heavier, slower, and conda adds a second package ecosystem.
- **Models inside the Node API (ONNX export):** a single runtime, but training still needs
  Python and the conversion adds a fragile step.
- **Exposing the AI service to the browser:** rejected; scores are security decisions and
  must only be consumed server-side.

## Consequences

- A fourth process to run in development (`npm run dev:ai`) and to containerize (Step 14).
- Contributors need uv installed; uv installs the right Python by itself.
- The API must handle the AI service being unavailable (Step 8e: rules-only fallback).
