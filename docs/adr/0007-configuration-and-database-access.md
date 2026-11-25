# ADR 0007: Configuration and database access

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

The API needs a MongoDB Atlas database. Its connection string contains a password,
the most sensitive secret of the project. A misconfigured or leaked secret would expose
all user data. Configuration errors must be detected immediately, not at runtime.

## Decision

- **Database:** MongoDB Atlas Free cluster `kairos-dev`, in an EU region (data residency, GDPR).
- **Least privilege:** the API uses a dedicated user `kairos_api_dev` with `readWrite`
  on the `kairos_dev` database only (not `readWriteAnyDatabase`, not Atlas admin).
- **Network filtering:** the Atlas IP access list allows only known addresses; `0.0.0.0/0` is forbidden.
- **Account protection:** MFA enabled on the Atlas account.
- **Secrets:** configuration comes from environment variables (Twelve-Factor "Config").
  `apps/api/.env` holds local secrets and is ignored by Git; `apps/api/.env.example`
  documents the variables. Node's built-in `process.loadEnvFile` replaces `dotenv`.
- **Fail fast:** all variables are validated with zod at startup; on error the API
  refuses to start and reports variable names, never values.
- **Injection protection:** Mongoose `sanitizeFilter` neutralizes MongoDB operators in
  query filters built from user input (NoSQL injection).
- **Startup order:** the API connects to the database before accepting requests and
  closes the connection on graceful shutdown.

## Alternatives considered

- **Local MongoDB in Docker only:** no network exposure, but does not meet the
  project requirement to use MongoDB Atlas.
- **Atlas admin user for convenience:** simpler setup, but a leaked password would
  compromise the whole cluster.

## Consequences

- A leaked API password is limited to one database and to allow-listed networks.
- A changing home IP address requires updating the Atlas access list.
