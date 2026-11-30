# ADR 0019: Transaction categorizer

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The bank returns raw statement labels ("CB CARREFOUR LA MARSA", "PRLV STEG FACTURE") and,
like a real open-banking API, no spending category. Budget context and advice (Step 10)
need one. The mock bank's internal ground-truth categories must not be used by Kairos.

## Decision

- **Model:** scikit-learn pipeline of a TF-IDF vectorizer on character n-grams (2 to 5,
  within words, sublinear term frequency, minimum document frequency 2) and a multinomial
  logistic regression (C = 10), saved as one pipeline so that training and prediction always
  share the same text transformation.
- **Normalization:** uppercase, accents removed, digits removed (dates, card and reference
  numbers carry no category information).
- **Training corpus:** a Kairos-owned merchant directory (about 130 sources over 13
  categories: public Tunisian and international merchants, generic words, the demo bank's
  merchants) rendered in Tunisian bank label formats (CB, PRLV, VIR, RETRAIT DAB) with random
  cities, dates and references; deterministic (seeded).
- **Abstention:** below a probability of 0.5 the category is `null`; the two next most
  likely categories are returned as an explanation.
- **Evaluation:** 5-fold cross-validation, stratified (known merchants, new labels: 100 %)
  and grouped by merchant (merchants never seen in training: 43.5 % accuracy, macro-F1
  51.6 %).
- **Endpoint:** `POST /v1/categorize` takes 1 to 500 labels per call and returns, per id,
  the category or null, its confidence and two alternatives.
- **Artifacts:** saving and integrity checks are shared with the login model in a single
  module (`app/artifacts.py`); the refactor left the login model byte-identical.

## Alternatives considered

- **Keyword rules only:** transparent but brittle (typos, truncated labels, new formats).
- **Word-level TF-IDF:** loses robustness to truncation and spelling variants.
- **Large language model or embeddings:** better on unknown brands, but heavy, slower,
  harder to run offline and to justify for 13 categories.
- **Using the mock bank's internal categories as labels:** would leak data a real bank
  never provides.

## Consequences

- Unknown brand names without a generic word are often left uncategorized; real banks rely
  on the card Merchant Category Code (MCC), which the open-banking contract does not expose.
- User corrections (Step 10) can extend the merchant directory and retrain the model.
- The demo bank's merchants are in the directory, so the end-to-end demo is accurate; the
  grouped evaluation reports performance on unseen merchants separately.
