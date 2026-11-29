"""Configuration: validated once at startup, fail fast, never print secret values."""

import sys
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from environment variables prefixed AI_ENGINE_ (or a local .env file)."""

    model_config = SettingsConfigDict(
        env_prefix="AI_ENGINE_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    env: Literal["development", "test", "production"] = "development"
    # Loopback only by default: the service is internal, never exposed to browsers.
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    log_level: Literal["critical", "error", "warning", "info", "debug"] = "info"
    # Shared secret presented by the Kairos API in X-Api-Key. Required: no default.
    api_key: SecretStr = Field(min_length=32)
    # Trained model files (produced locally by the training scripts, never committed).
    models_dir: Path = Path("models")


def format_errors(error: ValidationError) -> list[str]:
    """Names and reasons only: pydantic messages can contain the rejected value."""
    lines = []
    for issue in error.errors(include_input=False, include_url=False):
        name = "AI_ENGINE_" + "_".join(str(part) for part in issue["loc"]).upper()
        lines.append(f"  - {name}: {issue['msg']}")
    return lines


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    try:
        return Settings()  # type: ignore[call-arg]  # values come from the environment
    except ValidationError as error:
        print("[config] Invalid environment configuration:", file=sys.stderr)
        print("\n".join(format_errors(error)), file=sys.stderr)
        sys.exit(1)
