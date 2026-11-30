"""Transaction categorizer: character n-gram TF-IDF + multinomial logistic regression."""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.artifacts import load_artifact, save_artifact
from app.transactions.corpus import CATEGORIES
from app.transactions.text import normalize_label

MODEL_NAME = "transaction-categorizer"
# Below this probability the label is too ambiguous: the transaction stays uncategorized.
MIN_CONFIDENCE = 0.5


@dataclass(frozen=True)
class Prediction:
    category: str | None
    confidence: float
    alternatives: list[tuple[str, float]]


def build_pipeline(seed: int) -> Pipeline:
    """Character n-grams (2-5 letters, within words) tolerate typos, truncations and
    unknown cities: "PHARMACIE" and "PARAPHARMACIE" share most of their n-grams."""
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 5),
                    preprocessor=normalize_label,
                    sublinear_tf=True,
                    min_df=2,
                ),
            ),
            ("classifier", LogisticRegression(max_iter=3000, C=10.0, random_state=seed)),
        ]
    )


@dataclass
class TransactionCategorizer:
    pipeline: Pipeline
    metadata: dict[str, object]

    @classmethod
    def train(cls, labels: list[str], categories: list[str], seed: int) -> TransactionCategorizer:
        pipeline = build_pipeline(seed).fit(labels, categories)
        return cls(
            pipeline=pipeline,
            metadata={
                "trainedAt": datetime.now(UTC).isoformat(timespec="seconds"),
                "trainingSamples": len(labels),
                "seed": seed,
                "categories": list(CATEGORIES),
            },
        )

    def predict(self, descriptions: list[str]) -> list[Prediction]:
        probabilities = self.pipeline.predict_proba(descriptions)
        classes = [str(name) for name in self.pipeline.classes_]
        results: list[Prediction] = []
        for row in probabilities:
            order = np.argsort(row)[::-1]
            best = float(row[order[0]])
            results.append(
                Prediction(
                    category=classes[order[0]] if best >= MIN_CONFIDENCE else None,
                    confidence=round(best, 3),
                    alternatives=[(classes[i], round(float(row[i]), 3)) for i in order[1:3]],
                )
            )
        return results

    def save(self, directory: Path) -> None:
        self.metadata = save_artifact(
            directory, MODEL_NAME, {"pipeline": self.pipeline}, self.metadata
        )

    @classmethod
    def load(cls, directory: Path) -> TransactionCategorizer:
        payload, metadata = load_artifact(
            directory, MODEL_NAME, expected={"categories": list(CATEGORIES)}
        )
        return cls(pipeline=payload["pipeline"], metadata=metadata)
