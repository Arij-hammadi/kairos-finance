from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings, format_errors
from app.main import app
from tests.conftest import TEST_API_KEY

client = TestClient(app)


def test_health_is_public() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "kairos-ai-engine"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "no-store"


def test_scoring_routes_require_the_api_key() -> None:
    response = client.get("/v1/models")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_api_key"


def test_wrong_api_key_is_rejected() -> None:
    response = client.get("/v1/models", headers={"X-Api-Key": "wrong"})
    assert response.status_code == 401


def test_valid_api_key_is_accepted() -> None:
    response = client.get("/v1/models", headers={"X-Api-Key": TEST_API_KEY})
    assert response.status_code == 200
    assert response.json() == {"models": []}


def test_unknown_route_uses_the_error_format() -> None:
    response = client.get("/nope")
    assert response.status_code == 404
    assert response.json() == {"error": {"code": "not_found", "message": "Route not found."}}


def test_short_api_key_is_rejected_without_leaking_it() -> None:
    secret = "too-short-secret"
    try:
        Settings(api_key=secret, _env_file=None)  # type: ignore[call-arg]
    except ValidationError as error:
        report = "\n".join(format_errors(error))
        assert "AI_ENGINE_API_KEY" in report
        assert secret not in report
    else:
        raise AssertionError("a short API key must be rejected")
