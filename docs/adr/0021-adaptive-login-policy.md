# ADR 0021: Adaptive login policy

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Kairos evaluates every login (hybrid risk, ADR 0006), but until now the decision depended
only on the account settings: MFA users always typed a code, other users were always let
in. Requirement R4 asks the application to adapt its behaviour to the context, and R1 asks
it to stay non-intrusive.

## Decision

A single pure function (`decideLogin`) maps the hybrid risk level, whether the device is
known, and whether the account has MFA to an action and a session lifetime:

| Context           | MFA enabled               | No MFA                      |
| ----------------- | ------------------------- | --------------------------- |
| LOW, known device | allow without a code, 8 h | allow, 8 h                  |
| LOW, new device   | second factor, 8 h        | allow, 8 h                  |
| MEDIUM            | second factor, 2 h        | allow, 2 h                  |
| HIGH              | second factor, 1 h        | block (403 `login_blocked`) |

- **Trusted devices:** a device is known only after a full authentication (ADR 0015), so
  skipping the code on LOW risk does not let a password alone reach a trusted state.
- **Adaptive session lifetime:** less trusted contexts get shorter sessions; the policy can
  shorten but never extend the configured lifetime. After a second factor, the lifetime
  follows the risk measured at that moment.
- **Blocked logins** are recorded with the outcome `blocked`, never as successes: an
  attacker's context cannot become part of the user's baseline (fixes the consequence noted
  in ADR 0015).
- Every decision is logged with the risk level, the action and the session lifetime.

## Alternatives considered

- **Always require MFA:** secure but intrusive; contradicts R1.
- **Same 401 for blocked logins as for wrong passwords:** hides that the password was right,
  but confuses the real user and would also require equalizing response times (a blocked
  login is evaluated, a wrong password is not). Large providers report suspicious sign-ins
  explicitly; the attempt is visible in the Security Center and the rate limiter counts it.
- **Blocking every HIGH login, even with MFA:** a valid second factor proves identity; a
  short session limits the remaining risk.

## Consequences

- The policy table is the reference for the report and the demo.
- A blocked response confirms the password to an attacker (credential oracle); the account
  owner sees the attempt and can change the password; notifications come with Step 10d.
- Users without MFA travelling abroad may be blocked; the message recommends enabling MFA.
