# ADR 0036: Demo panel

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Kairos adapts to the context of each request (ADR 0014, 0016, 0026), but in a presentation
everything happens on one laptop, in one country, on one browser: the adaptation cannot be
seen. The API already accepts a simulated client IP (`X-Demo-Ip`) when `DEMO_MODE=true`, a
setting the configuration refuses in production.

## Decision

- **`GET /api/demo`** says whether demo mode is on and, only then, what the API perceives about
  the caller's own request (masked IP, country, time zone, mismatch). It is public so that the
  sign-in page can use it; with demo mode off it returns `{ enabled: false, signals: null }`.
- **A demo panel in the web app**, shown only when the API answers `enabled: true`. The presenter
  picks a place (real network, Tunisia, France, Japan: real public IPs geolocated by the API) and
  can pretend to be another device. `DemoService` holds the choice in memory only: reloading the
  page always returns to reality.
- **The interceptor applies it to every API call** (`X-Demo-Ip`, and a second device ID instead
  of the real one), so every page, the sign-in included, reacts as it would for a real visitor.
- **Visible when on:** the Demo button turns jasmine while a simulated context is in use.

## Alternatives considered

- **A VPN or a second computer:** real, but slow and unreliable during a presentation.
- **Changing the risk directly (a "risk" slider):** would show the outcome without the cause;
  simulating the signals exercises the real pipeline (signals → risk → decision).

## Consequences

- Demo mode must stay off outside presentations; the configuration schema already makes it
  impossible in production.
- The three scenarios to show are listed in the panel: session drift (Tunisia → France),
  stolen cookie (another device), risky sign-in (Japan and another device).
