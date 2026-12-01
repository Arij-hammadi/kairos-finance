# ADR 0020: Spending anomaly model

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Kairos must notice unusual spending (fraud, account takeover) from the transactions the bank
returns. What is unusual depends on each user: an amount normal for one person is alarming
for another. No labelled fraud data exists for Kairos.

## Decision

- **Relative features** (9), each debit compared only with the same user's earlier
  transactions (no look-ahead): amount (log TND); amount versus the user's median at this
  merchant (0 for a new merchant); versus their overall median; versus their largest debit;
  new merchant; foreign country (versus their most frequent country); new city; distance
  to the nearest usual payment hour in the user's time zone; debits in the previous hour.
  Ratios are log-scaled and bounded.
- **Model:** a global Isolation Forest (200 trees, 256 samples) trained on normal debits;
  personalization comes from the relative features, not from per-user models.
- **Data:** a deterministic synthetic generator of customer histories mirroring the mock
  bank (bills, everyday purchases, weekly cash, occasional new shops) with more variety;
  60 customers (about 8,800 debits after a 20-debit warm-up) for training; 25 unseen
  customers and 4 x 100 injected frauds for evaluation.
- **Calibration and explanation:** as the login model (0 up to the 95th percentile of normal
  scores, 1 from the 99.9th, alert from 0.5; features above the 97.5th percentile reported).
- **Endpoint:** `POST /v1/score/transactions` takes the user's history in the
  `BankTransaction` format (up to 2,000), a validated IANA time zone and a `since` date, and
  scores the debits booked from `since`. The service stores nothing.

## Results (synthetic evaluation)

| Threshold (score 1 from)   | False positives | Foreign card fraud | Night drain | Card testing | Inflated known merchant |
| -------------------------- | --------------- | ------------------ | ----------- | ------------ | ----------------------- |
| 99.9th percentile (chosen) | 1.45 %          | 100 %              | 85 %        | 37 %         | 1 %                     |
| 99.5th percentile          | 2.25 %          | 100 %              | 85 %        | 76 %         | 14 %                    |

ROC-AUC 0.95 (raw scores). The 99.9th percentile is chosen to limit false alerts (R1).

## Alternatives considered

- **Per-user models:** too little data per user and costly to maintain.
- **Absolute amount thresholds:** ignore each user's habits.
- **Supervised classifier:** needs labelled fraud; public card-fraud datasets use anonymized
  features that do not map to Kairos's transactions.

## Consequences

- Known blind spots: an inflated amount at a known merchant and card testing after the first
  payment are rarely flagged, because normal spending already varies widely. Simple rules
  (amount above five times the merchant median, three or more debits in an hour) cover them
  in the hybrid combination (Step 8e).
- Cold start: with little history every merchant is new; the adaptation layer must treat new
  users' alerts with care.
- Windows needs the `tzdata` package for IANA time zones; time zones are validated before
  use (a raw value would let a path reach the file system).
