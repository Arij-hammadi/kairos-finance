"""FastAPI application factory and routes."""

from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Depends, FastAPI, Request, Response

from app.config import get_settings
from app.errors import register_error_handlers
from app.security import require_api_key

SERVICE_NAME = "kairos-ai-engine"


def create_app() -> FastAPI:
    settings = get_settings()
    is_production = settings.env == "production"

    app = FastAPI(
        title="Kairos AI engine",
        version="0.1.0",
        # Interactive docs help during development; never exposed in production.
        docs_url=None if is_production else "/docs",
        redoc_url=None,
        openapi_url=None if is_production else "/openapi.json",
    )
    register_error_handlers(app)

    @app.middleware("http")
    async def security_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/health")
    def health() -> dict[str, str]:
        """Liveness probe (no secret needed, reveals nothing sensitive)."""
        return {"status": "ok", "service": SERVICE_NAME}

    # Every scoring route lives under /v1 and requires the API key.
    v1 = APIRouter(prefix="/v1", dependencies=[Depends(require_api_key)])

    @v1.get("/models")
    def list_models() -> dict[str, list[str]]:
        """Models loaded in memory (filled in Step 8b and 8c)."""
        return {"models": []}

    app.include_router(v1)
    return app


app = create_app()
