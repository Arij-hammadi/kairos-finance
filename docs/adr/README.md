# Architecture Decision Records

This folder records the significant architectural decisions of Kairos.
Format: Context, Decision, Alternatives considered, Consequences (see [ADR 0001](0001-record-architecture-decisions.md)).

| ADR                                                               | Title                                                            | Status   | Requirement |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- | -------- | ----------- |
| [0001](0001-record-architecture-decisions.md)                     | Record architecture decisions                                    | Accepted | R5          |
| [0002](0002-monorepo-with-npm-workspaces.md)                      | Monorepo with npm workspaces                                     | Accepted | R5          |
| [0003](0003-runtime-and-framework-versions.md)                    | Runtime and framework versions                                   | Accepted | R5          |
| [0004](0004-simulated-bank-instead-of-real-open-banking.md)       | Simulated bank instead of real open banking                      | Accepted | R1, R3      |
| [0005](0005-toolchain-security-baseline.md)                       | Toolchain security baseline                                      | Accepted | R5          |
| [0006](0006-hybrid-ai-for-context-reasoning.md)                   | Hybrid AI for context reasoning                                  | Accepted | R3, R4, R5  |
| [0007](0007-configuration-and-database-access.md)                 | Configuration and database access                                | Accepted | R3, R5      |
| [0008](0008-api-hardening-baseline.md)                            | API hardening baseline                                           | Accepted | R5          |
| [0009](0009-authentication-and-sessions.md)                       | Authentication and sessions                                      | Accepted | R1, R4, R5  |
| [0010](0010-totp-second-factor.md)                                | TOTP second factor with encrypted secrets                        | Accepted | R1, R4, R5  |
| [0011](0011-mock-bank-design.md)                                  | Mock bank design                                                 | Accepted | R2, R3      |
| [0012](0012-built-in-authentication-instead-of-external-idp.md)   | Built-in authentication instead of an external identity provider | Accepted | R4, R5      |
| [0013](0013-bank-connector-and-financial-context.md)              | Bank connector and financial context                             | Accepted | R2, R3      |
| [0014](0014-security-signal-acquisition.md)                       | Security signal acquisition                                      | Accepted | R2, R3      |
| [0015](0015-login-history-and-rule-based-risk.md)                 | Login history and rule-based risk                                | Accepted | R2, R3, R4  |
| [0016](0016-unified-context-and-continuous-session-evaluation.md) | Unified context and continuous session evaluation                | Accepted | R1, R2, R3  |
| [0017](0017-python-ai-engine-service.md)                          | Python AI engine service                                         | Accepted | R5          |
| [0018](0018-login-anomaly-model.md)                               | Login anomaly model                                              | Accepted | R3, R5      |
| [0019](0019-transaction-categorizer.md)                           | Transaction categorizer                                          | Accepted | R3, R5      |
| [0020](0020-spending-anomaly-model.md)                            | Spending anomaly model                                           | Accepted | R3, R5      |
| [0021](0021-adaptive-login-policy.md)                             | Adaptive login policy                                            | Accepted | R1, R4      |
| [0022](0022-transaction-insights.md)                              | Transaction insights                                             | Accepted | R2, R3, R5  |
| [0023](0023-savings-goals.md)                                     | Savings goals                                                    | Accepted | R1, R3, R4  |
| [0024](0024-safe-to-spend-with-goals.md)                          | Safe-to-spend with goals                                         | Accepted | R2, R3, R4  |
| [0025](0025-savings-coach-and-notification-arbiter.md)            | Savings coach and notification arbiter                           | Accepted | R1, R4      |
| [0026](0026-continuous-session-control-and-step-up.md)            | Continuous session control and step-up                           | Accepted | R4, R5      |
| [0027](0027-real-transfers-for-goal-contributions.md)             | Real transfers for goal contributions                            | Accepted | R3, R4, R5  |
| [0028](0028-web-client-session-and-context-signals.md)            | Web client, session handling and context signals                 | Accepted | R1, R3, R5  |
| [0029](0029-dashboard-and-privacy-screen.md)                      | Dashboard and privacy screen                                     | Accepted | R1, R2, R4  |
| [0030](0030-security-page-and-step-up-dialog.md)                  | Security page and step-up dialog                                 | Accepted | R1, R4, R5  |
| [0031](0031-side-menu-and-accounts-page.md)                       | Side menu and accounts page                                      | Accepted | R1, R4      |
| [0032](0032-goal-planner-and-spending-advice.md)                  | Goal planner and spending advice                                 | Accepted | R2, R3, R4  |
| [0033](0033-goal-tracking-and-spending-limits.md)                 | Goal tracking and spending limits                                | Accepted | R1, R2, R4  |
| [0034](0034-coach-grouping-and-password-change.md)                | Grouped limit warnings and password change                       | Accepted | R1, R4, R5  |
| [0035](0035-path-to-payday-on-today.md)                           | Path to payday on the Today card                                 | Accepted | R1, R2      |
| [0036](0036-demo-panel.md)                                        | Demo panel                                                       | Accepted | R2, R3, R4  |
| [0037](0037-income-transparency-and-corrections.md)               | Income transparency and corrections                              | Accepted | R1, R2, R4  |
| [0038](0038-unit-tests-and-continuous-integration.md)             | Unit tests and continuous integration                            | Accepted | R4, R5      |
| [0039](0039-containers-with-docker-compose.md)                    | Containers with Docker Compose                                   | Accepted | R5          |
| [0040](0040-secret-scanning-and-public-release.md)                | Secret scanning and public release                               | Accepted | R5          |

## Adding a decision

1. Copy the structure of an existing ADR into `NNNN-short-title.md` (next number).
2. Set the status to **Proposed** or **Accepted**.
3. Add a row to the table above.
4. Never rewrite an accepted ADR: supersede it with a new one.
