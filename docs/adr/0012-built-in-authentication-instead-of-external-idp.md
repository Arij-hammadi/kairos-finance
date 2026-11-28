# ADR 0012: Built-in authentication instead of an external identity provider

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Production systems usually delegate identity to a dedicated identity provider (IdP) such
as Keycloak, which offers OIDC, SSO, TOTP, administration and auditing out of the box,
and supports step-up authentication through OIDC `acr_values`. Kairos is a context-aware
application whose core requirement is that the context, not a static rule, decides when
security is tightened (R3, R4), including after login (session drift, revocation).

## Decision

Authentication is implemented inside the API (ADR 0009, ADR 0010) rather than delegated
to an external IdP:

- The decision to require a second factor lives in a single, explainable place that the
  context engine controls, with access to every signal (device, network, time, AI risk
  score, financial context).
- Sessions are server-side, so the context engine can shorten or revoke them instantly.
- The implementation follows established standards and guidance (Argon2id, RFC 6238
  TOTP, OWASP recommendations) rather than inventing new mechanisms.

## Alternatives considered

- **Keycloak (OIDC) with step-up via `acr_values`:** mature and industry-standard. Rejected
  for this project because the adaptation logic would be split between Keycloak flows and
  the context engine, session revocation would require the IdP admin API, and it adds a
  Java service, realm configuration and OIDC token handling in the client.
- **Hosted IdP (e.g. Auth0):** same trade-offs, plus an external dependency and account.

## Consequences

- Full control and explainability of context-driven security decisions.
- Kairos must maintain security-sensitive code itself (mitigated by standard algorithms,
  security tests and documented decisions).
- Missing features compared with an IdP: password reset, recovery codes, SSO, admin console.
- Migration path: because the adaptation decision is isolated, Kairos could become an OIDC
  client of Keycloak and request higher assurance via `acr_values` when the context engine
  detects risk, without changing the context engine itself.
