"""Login anomaly model: training, calibrated scoring, explanation, safe persistence."""

from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from sklearn.ensemble import IsolationForest

from app.artifacts import load_artifact, save_artifact
from app.login.features import FEATURE_NAMES

MODEL_NAME = "login-iforest"
MODEL_FILE = f"{MODEL_NAME}.joblib"

# Calibration: 0 up to the 95th percentile of normal logins, 1 from the 99.9th.
LOW_PERCENTILE = 95.0
HIGH_PERCENTILE = 99.9
ANOMALY_THRESHOLD = 0.5
# A feature is "unusual" when its value is above what 97.5 % of normal logins show.
# Rare yes/no signals (new country: about 1 %) are then flagged; common ones (new device:
# about 6 %, a new phone) are not: they are normal behaviour.
FEATURE_LIMIT_PERCENTILE = 97.5
# A high count of past logins on this device is reassuring, never a reason for suspicion.
NOT_EXPLAINED = frozenset({"deviceSeenCount"})


@dataclass(frozen=True)
class LoginScore:
    anomaly_score: float
    is_anomaly: bool
    unusual_features: list[str]


@dataclass
class LoginAnomalyModel:
    forest: IsolationForest
    low: float
    high: float
    feature_limits: np.ndarray
    metadata: dict[str, object]

    @classmethod
    def train(cls, normal: np.ndarray, seed: int) -> LoginAnomalyModel:
        """Unsupervised: trained on normal behaviour only (no labelled attacks needed)."""
        forest = IsolationForest(n_estimators=200, max_samples=256, random_state=seed)
        forest.fit(normal)
        # score_samples is high for normal points: negate so that higher = more unusual.
        raw = -forest.score_samples(normal)
        return cls(
            forest=forest,
            low=float(np.percentile(raw, LOW_PERCENTILE)),
            high=float(np.percentile(raw, HIGH_PERCENTILE)),
            feature_limits=np.percentile(normal, FEATURE_LIMIT_PERCENTILE, axis=0),
            metadata={
                "name": MODEL_NAME,
                "trainedAt": datetime.now(UTC).isoformat(timespec="seconds"),
                "trainingSamples": int(normal.shape[0]),
                "seed": seed,
                "features": list(FEATURE_NAMES),
            },
        )

    def anomaly_scores(self, matrix: np.ndarray) -> np.ndarray:
        """Calibrated scores in [0, 1]: 0 = typical, 1 = rarer than 99.9 % of normal logins."""
        raw = -self.forest.score_samples(matrix)
        return np.clip((raw - self.low) / (self.high - self.low), 0.0, 1.0)

    def score(self, vector: np.ndarray) -> LoginScore:
        value = float(self.anomaly_scores(vector.reshape(1, -1))[0])
        # Isolation Forest gives no reasons: report the features beyond normal limits.
        unusual = [
            name
            for name, current, limit in zip(FEATURE_NAMES, vector, self.feature_limits, strict=True)
            if current > limit and name not in NOT_EXPLAINED
        ]
        return LoginScore(
            anomaly_score=round(value, 3),
            is_anomaly=value >= ANOMALY_THRESHOLD,
            unusual_features=unusual,
        )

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
    def load(cls, directory: Path) -> LoginAnomalyModel:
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
