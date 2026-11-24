# ADR 0006: Hybrid AI for context reasoning

- **Status:** Proposed (to be confirmed by the evaluation in Step 8)
- **Date:** 2026-11-24

## Context

The Context Engine must interpret raw context (device, network, location, time,
spending behaviour) to decide how the application adapts (requirements R3, R4, R5).
Labelled attack and fraud data is not available, and every adaptation shown to the user
must be explainable.

## Decision

A hybrid approach:

1. **Isolation Forest** (unsupervised anomaly detection, scikit-learn), used twice:
   on login-context features (risk-based authentication) and on transaction features
   (fraud-like spending detection).
2. **Text classification** (TF-IDF + linear model) to categorize transactions.
3. A **declarative rule and policy engine** that turns model outputs into adaptations
   and always returns human-readable reasons.

Models are served by `services/ai-engine` (FastAPI) and called by the API.

## Alternatives considered

- **Rules only:** fully explainable, but cannot adapt to each user's normal behaviour.
- **Supervised classifier (e.g. Random Forest):** needs labelled attacks, which we lack;
  kept as an optional comparison baseline.
- **Deep learning:** unjustified for this data volume; low explainability.

## Consequences

- Works without labelled attack data; per-user deviations are captured by relative features.
- Explainability is preserved by the rule layer.
- Adds a Python service to build, test and deploy.
