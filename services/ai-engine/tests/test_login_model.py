from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.artifacts import ModelIntegrityError
from app.login.features import FEATURE_NAMES, LoginFeatures, to_vector
from app.login.model import MODEL_FILE, LoginAnomalyModel
from app.login.synthetic import generate_attacks, generate_normal
from app.main import app
from tests.conftest import TEST_API_KEY

TYPICAL = {
    "isNewDevice": False,
    "deviceSeenCount": 25,
    "isNewCountry": False,
    "distanceFromLastKm": 3,
    "travelSpeedKmh": 1,
    "hourDeviation": 0,
    "failedAttempts1h": 0,
    "ipBlocklisted": False,
    "timezoneMismatch": False,
}
LONDON_ATTACK = {
    **TYPICAL,
    "isNewDevice": True,
    "deviceSeenCount": 0,
    "isNewCountry": True,
    "distanceFromLastKm": 2135,
    "travelSpeedKmh": 44411,
    "failedAttempts1h": 3,
    "timezoneMismatch": True,
}


@pytest.fixture(scope="module")
def model() -> LoginAnomalyModel:
    """A small model trained once for all tests of this module."""
    return LoginAnomalyModel.train(generate_normal(1500, seed=1), seed=1)


def test_vector_follows_the_feature_order() -> None:
    vector = to_vector(LoginFeatures.model_validate(TYPICAL))
    assert vector.shape == (len(FEATURE_NAMES),)
    assert vector[FEATURE_NAMES.index("deviceSeenCount")] == pytest.approx(np.log1p(25))


def test_unknown_values_count_as_nothing_unusual() -> None:
    features = LoginFeatures.model_validate(
        {**TYPICAL, "distanceFromLastKm": None, "travelSpeedKmh": None, "hourDeviation": None}
    )
    assert to_vector(features)[3:6].tolist() == [0.0, 0.0, 0.0]


def test_synthetic_data_is_reproducible() -> None:
    assert np.array_equal(generate_normal(50, seed=3), generate_normal(50, seed=3))


def test_attacks_score_higher_than_normal_logins(model: LoginAnomalyModel) -> None:
    normal = model.anomaly_scores(generate_normal(500, seed=2))
    attacks, _ = generate_attacks(50, seed=3)
    assert np.median(model.anomaly_scores(attacks)) > 0.9
    assert np.mean(normal >= 0.5) < 0.05


def test_score_explains_the_unusual_features(model: LoginAnomalyModel) -> None:
    result = model.score(to_vector(LoginFeatures.model_validate(LONDON_ATTACK)))
    assert result.is_anomaly
    assert "travelSpeedKmh" in result.unusual_features
    assert "isNewCountry" in result.unusual_features


def test_a_familiar_device_is_never_a_reason(model: LoginAnomalyModel) -> None:
    result = model.score(
        to_vector(LoginFeatures.model_validate({**TYPICAL, "deviceSeenCount": 900}))
    )
    assert "deviceSeenCount" not in result.unusual_features


def test_saved_model_loads_back(model: LoginAnomalyModel, tmp_path: Path) -> None:
    model.save(tmp_path)
    loaded = LoginAnomalyModel.load(tmp_path)
    vector = to_vector(LoginFeatures.model_validate(LONDON_ATTACK))
    assert loaded.score(vector) == model.score(vector)


def test_tampered_model_file_is_refused(model: LoginAnomalyModel, tmp_path: Path) -> None:
    model.save(tmp_path)
    with (tmp_path / MODEL_FILE).open("ab") as file:
        file.write(b"tampered")
    with pytest.raises(ModelIntegrityError, match="SHA-256"):
        LoginAnomalyModel.load(tmp_path)


def test_missing_model_is_reported(tmp_path: Path) -> None:
    with pytest.raises(ModelIntegrityError, match="not found"):
        LoginAnomalyModel.load(tmp_path)


def test_score_endpoint_without_model_returns_503() -> None:
    with TestClient(app) as client:
        client.app.state.login_model = None  # type: ignore[attr-defined]
        response = client.post("/v1/score/login", json=TYPICAL, headers={"X-Api-Key": TEST_API_KEY})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "model_unavailable"


def test_score_endpoint_scores_a_login(model: LoginAnomalyModel) -> None:
    with TestClient(app) as client:
        client.app.state.login_model = model  # type: ignore[attr-defined]
        headers = {"X-Api-Key": TEST_API_KEY}
        typical = client.post("/v1/score/login", json=TYPICAL, headers=headers).json()
        attack = client.post("/v1/score/login", json=LONDON_ATTACK, headers=headers).json()
    assert typical["isAnomaly"] is False
    assert attack["isAnomaly"] is True
    assert attack["anomalyScore"] > typical["anomalyScore"]


def test_score_endpoint_validates_input(model: LoginAnomalyModel) -> None:
    with TestClient(app) as client:
        client.app.state.login_model = model  # type: ignore[attr-defined]
        response = client.post(
            "/v1/score/login",
            json={**TYPICAL, "hourDeviation": 99},
            headers={"X-Api-Key": TEST_API_KEY},
        )
    assert response.status_code == 400
    assert "hourDeviation" in response.json()["error"]["message"]
