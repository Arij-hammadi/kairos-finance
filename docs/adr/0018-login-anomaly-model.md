# ADR 0018: Login anomaly model

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The rule-based login risk (ADR 0015) adds independent, hand-tuned weights and cannot see
unusual combinations of individually weak signals. No labelled attack data from Kairos
exists (ADR 0006). The model must be explainable, reproducible, safe to load and never a
single point of failure.

## Decision

- **Model:** scikit-learn Isolation Forest (200 trees, 256 samples per tree), trained only
  on normal logins (unsupervised).
- **Input:** the 9 security features of ADR 0015 (`isNewDevice`, `deviceSeenCount`,
  `isNewCountry`, `distanceFromLastKm`, `travelSpeedKmh`, `hourDeviation`,
  `failedAttempts1h`, `ipBlocklisted`, `timezoneMismatch`), with log scaling for counts,
  distances and speeds; unknown values count as 0.
- **Training data:** a deterministic synthetic generator: 5,000 normal logins for training;
  2,000 unseen normal logins and 4 x 250 labelled attacks (credential stuffing, impossible
  travel, anonymizing network, odd-hour takeover) for evaluation. Same code and seed give a
  byte-identical model file (reproducible training).
- **Calibrated score** in [0, 1]: 0 up to the 95th percentile of normal training scores,
  1 from the 99.9th; `isAnomaly` from 0.5.
- **Explanation:** features above the 97.5th percentile of normal logins are reported as
  `unusualFeatures`; `deviceSeenCount` is never reported (familiarity is reassuring).
- **Artifacts:** never committed; produced locally by `npm run train:ai` (and during the
  Docker build). Loading checks the SHA-256 recorded at training time, the scikit-learn
  version and the feature list before unpickling; any mismatch refuses the model.
- **Availability:** the service starts without a model and answers 503
  `model_unavailable`; the API then uses its rules only.
- **Endpoint:** `POST /v1/score/login` returns the model name and version, the score,
  `isAnomaly` and `unusualFeatures`; `GET /v1/models` lists loaded models.
- **External validation (Step 8d):** the public Login Data Set for Risk-Based
  Authentication (Wiefling et al., synthesized from the real-world logins of more than
  3.3M users of a large SSO service; CC BY 4.0) provides real-world-derived account
  takeover and attacker IP labels. The features it allows are mapped and the model, the
  rules and their combination are compared on it. Any publication using it must cite:
  S. Wiefling, P. R. Jorgensen, S. Thunem, L. Lo Iacono, "Pump Up Password Security!
  Evaluating and Enhancing Risk-Based Authentication on a Real-World Large-Scale Online
  Service", ACM Transactions on Privacy and Security, 2022, doi:10.1145/3546069.

## Results (synthetic evaluation)

False positive rate 1.15 %; detection 99.6-100 % per scenario; ROC-AUC 0.9996. A new device
at an unusual hour scores about 0.57 (anomaly) where the rules give MEDIUM 0.40.

## Alternatives considered

- **Supervised classifier:** needs labelled attacks; kept for comparison in the evaluation.
- **One-Class SVM or Local Outlier Factor:** comparable on small data, but slower to score
  or harder to calibrate; Isolation Forest is fast and robust to irrelevant features.
- **Training only on the external dataset:** it lacks some Kairos features (device cookie,
  time zone header, coordinates) and describes another population; it is used for
  validation, not as the only training source.
- **Committing the trained model:** convenient, but a pickle in the repository is code
  that anyone with write access could replace.

## Consequences

- Metrics on synthetic attacks overstate real-world performance: attacks are generated from
  known patterns. The external validation (Step 8d) measures this gap.
- The model is global, not per user; per-user behaviour enters through the relative
  features (new device, new country, deviation from usual hours).
- In production, the model would be retrained on Kairos's own login history: the
  `loginevents` collection already stores the full feature snapshot of every attempt.
- Retraining is required after a scikit-learn upgrade (the version check enforces it).
