# ADR 0010: TOTP second factor with encrypted secrets

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Passwords alone can be phished, guessed or reused from breaches. Kairos must be able to
require a second factor, but only when the context is risky: asking for it at every
login would be intrusive (non-intrusiveness is a core requirement). The second-factor
secret lets anyone generate valid codes, so it must be protected at rest.

## Decision

- **TOTP (RFC 6238):** 6 digits, 30-second period, HMAC-SHA1 (authenticator app
  compatibility), +/- 1 period tolerance, via the `otpauth` library.
- **Two-phase enrollment:** the secret stays pending until a first valid code proves the
  authenticator app is set up, so a bad scan cannot lock the user out. Enrollment can be
  restarted before activation.
- **Encryption at rest:** AES-256-GCM, random 96-bit IV per encryption, full 128-bit tag,
  user ID as associated data (a ciphertext cannot be moved to another account).
  Versioned format `v1.<iv>.<tag>.<ciphertext>` to allow key rotation. The 256-bit key
  comes from `TOTP_ENCRYPTION_KEY`; the API refuses to start without it.
- **Login flow:** after a valid password, a pending session (5 minutes) grants access to
  the verification route only. A valid code destroys it and issues a brand-new session.
- **Replay protection:** the last accepted time-step counter is stored and updated
  atomically; a code can never be used twice, even concurrently.
- **Brute force:** pending session destroyed after 5 wrong codes, plus a per-IP limit
  on verification attempts.
- **Step-up:** disabling MFA requires a valid code.
- **Adaptation hook (R4):** whether a second factor is required is decided in a single
  place in the login route; the context engine (Step 9) will make it risk-based.

## Alternatives considered

- **SMS codes:** vulnerable to SIM swapping; requires a paid provider.
- **WebAuthn / passkeys:** stronger and phishing-resistant, but heavier to implement and
  to demonstrate; a good future evolution.
- **Unencrypted secret:** a database leak would let an attacker clone every second factor.

## Consequences

- TOTP depends on synchronized clocks: server and phone must use automatic network time
  (observed during testing: codes are rejected when clocks drift beyond the tolerance).
- Losing `TOTP_ENCRYPTION_KEY` makes stored secrets unrecoverable (users must re-enroll);
  the key is backed up in a password manager.
- No recovery codes yet: a user who loses their phone needs an administrator to reset MFA.
- The enrollment response contains the secret once; it is marked `Cache-Control: no-store`.
