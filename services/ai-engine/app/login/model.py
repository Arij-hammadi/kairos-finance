"""Login anomaly model: training, calibrated scoring, explanation, safe persistence."""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import IsolationForest

from app.login.features import FEATURE_NAMES

MODEL_NAME = "login-iforest"
MODEL_FILE = f"{MODEL_NAME}.joblib"
META_FILE = f"{MODEL_NAME}.json"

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


class ModelIntegrityError(Exception):
    """The model files are missing, altered or incompatible: never load them."""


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
                "sklearnVersion": sklearn.__version__,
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

    def save(self, directory: Path) -> Path:
        directory.mkdir(parents=True, exist_ok=True)
        model_path = directory / MODEL_FILE
        joblib.dump(
            {
                "forest": self.forest,
                "low": self.low,
                "high": self.high,
                "feature_limits": self.feature_limits,
            },
            model_path,
        )
        digest = _sha256(model_path)
        metadata = {**self.metadata, "sha256": digest, "version": f"{digest[:12]}"}
        (directory / META_FILE).write_text(json.dumps(metadata, indent=2), encoding="utf-8")
        self.metadata = metadata
        return model_path

    @classmethod
    def load(cls, directory: Path) -> LoginAnomalyModel:
        """Loads only files this service produced, after checking integrity and version.

        joblib uses pickle, which can execute code: a model file must never come from an
        untrusted source. The SHA-256 check also rejects truncated or modified files.
        """
        model_path = directory / MODEL_FILE
        meta_path = directory / META_FILE
        if not model_path.is_file() or not meta_path.is_file():
            raise ModelIntegrityError("model files not found (run the training first)")
        metadata = json.loads(meta_path.read_text(encoding="utf-8"))
        if metadata.get("sha256") != _sha256(model_path):
            raise ModelIntegrityError("model file does not match its recorded SHA-256")
        if metadata.get("sklearnVersion") != sklearn.__version__:
            raise ModelIntegrityError("model was trained with another scikit-learn version")
        if metadata.get("features") != list(FEATURE_NAMES):
            raise ModelIntegrityError("model features do not match this code")
        payload = joblib.load(model_path)  # noqa: S301  # integrity-checked, self-produced
        return cls(
            forest=payload["forest"],
            low=payload["low"],
            high=payload["high"],
            feature_limits=payload["feature_limits"],
            metadata=metadata,
        )


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
