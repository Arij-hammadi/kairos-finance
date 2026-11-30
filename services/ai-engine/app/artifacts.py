"""Model artifacts: one place for saving and safely loading trained models.

joblib uses pickle, which can execute code when loading: a model file must never come from
an untrusted source. Every artifact is produced locally by a training script, recorded with
its SHA-256, and checked (fingerprint, scikit-learn version, expected schema) before loading.
"""

import hashlib
import json
from pathlib import Path
from typing import Any

import joblib
import sklearn


class ModelIntegrityError(Exception):
    """The model files are missing, altered or incompatible: never load them."""


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save_artifact(
    directory: Path, name: str, payload: dict[str, Any], metadata: dict[str, Any]
) -> dict[str, Any]:
    """Writes <name>.joblib and <name>.json; returns the metadata with sha256 and version."""
    directory.mkdir(parents=True, exist_ok=True)
    model_path = directory / f"{name}.joblib"
    joblib.dump(payload, model_path)
    digest = _sha256(model_path)
    full = {**metadata, "name": name, "sklearnVersion": sklearn.__version__}
    full |= {"sha256": digest, "version": digest[:12]}
    (directory / f"{name}.json").write_text(json.dumps(full, indent=2), encoding="utf-8")
    return full


def load_artifact(
    directory: Path, name: str, expected: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Checks the files before unpickling; `expected` lists metadata values that must match."""
    model_path = directory / f"{name}.joblib"
    meta_path = directory / f"{name}.json"
    if not model_path.is_file() or not meta_path.is_file():
        raise ModelIntegrityError("model files not found (run the training first)")
    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
    if metadata.get("sha256") != _sha256(model_path):
        raise ModelIntegrityError("model file does not match its recorded SHA-256")
    if metadata.get("sklearnVersion") != sklearn.__version__:
        raise ModelIntegrityError("model was trained with another scikit-learn version")
    for key, value in expected.items():
        if metadata.get(key) != value:
            raise ModelIntegrityError(f"model {key} do not match this code")
    payload = joblib.load(model_path)  # noqa: S301  # integrity-checked, self-produced
    return payload, metadata
