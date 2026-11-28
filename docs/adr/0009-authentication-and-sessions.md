# ADR 0009: Authentication and sessions

- **Status:** Accepted
- **Date:** 2026-11-25

## Context

Authentication is the most attacked surface of the application and the foundation of
its adaptive security (requirement R4): the context engine must be able to shorten,
step up or revoke a session depending on risk. Passwords and session tokens must
survive a database leak, and the login route must resist brute force and enumeration.

## Decision

- **Password hashing:** Argon2id (OWASP parameters: 19 MiB, t=2, p=1) via `@node-rs/argon2`
  (prebuilt binaries, no install script, consistent with ADR 0005).
- **Password policy:** 12 to 128 characters, no composition rules (NIST SP 800-63B);
  constants shared with the client through `@kairos/shared`.
- **Sessions:** server-side, stored in MongoDB. The client receives a 256-bit random token;
  only its SHA-256 hash is stored. A TTL index deletes expired sessions. A new token is
  issued at each login (no session fixation). Logout deletes the session server-side.
- **Cookie:** `httpOnly`, `SameSite=Strict`, `Path=/api`, `Secure` in production.
- **Anti-enumeration:** identical response for unknown email and wrong password, and a
  dummy Argon2 verification so response times do not reveal whether an account exists
  (measured: about 104 ms vs 106 ms).
- **Brute force:** dedicated login rate limiter counting failed attempts only.
- **Input validation:** zod schemas on every body (first layer against NoSQL injection),
  combined with Mongoose `sanitizeFilter`; server-built operators use `mongoose.trusted()`.

## Alternatives considered

- **JWT access tokens:** stateless, but cannot be revoked before expiry, which conflicts
  with context-driven session revocation (R4).
- **Token in localStorage:** readable by JavaScript, so exposed to XSS.
- **bcrypt:** acceptable, but not memory-hard; Argon2id is OWASP's first recommendation.

## Consequences

- Each authenticated request costs one database lookup (acceptable at this scale).
- Registration still reveals whether an email is taken (409); mitigated by rate limiting.
  Fully hiding it would require email-based verification, out of scope.
- Per-IP login limiting can also block legitimate users sharing an attacker's IP
  (public Wi-Fi, carrier-grade NAT); per-account, risk-based decisions come with the
  context engine (Step 9).
- Sessions can be revoked or shortened instantly, enabling adaptive security.
- Atlas IP access list entries are temporary (one week) because the development IP is dynamic.
