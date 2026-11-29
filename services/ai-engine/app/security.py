"""Service-to-service authentication: only the Kairos API may call the scoring routes."""

import hashlib
import hmac
from typing import Annotated

from fastapi import Header

from app.config import get_settings
from app.errors import ApiError


def _digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def require_api_key(x_api_key: Annotated[str | None, Header()] = None) -> None:
    """Constant-time comparison of SHA-256 digests (same length, no timing leak)."""
    expected = _digest(get_settings().api_key.get_secret_value())
    if x_api_key is None or not hmac.compare_digest(_digest(x_api_key), expected):
        raise ApiError(401, "invalid_api_key", "A valid API key is required.")
