# ADR 0006: Hybrid AI for context reasoning

- **Status:** Accepted
- **Date:** 2026-11-24 (proposed), 2026-12-01 (accepted after Step 8)

## Context

The Context Engine must interpret raw context (device, network, location, time,
spending behaviour) to decide how the application adapts (requirements R3, R4, R5).
Labelled attack and fraud data is not available, and every adaptation shown to the user
must be explainable.

## Decision

A hybrid approach:

1. **Isolation Forest** (unsupervised anomaly detection, scikit-learn), used twice:
   on login-context features (ADR 0018) and on transaction features (ADR 0020).
2. **Text classification** (character n-gram TF-IDF + logistic regression) to categorize
   transactions (ADR 0019).
3. **Declarative rules** (ADR 0015) that always produce human-readable reasons.

Models are served by `services/ai-engine` (FastAPI, ADR 0017) and called by the API.

**Combination policy (login risk):** the rules decide; the AI can only raise the risk, and
only when it is confident. Final score = the AI anomaly score if the model flags an anomaly
(score >= 0.5) and that score exceeds the rule score; otherwise the rule score. The AI never
lowers a rule decision. When it raises the risk, a reason naming the unusual features is
added ("Unusual combination for normal logins (AI): login hour, device time zone").

**Degradation:** the API calls the engine with a 1.5 s timeout and validates its responses;
when the AI is disabled (no key), unreachable, slow, failing or inconsistent, the rules
decide alone and a warning is logged. Logins never depend on the AI.

**Audit trail:** each login event stores the rule score, the AI score and the model version,
so every decision can be traced to the detector that made it.

## Evidence (synthetic evaluation, Step 8)

- Login model: 1.15 % false positives, 99.6-100 % detection per attack scenario.
- A new device at an unusual hour with a time zone mismatch: rules 0.55 (MEDIUM), AI 0.82,
  final HIGH; three failed attempts alone: rules 0.2, AI 0.31 (not an anomaly), final LOW.
- Spending model blind spots (inflated amount at a known merchant, card testing) are known
  and left to rules (ADR 0020).

## Alternatives considered

- **Rules only:** fully explainable, but blind to unusual combinations of weak signals.
- **AI only:** no hard guarantees (a blocklisted network could be scored as normal) and
  harder to explain.
- **Averaging rule and AI scores:** a reassuring model would dilute a serious rule signal.
- **Supervised classifier (e.g. Random Forest):** needs labelled attacks, which we lack.
- **Deep learning:** unjustified for this data volume; low explainability.

## Consequences

- Works without labelled attack data; per-user deviations are captured by relative features.
- Explainability is preserved: rule reasons, plus a named AI reason when the AI decides.
- External validation on real-world-derived data (RBA dataset) remains optional future work.
- Adds a Python service to build, test and deploy; transaction models are wired into the
  API when the finance features use them (Step 10).
