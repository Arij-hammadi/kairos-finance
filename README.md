# Kairos

[![CI](https://github.com/Arij-hammadi/kairos-finance/actions/workflows/ci.yml/badge.svg)](https://github.com/Arij-hammadi/kairos-finance/actions/workflows/ci.yml)

> _Kairos_ (καιρός): Greek for "the right moment".

Kairos is a context-aware savings coach. It reads your bank data (with your consent), tells you
how much you can spend today, plans your savings goals and warns you when a habit puts a goal at
risk. It **speaks only when the context calls for it**, and **adds security only when the risk
calls for it**: a familiar sign-in goes straight through, an unusual one asks for a code, and in a
session that looks wrong the amounts are hidden.

![The Today page: how much you can spend each day until payday](docs/screenshots/today.png)

_Screenshots use the demo data of the simulated bank._

## What it does

| Area                    | What the user sees                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Today**               | How much can be spent each day until payday, after the coming bills and the money kept for the goals, with the path to payday.                               |
| **Goals**               | Savings goals with a monthly plan (comfortable, tight or unrealistic), a suggested date when a goal does not fit, and real transfers to the savings account. |
| **Spending limits**     | Limits the user accepted for a goal, compared with the spending of the current pay cycle.                                                                    |
| **Coach**               | Short, explained messages (_why am I seeing this?_), at most three at a time, silent at night and quieter for users who dismiss them.                        |
| **Accounts and income** | The linked accounts, the detected income and payday, and corrections for irregular incomes.                                                                  |
| **Security**            | Recent sign-ins with the reasons for their risk level, trusted devices, and two-step verification (TOTP).                                                    |

## How the context drives Kairos

Kairos builds one context per request from three parts, and adapts to it:

- **Security context:** device, network, location, time of day and failed attempts are scored by
  explainable rules; an Isolation Forest model can **only raise** that score
  ([ADR 0006](docs/adr/0006-hybrid-ai-for-context-reasoning.md)). The level (LOW, MEDIUM, HIGH)
  decides whether a sign-in goes through, asks for a code or is blocked
  ([ADR 0021](docs/adr/0021-adaptive-login-policy.md)), and the session is evaluated again on
  every request: a change of country hides the amounts and makes sensitive actions ask for a code,
  and a session cookie used from another device is revoked
  ([ADR 0026](docs/adr/0026-continuous-session-control-and-step-up.md)).
- **Financial context:** balances, payday, coming bills, goals and spending habits give the daily
  amount and the goal plans ([ADR 0024](docs/adr/0024-safe-to-spend-with-goals.md),
  [ADR 0032](docs/adr/0032-goal-planner-and-spending-advice.md)). A text model categorizes
  transactions and a second Isolation Forest flags unusual spending.
- **Receptivity:** the local hour and recent dismissals decide whether the coach speaks at all
  ([ADR 0025](docs/adr/0025-savings-coach-and-notification-arbiter.md)).

When the AI engine is down or slow, Kairos keeps working on rules alone.

| Requirement                       | Where it is met                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| R1 Non-intrusive                  | Friction only on risk; coach arbiter (quiet hours, at most three messages, snooze); income inferred, not asked |
| R2 Context modelling              | One context per request: security, finances, receptivity (`packages/shared`)                                   |
| R3 Context acquisition            | Request signals, login history, bank data through a consented connector                                        |
| R4 Adaptation and personalization | Adaptive login, step-up, masking, session lifetime; plans and advice from the user's own habits                |
| R5 Architecture and AI            | Services with clear roles, hybrid rules + AI, tests and CI, containers                                         |

## Screenshots

| Your goals                                | Planning a goal                                    |
| ----------------------------------------- | -------------------------------------------------- |
| ![Your goals](docs/screenshots/goals.png) | ![Planning a goal](docs/screenshots/plan-goal.png) |

| The coach                                | Accounts and income                                   |
| ---------------------------------------- | ----------------------------------------------------- |
| ![The coach](docs/screenshots/coach.png) | ![Accounts and income](docs/screenshots/accounts.png) |

| Security                                   | Demo panel: simulating a sign-in from Japan    |
| ------------------------------------------ | ---------------------------------------------- |
| ![Security](docs/screenshots/security.png) | ![Demo panel](docs/screenshots/demo-panel.png) |

In an unusual session, amounts are hidden until the context is trusted again:

![Today with the amounts hidden in an unusual session](docs/screenshots/masked.png)

## Architecture

```mermaid
flowchart LR
  browser[Browser] -->|one origin| web[apps/web<br/>Angular 22]
  web -->|/api, session cookie| api[apps/api<br/>Express 5 + context engine]
  api -->|X-Api-Key| bank[apps/mock-bank<br/>simulated open banking]
  api -->|X-Api-Key, 1.5 s timeout| ai[services/ai-engine<br/>FastAPI + scikit-learn]
  api --> db[(MongoDB Atlas)]
```

| Folder               | Role                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `apps/web`           | Angular 22 client: standalone components, signals, zoneless, lazy-loaded pages                |
| `apps/api`           | Express 5 API: authentication, context engine, risk rules, adaptation, goals, coach           |
| `apps/mock-bank`     | Simulated bank: reproducible customers, accounts and 180 days of transactions, transfers      |
| `packages/shared`    | TypeScript contracts shared by the client and the API                                         |
| `services/ai-engine` | Python service with three models: login anomalies, transaction categories, spending anomalies |
| `docs/adr`           | [Architecture Decision Records](docs/adr/README.md): why each choice was made                 |

The bank is simulated because real open-banking access needs a licensed provider
([ADR 0004](docs/adr/0004-simulated-bank-instead-of-real-open-banking.md)); the API talks to it
through a connector that a real provider could replace.

## Running Kairos

### Prerequisites

- A MongoDB Atlas cluster (the free tier is enough), with a database user and your IP address in
  the access list.
- Either **Docker Desktop** (option A), or **Node.js 24.22** (see `.nvmrc`) and
  **[uv](https://docs.astral.sh/uv/)** (option B).

### Secrets

Each service has a `.env.example` listing its variables. Copy each one to `.env` (never
committed) and fill it in. Generate each key with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

- `apps/api/.env`: `MONGODB_URI`, `TOTP_ENCRYPTION_KEY`, `MOCK_BANK_API_KEY`, `AI_ENGINE_API_KEY`
- `apps/mock-bank/.env`: the same `MOCK_BANK_API_KEY`
- `services/ai-engine/.env`: the same `AI_ENGINE_API_KEY`
- `.env` at the root (Docker only): the five variables of the root `.env.example`

### Option A: Docker

```bash
docker compose up --build -d
docker compose ps   # wait until the four services are healthy
```

Open <http://localhost:8080>. The API, the bank and the AI engine are not published: only nginx
is, on `127.0.0.1`. Stop with `docker compose down`
([ADR 0039](docs/adr/0039-containers-with-docker-compose.md)).

### Option B: development servers

```bash
npm ci --ignore-scripts
npm run build:shared
npm run train:ai          # trains the three models into services/ai-engine/models (not in Git)
```

Then, in four terminals:

```bash
npm run dev:ai     # AI engine     http://127.0.0.1:8000
npm run dev:bank   # mock bank     http://localhost:4000
npm run dev:api    # API           http://localhost:3000
npm run dev:web    # Angular       http://localhost:4200
```

Open <http://localhost:4200>, create an account, then link the demo bank from **Accounts**.

### Demo mode

With `DEMO_MODE=true` in `apps/api/.env` (development only: the API refuses to start with it in
production), a **Demo** button lets you pretend to sign in from Tunisia, France or Japan, or from
another device, and watch Kairos adapt ([ADR 0036](docs/adr/0036-demo-panel.md)). Set it back to
`false` after a presentation.

## Tests and continuous integration

```bash
npm run lint && npm run format:check
npm run typecheck:api && npm run typecheck:bank
npm run test:api    # 67 unit tests: risk, adaptation, payday, safe-to-spend, goals, coach
npm run test:web    # 20 Angular tests
npm run test:ai     # 37 tests of the AI engine
```

GitHub Actions runs all of them on every push, and builds the four Docker images
([ADR 0038](docs/adr/0038-unit-tests-and-continuous-integration.md)).

## Security

- **Passwords:** Argon2id. **Second factor:** TOTP, with secrets encrypted with AES-256-GCM.
- **Sessions:** random token in an `HttpOnly`, `SameSite=Strict` cookie, stored only as a SHA-256
  hash, with a lifetime that depends on the risk; re-evaluated on every request.
- **API:** Helmet headers, rate limits on all routes and on failed sign-ins, `zod` validation that
  rejects unknown fields, MongoDB query sanitizing.
- **Services:** the bank and the AI engine require an API key; the AI engine stores a checksum of
  each model and refuses a model that was changed.
- **Privacy:** the bank data is read on demand and never stored; the logs never record amounts,
  passwords, cookies or keys.
- **Supply chain:** exact versions in lock files, install scripts never run (`--ignore-scripts`),
  secrets never committed, trained models never in Git.
- **Containers:** non-root users, read-only file systems, no Linux capabilities, a strict
  Content Security Policy.

## Limitations and future work

- One bank connection per user: Kairos reads all its accounts (current and savings), but accounts
  held at several different banks cannot be linked together yet; that is future work.
- Behind a reverse proxy the API sees the proxy's address: a real deployment would trust exactly
  one proxy hop.
- The routes and the database code are covered by type checking and manual tests, not yet by
  integration tests.
