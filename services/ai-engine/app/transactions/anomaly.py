"""Spending anomaly model: Isolation Forest on the spending features, calibrated and explained."""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from sklearn.ensemble import IsolationForest

from app.artifacts import load_artifact, save_artifact
from app.transactions.spending import FEATURE_NAMES

MODEL_NAME = "spending-iforest"
# Same calibration as the login model: 0 up to the 95th percentile of normal debits,
# 1 from the 99.9th; an alert from 0.5 (about 1.4 % of normal debits, see the evaluation).
LOW_PERCENTILE = 95.0
HIGH_PERCENTILE = 99.9
ANOMALY_THRESHOLD = 0.5
FEATURE_LIMIT_PERCENTILE = 97.5


@dataclass(frozen=True)
class SpendingScore:
    anomaly_score: float
    is_anomaly: bool
    unusual_features: list[str]


@dataclass
class SpendingAnomalyModel:
    forest: IsolationForest
    low: float
    high: float
    feature_limits: np.ndarray
    metadata: dict[str, object]

    @classmethod
    def train(cls, normal: np.ndarray, seed: int) -> SpendingAnomalyModel:
        """Unsupervised: trained on normal spending only."""
        forest = IsolationForest(n_estimators=200, max_samples=256, random_state=seed)
        forest.fit(normal)
        raw = -forest.score_samples(normal)
        return cls(
            forest=forest,
            low=float(np.percentile(raw, LOW_PERCENTILE)),
            high=float(np.percentile(raw, HIGH_PERCENTILE)),
            feature_limits=np.percentile(normal, FEATURE_LIMIT_PERCENTILE, axis=0),
            metadata={
                "trainedAt": datetime.now(UTC).isoformat(timespec="seconds"),
                "trainingSamples": int(normal.shape[0]),
                "seed": seed,
                "features": list(FEATURE_NAMES),
            },
        )

    def raw_scores(self, matrix: np.ndarray) -> np.ndarray:
        """Uncalibrated scores (higher = more unusual), for threshold-free metrics."""
        return -self.forest.score_samples(matrix)

    def anomaly_scores(self, matrix: np.ndarray) -> np.ndarray:
        raw = self.raw_scores(matrix)
        return np.clip((raw - self.low) / (self.high - self.low), 0.0, 1.0)

    def score_many(self, matrix: np.ndarray) -> list[SpendingScore]:
        if matrix.shape[0] == 0:
            return []
        values = self.anomaly_scores(matrix)
        return [
            SpendingScore(
                anomaly_score=round(float(value), 3),
                is_anomaly=bool(value >= ANOMALY_THRESHOLD),
                unusual_features=[
                    name
                    for name, current, limit in zip(
                        FEATURE_NAMES, row, self.feature_limits, strict=True
                    )
                    if current > limit
                ],
            )
            for value, row in zip(values, matrix, strict=True)
        ]

    def save(self, directory: Path) -> None:
        self.metadata = save_artifact(
            directory,
            MODEL_NAME,
            {
                "forest": self.forest,
                "low": self.low,
                "high": self.high,
                "feature_limits": self.feature_limits,
            },
            self.metadata,
        )

    @classmethod
    def load(cls, directory: Path) -> SpendingAnomalyModel:
        payload, metadata = load_artifact(
            directory, MODEL_NAME, expected={"features": list(FEATURE_NAMES)}
        )
        return cls(
            forest=payload["forest"],
            low=payload["low"],
            high=payload["high"],
            feature_limits=payload["feature_limits"],
            metadata=metadata,
        )
