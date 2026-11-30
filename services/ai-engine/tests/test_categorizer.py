from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.artifacts import ModelIntegrityError
from app.main import app
from app.transactions.categorizer import TransactionCategorizer
from app.transactions.corpus import CATEGORIES, build_corpus
from app.transactions.text import normalize_label
from tests.conftest import TEST_API_KEY

HEADERS = {"X-Api-Key": TEST_API_KEY}

# Labels produced by the Kairos mock bank, with the category a person would give them.
MOCK_BANK_LABELS = {
    "CB CARREFOUR LA MARSA": "groceries",
    "CB CAFE PANORAMA": "restaurants",
    "CB STATION AGIL BEN AROUS": "transport",
    "JUMIA TN ORDER": "shopping",
    "CB PHARMACIE ARIANA": "health",
    "PRLV STEG FACTURE": "utilities",
    "PRLV OOREDOO FORFAIT": "telecom",
    "NETFLIX.COM": "subscriptions",
    "VIR LOYER NOV": "housing",
    "RETRAIT DAB TUNIS": "cash",
    "VIR SALAIRE VERMEG": "income",
    "VIR PERMANENT EPARGNE": "savings",
}


@pytest.fixture(scope="module")
def model() -> TransactionCategorizer:
    labels, categories, _ = build_corpus(per_merchant=8, seed=1)
    return TransactionCategorizer.train(labels, categories, seed=1)


def test_labels_are_normalized() -> None:
    assert normalize_label("cb Pâtisserie  Masmoudi 12/11 X4521") == "CB PATISSERIE MASMOUDI / X"


def test_corpus_is_reproducible_and_covers_every_category() -> None:
    first = build_corpus(per_merchant=2, seed=5)
    assert first == build_corpus(per_merchant=2, seed=5)
    assert set(first[1]) == set(CATEGORIES)


def test_mock_bank_labels_are_categorized(model: TransactionCategorizer) -> None:
    predictions = model.predict(list(MOCK_BANK_LABELS))
    assert [p.category for p in predictions] == list(MOCK_BANK_LABELS.values())


def test_meaningless_label_stays_uncategorized(model: TransactionCategorizer) -> None:
    prediction = model.predict(["XQZ 9912"])[0]
    assert prediction.category is None
    assert prediction.confidence < 0.5


def test_saved_categorizer_loads_back(model: TransactionCategorizer, tmp_path: Path) -> None:
    model.save(tmp_path)
    loaded = TransactionCategorizer.load(tmp_path)
    assert loaded.predict(["CB MONOPRIX SOUSSE"]) == model.predict(["CB MONOPRIX SOUSSE"])


def test_missing_categorizer_is_reported(tmp_path: Path) -> None:
    with pytest.raises(ModelIntegrityError, match="not found"):
        TransactionCategorizer.load(tmp_path)


def test_categorize_endpoint(model: TransactionCategorizer) -> None:
    with TestClient(app) as client:
        client.app.state.categorizer = model  # type: ignore[attr-defined]
        body = {"transactions": [{"id": "t1", "description": "PRLV SONEDE EAU"}]}
        response = client.post("/v1/categorize", json=body, headers=HEADERS)
    assert response.status_code == 200
    result = response.json()["results"][0]
    assert result["id"] == "t1"
    assert result["category"] == "utilities"
    assert len(result["alternatives"]) == 2


def test_categorize_endpoint_without_model_returns_503() -> None:
    with TestClient(app) as client:
        client.app.state.categorizer = None  # type: ignore[attr-defined]
        body = {"transactions": [{"id": "t1", "description": "NETFLIX.COM"}]}
        response = client.post("/v1/categorize", json=body, headers=HEADERS)
    assert response.status_code == 503


def test_categorize_endpoint_limits_the_batch(model: TransactionCategorizer) -> None:
    with TestClient(app) as client:
        client.app.state.categorizer = model  # type: ignore[attr-defined]
        empty = client.post("/v1/categorize", json={"transactions": []}, headers=HEADERS)
        items = [{"id": str(i), "description": "CB SHELL"} for i in range(501)]
        too_many = client.post("/v1/categorize", json={"transactions": items}, headers=HEADERS)
    assert empty.status_code == 400
    assert too_many.status_code == 400
