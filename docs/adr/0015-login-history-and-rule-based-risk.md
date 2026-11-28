# ADR 0015: Login history and rule-based risk

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Individual signals (ADR 0014) say little on their own: a new device may just be a new
phone. Context becomes meaningful when compared with the user's history (R3). The result
must be explainable to the user and usable by the adaptation engine (R4), while keeping
personal data to a minimum.

## Decision

- **Login history:** every attempt is stored as a login event with its outcome
  (`failed_password`, `mfa_challenged`, `mfa_failed`, `succeeded`), rounded geolocation,
  hashed device, browser/OS families, local hour, the full feature snapshot, the risk score
  and its reasons. **No raw IP is stored.** Events expire after **90 days** (TTL index).
- **Known devices** are registered **only after a fully successful authentication**
  (including the second factor when requested): a password alone never makes a device trusted.
- **Features:** history size, new device, new country, distance and speed from the last
  successful login, impossible travel (>= 500 km and > 900 km/h), deviation from usual
  login hours (circular, needs >= 3 logins), failed attempts in the last hour, anonymizing
  network blocklist, time zone mismatch.
- **Declarative, weighted rules** (single table): blocklist 0.6, impossible travel 0.6,
  new country 0.3, new device 0.25, no history 0.2, >= 3 failures 0.2, time zone mismatch
  0.15, unusual hour 0.15. Score capped at 1; LOW < 0.3 <= MEDIUM < 0.6 <= HIGH.
  One weak signal stays LOW (non-intrusive), two combine to MEDIUM, one strong signal is HIGH.
- **No hints to attackers:** the risk is never returned by the login endpoint; it is shown
  to the authenticated user in the Security Center (login history, devices, forget a device).
- **Timing safety:** failed attempts on existing accounts are recorded in the background,
  so response times do not reveal whether an account exists.
- **Object-level authorization:** device deletion is scoped to the owner (IDOR protection),
  with the same 404 for unknown and foreign devices.

## Alternatives considered

- **Machine learning only:** less explainable and needs data we do not have yet; added as a
  complement in Step 8 (hybrid approach, ADR 0006).
- **Storing raw IPs:** enables more features (same-IP checks) but creates a personal data
  liability with little benefit over geolocation.
- **Blocking on any single suspicious signal:** secure but intrusive; contradicts R1.

## Consequences

- Rule weights and thresholds are hand-tuned; they will be compared with the AI score.
- Until the adaptation engine uses the score (Step 9), high-risk logins still succeed and
  become part of the baseline history (observed: impossible travel measured from a previous
  high-risk login); the adaptation engine must prevent that.
- A known device lowers the risk but never cancels other strong signals.
- The blocklist is a short illustrative list; production would use an updated feed.
- Each login performs three extra database queries (run in parallel).
