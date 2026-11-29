"""FastAPI application factory and routes."""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Request, Response
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.config import get_settings
from app.errors import ApiError, register_error_handlers
from app.login.features import LoginFeatures, to_vector
from app.login.model import LoginAnomalyModel, ModelIntegrityError
from app.security import require_api_key

SERVICE_NAME = "kairos-ai-engine"
# Uvicorn configures this logger: messages appear with the server logs.
logger = logging.getLogger("uvicorn.error")


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ModelInfo(CamelModel):
    name: str
    version: str
    trained_at: str


class ModelsResponse(CamelModel):
    models: list[ModelInfo]


class LoginScoreResponse(CamelModel):
    model: str
    model_version: str
    anomaly_score: float
    is_anomaly: bool
    unusual_features: list[str]


def get_login_model(request: Request) -> LoginAnomalyModel:
    model: LoginAnomalyModel | None = request.app.state.login_model
    if model is None:
        # The API falls back to its rules when the model is unavailable (Step 8e).
        raise ApiError(503, "model_unavailable", "The login model is not loaded.")
    return model


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Loads the models once at startup. A missing model never prevents startup."""
    try:
        app.state.login_model = LoginAnomalyModel.load(get_settings().models_dir)
        logger.info("login model loaded (version %s)", app.state.login_model.metadata["version"])
    except ModelIntegrityError as error:
        app.state.login_model = None
        logger.warning("login model not loaded: %s", error)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    is_production = settings.env == "production"

    app = FastAPI(
        title="Kairos AI engine",
        version="0.1.0",
        lifespan=lifespan,
        # Interactive docs help during development; never exposed in production.
        docs_url=None if is_production else "/docs",
        redoc_url=None,
        openapi_url=None if is_production else "/openapi.json",
    )
    app.state.login_model = None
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

    @v1.get("/models", response_model=ModelsResponse, response_model_by_alias=True)
    def list_models(request: Request) -> ModelsResponse:
        """Models currently loaded in memory, with their version."""
        loaded: list[ModelInfo] = []
        model: LoginAnomalyModel | None = request.app.state.login_model
        if model is not None:
            loaded.append(
                ModelInfo(
                    name=str(model.metadata["name"]),
                    version=str(model.metadata["version"]),
                    trained_at=str(model.metadata["trainedAt"]),
                )
            )
        return ModelsResponse(models=loaded)

    @v1.post("/score/login", response_model=LoginScoreResponse, response_model_by_alias=True)
    def score_login(
        features: LoginFeatures,
        model: Annotated[LoginAnomalyModel, Depends(get_login_model)],
    ) -> LoginScoreResponse:
        """Anomaly score of a login attempt from its security features (Step 7b-2)."""
        result = model.score(to_vector(features))
        return LoginScoreResponse(
            model=str(model.metadata["name"]),
            model_version=str(model.metadata["version"]),
            anomaly_score=result.anomaly_score,
            is_anomaly=result.is_anomaly,
            unusual_features=result.unusual_features,
        )

    app.include_router(v1)
    return app


app = create_app()
