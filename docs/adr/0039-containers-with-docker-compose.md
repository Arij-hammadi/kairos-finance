# ADR 0039: Containers with Docker Compose

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Running Kairos needed four terminals (Angular, API, mock bank, AI engine), Node, npm and uv
on the machine, and the right variables in four .env files. The project needs a way to start
the whole application with one command, close to how it would run in production.

## Decision

- **One image per service**, each built in two stages: the build stage has the compilers and
  dev tools, the final image only the production dependencies and the compiled code.
  - API and mock bank: `node:24-slim`, `npm ci --omit=dev --ignore-scripts`, user `node`.
  - Web: Angular built with Node, then served by `nginx-unprivileged` (no Node, not root).
    nginx forwards `/api/` to the API, so the browser sees one origin and the session
    cookie stays `SameSite=Strict`. It sends a strict CSP; Angular's critical CSS inlining
    is turned off because it adds an inline script that this CSP would block.
  - AI engine: `uv sync --locked --no-dev`; the three models are trained during the build
    from synthetic data, so they are in the image but still never in Git (ADR 0018).
- **Download caches:** BuildKit cache mounts keep the npm and uv downloads on the build
  machine between builds and between images (never in an image), and uv waits up to five
  minutes per download, so the build also works on a slow network.
- **`compose.yaml`** starts the four containers in order (health checks) and gives each one
  only the variables it needs. Secrets come from a root `.env` that is never committed;
  a missing secret stops compose before anything starts. MongoDB stays on Atlas.
- **Hardening:** read-only file systems (only `/tmp` is writable, in memory), all Linux
  capabilities dropped, no privilege escalation, non-root users, and a single published
  port, bound to `127.0.0.1:8080`: the API, the bank and the AI engine are reachable only
  from the compose network. `.dockerignore` files keep `.env` files and keys out of images.
- **CI** builds the four images on every push (they are never pushed to a registry).

## Alternatives considered

- **A MongoDB container instead of Atlas:** fully offline, but a second database to keep in
  sync with the one used in development; Atlas stays the single database.
- **Alpine images for Node:** smaller, but native modules (Argon2, esbuild) are better
  supported on Debian (`slim`).

## Consequences

- In containers the API runs in production mode: secure cookies, JSON logs, and no demo
  mode (forbidden in production by the configuration). Demos use `npm run dev:*`.
- Behind nginx the API sees the proxy's address, not the browser's: the network location
  signals are unknown locally. A real deployment would trust exactly one proxy hop.
- The mock bank regenerates the same data from each customer's seed, but goal transfers
  made before a restart are lost (as in development).
