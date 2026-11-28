# ADR 0014: Security signal acquisition

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Risk-based, non-intrusive security (R4) needs signals about each request (R2, R3): network
location, device, time zone, local time. Signals must be collected without intrusive
tracking, must survive malicious input, and must not become personal data liabilities.

## Decision

- **IP address** from the TCP connection only; `X-Forwarded-For` is ignored while
  `trust proxy` is off. Raw IPs are never stored and are masked when displayed.
- **Offline geolocation** with `geoip-lite` (MaxMind GeoLite data, attribution required):
  IPs never leave the server, no quota, no network dependency. Coordinates are rounded to
  0.1 degree (about 11 km).
- **Device identifier:** a random UUID v4 generated and kept by the browser
  (`X-Client-Device`), not a fingerprint; validated strictly and SHA-256 hashed before use,
  so a database leak cannot be replayed as a known device.
- **Time zone:** client-reported IANA zone (`X-Client-Timezone`) validated against the
  runtime list; local hour computed in the user's zone; a **time zone mismatch** is flagged
  when the client's UTC offset differs from the IP location's (VPN/proxy indicator).
- **Browser/OS families** from a bounded User-Agent (512 characters), no third-party parser.
- **Invalid inputs are ignored, never repaired:** a missing signal counts as unknown.
- **Signals are not proofs:** they feed a risk score; none of them authenticates alone.
- **Demo mode** (`X-Demo-Ip`) to simulate locations during presentations: off by default,
  flagged in the context when used, and the API refuses to start if it is enabled with
  `NODE_ENV=production`.

## Alternatives considered

- **Browser fingerprinting:** more persistent, but covert tracking with legal (GDPR,
  ePrivacy) and ethical issues.
- **Online geolocation APIs:** more up to date, but send every user IP to a third party,
  with quotas and outages.
- **`ua-parser-js`:** detailed, but version 2 moved to a restrictive license.

## Consequences

- About 115 MB of geolocation data and about 200 MB of RAM in the API process.
- The bundled geolocation database is a snapshot; updates require a MaxMind license key.
- Geolocation precision varies by IP range and database version: the same Tunisian IP
  resolved to a city in one environment and only to the country centroid in another.
  Distance-based features must therefore use generous thresholds (hundreds of km).
- Client-provided signals (device, time zone) can be spoofed; their value comes from
  combination with server-side signals and history (Step 7b-2).
- express-rate-limit warns when `X-Forwarded-For` is present while `trust proxy` is off.
  The warning is kept on purpose: ignoring the header is intended today, and the check
  will catch a missing `trust proxy` configuration behind the Docker proxy (Step 14).
