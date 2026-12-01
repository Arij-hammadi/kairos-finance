# ADR 0028: Web client, session handling and context signals

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The API is complete enough to be used by people (Steps 9 and 10). The Angular client must
authenticate with the existing session cookie (ADR 0009), provide the context signals the
API expects (ADR 0014), and react when the API changes its mind about a session (adaptive
login, ADR 0021; revocation, ADR 0026), without weakening any of these protections.

## Decision

- **Same origin:** in development the Angular dev server proxies `/api` to the API
  (`proxy.conf.json`); in production one origin will serve both (Step 14). The session
  cookie stays `HttpOnly`, `SameSite=Strict`, path `/api`, and the API needs no CORS.
- **No token in JavaScript:** the client never sees the session token. It learns whether
  it is signed in only by asking `GET /api/auth/me`; route guards are a convenience, the
  API remains the only enforcement point.
- **Context signals:** an HTTP interceptor adds `X-Client-Device` (a random UUID v4 kept in
  `localStorage`, not a fingerprint) and `X-Client-Timezone` (from `Intl`) to calls to
  `/api/` only, never to other hosts.
- **Adaptive sign-in:** the login form handles both outcomes of `LoginResponse`; when the
  context requires it, a second step asks for the authenticator code.
- **Session loss:** a second interceptor turns any unexpected `401` into a return to the
  sign-in page, with a message that explains a revocation (`session_revoked`).
- **Strict compilation:** TypeScript `strict` and Angular `strictTemplates` are enabled;
  API contracts are imported from `@kairos/shared` (types only, plus the password policy).

## Alternatives considered

- **Token in `localStorage` with an `Authorization` header:** readable by any injected
  script (XSS) and impossible to revoke on the client side; rejected.
- **CORS with credentials between two origins:** more configuration and a weaker
  `SameSite` policy, for no benefit in this project.
- **Browser fingerprinting as the device identifier:** more stable, but intrusive (R1) and
  opaque to the user; a random identifier that clearing site data resets is preferred.

## Consequences

- Clearing site data creates a new device: the next sign-in is evaluated as a new device
  (possibly with a second factor), and an open session is revoked on its next request.
- Behind the dev proxy the API sees `127.0.0.1` as the client IP; location scenarios are
  simulated with `X-Demo-Ip` from the demo panel (Step 12).
