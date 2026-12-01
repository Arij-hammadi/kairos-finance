from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.transactions.anomaly import SpendingAnomalyModel
from app.transactions.spending import FEATURE_NAMES, Transaction, spending_features
from app.transactions.spending_synthetic import (
    TIMEZONE,
    attack_matrix,
    customer_history,
    normal_matrix,
)
from tests.conftest import TEST_API_KEY

HEADERS = {"X-Api-Key": TEST_API_KEY}
START = datetime(2026, 11, 2, 9, 0, tzinfo=UTC)


def _tx(index: int, hours: float, tnd: float, merchant: str, country: str = "TN") -> Transaction:
    return Transaction(
        id=f"t{index}",
        booked_at=START + timedelta(hours=hours),
        amount_minor=-round(tnd * 1000),
        counterparty=merchant,
        city="TUNIS" if country == "TN" else "LAGOS",
        country=country,
    )


@pytest.fixture(scope="module")
def model() -> SpendingAnomalyModel:
    return SpendingAnomalyModel.train(normal_matrix(15, seed=1), seed=1)


def _feature(vector: np.ndarray, name: str) -> float:
    return float(vector[FEATURE_NAMES.index(name)])


def test_features_only_use_earlier_transactions() -> None:
    history = [_tx(i, 24 * i, 50, "MONOPRIX") for i in range(5)]
    first, *_, last = spending_features(history + [_tx(9, 24 * 6, 500, "MONOPRIX")], TIMEZONE)
    assert _feature(first[1], "isNewMerchant") == 0.0  # nothing to compare with yet
    assert _feature(last[1], "amountVsMerchantUsual") == pytest.approx(np.log(501 / 51))


def test_new_foreign_merchant_is_detected_as_such() -> None:
    history = [_tx(i, 24 * i, 50, "MONOPRIX") for i in range(5)]
    scored = spending_features(history + [_tx(9, 24 * 6, 50, "SHOP", country="NG")], TIMEZONE)
    vector = scored[-1][1]
    assert _feature(vector, "isNewMerchant") == 1.0
    assert _feature(vector, "isForeign") == 1.0
    assert _feature(vector, "isNewCity") == 1.0


def test_bursts_of_payments_are_counted() -> None:
    burst = [_tx(i, i * 0.05, 2, "GIFTCARDS ONLINE") for i in range(4)]
    assert _feature(spending_features(burst, TIMEZONE)[-1][1], "debitsLastHour") == 3.0


def test_credits_are_not_scored() -> None:
    salary = Transaction("s", START, 3_000_000, "EMPLOYER", None, None)
    assert spending_features([salary], TIMEZONE) == []


def test_synthetic_histories_are_reproducible() -> None:
    end = datetime(2026, 11, 1, tzinfo=UTC)
    first = customer_history(np.random.default_rng(4), end)
    assert first == customer_history(np.random.default_rng(4), end)


def test_foreign_fraud_scores_higher_than_normal_spending(model: SpendingAnomalyModel) -> None:
    normal = model.anomaly_scores(normal_matrix(5, seed=2))
    attacks, labels = attack_matrix(20, seed=3)
    foreign = attacks[[label == "foreign_card_fraud" for label in labels]]
    assert np.min(model.anomaly_scores(foreign)) >= 0.5
    assert np.mean(normal >= 0.5) < 0.05


def test_saved_model_loads_back(model: SpendingAnomalyModel, tmp_path: Path) -> None:
    model.save(tmp_path)
    loaded = SpendingAnomalyModel.load(tmp_path)
    matrix = normal_matrix(1, seed=5)[:10]
    assert loaded.score_many(matrix) == model.score_many(matrix)


def _bank_transaction(tx: Transaction) -> dict[str, object]:
    """The BankTransaction shape sent by the Kairos API (extra fields are ignored)."""
    return {
        "transactionId": tx.id,
        "accountId": "cur_demo",
        "bookedAt": tx.booked_at.isoformat(),
        "amountMinor": tx.amount_minor,
        "currency": "TND",
        "counterpartyName": tx.counterparty,
        "description": f"CB {tx.counterparty}",
        "channel": "CARD",
        "location": {"city": tx.city, "country": tx.country} if tx.city else None,
    }


def test_score_endpoint_flags_the_fraud(model: SpendingAnomalyModel) -> None:
    end = datetime(2026, 11, 1, tzinfo=UTC)
    history = customer_history(np.random.default_rng(8), end)
    fraud = Transaction(
        "fraud", end + timedelta(hours=5), -1_890_000, "ElectroWorld Ltd", "LAGOS", "NG"
    )
    body = {
        "timezone": "Africa/Tunis",
        "since": (end - timedelta(days=3)).isoformat(),
        "transactions": [_bank_transaction(tx) for tx in [*history, fraud]],
    }
    with TestClient(app) as client:
        client.app.state.spending_model = model  # type: ignore[attr-defined]
        response = client.post("/v1/score/transactions", json=body, headers=HEADERS)
    assert response.status_code == 200
    results = {item["transactionId"]: item for item in response.json()["results"]}
    assert results["fraud"]["isAnomaly"] is True
    assert "isForeign" in results["fraud"]["unusualFeatures"]
    assert "t0" not in results  # booked before `since`: history only, not scored


def test_score_endpoint_rejects_an_unknown_time_zone(model: SpendingAnomalyModel) -> None:
    tx = _bank_transaction(_tx(0, 0, 10, "SHELL"))
    body = {"timezone": "../../etc/passwd", "since": START.isoformat(), "transactions": [tx]}
    with TestClient(app) as client:
        client.app.state.spending_model = model  # type: ignore[attr-defined]
        response = client.post("/v1/score/transactions", json=body, headers=HEADERS)
    assert response.status_code == 400
    assert "timezone" in response.json()["error"]["message"]


def test_score_endpoint_without_model_returns_503() -> None:
    tx = _bank_transaction(_tx(0, 0, 10, "SHELL"))
    body = {"since": START.isoformat(), "transactions": [tx]}
    with TestClient(app) as client:
        client.app.state.spending_model = None  # type: ignore[attr-defined]
        response = client.post("/v1/score/transactions", json=body, headers=HEADERS)
    assert response.status_code == 503
