"""FastAPI application factory and routes."""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.artifacts import ModelIntegrityError
from app.config import get_settings
from app.errors import ApiError, register_error_handlers
from app.login.features import LoginFeatures, to_vector
from app.login.model import LoginAnomalyModel
from app.security import require_api_key
from app.transactions.categorizer import TransactionCategorizer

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


class TransactionLabel(CamelModel):
    id: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=1, max_length=200)


class CategorizeRequest(CamelModel):
    transactions: list[TransactionLabel] = Field(min_length=1, max_length=500)


class Alternative(CamelModel):
    category: str
    confidence: float


class CategoryResult(CamelModel):
    id: str
    category: str | None
    confidence: float
    alternatives: list[Alternative]


class CategorizeResponse(CamelModel):
    model: str
    model_version: str
    results: list[CategoryResult]


def get_login_model(request: Request) -> LoginAnomalyModel:
    model: LoginAnomalyModel | None = request.app.state.login_model
    if model is None:
        # The API falls back to its rules when the model is unavailable (Step 8e).
        raise ApiError(503, "model_unavailable", "The login model is not loaded.")
    return model


def get_categorizer(request: Request) -> TransactionCategorizer:
    model: TransactionCategorizer | None = request.app.state.categorizer
    if model is None:
        raise ApiError(503, "model_unavailable", "The transaction categorizer is not loaded.")
    return model


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Loads the models once at startup. A missing model never prevents startup."""
    directory = get_settings().models_dir
    for attribute, label, loader in (
        ("login_model", "login model", LoginAnomalyModel.load),
        ("categorizer", "transaction categorizer", TransactionCategorizer.load),
    ):
        try:
            model = loader(directory)
            setattr(app.state, attribute, model)
            logger.info("%s loaded (version %s)", label, model.metadata["version"])
        except ModelIntegrityError as error:
            setattr(app.state, attribute, None)
            logger.warning("%s not loaded: %s", label, error)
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
    app.state.categorizer = None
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
        loaded = [
            ModelInfo(
                name=str(model.metadata["name"]),
                version=str(model.metadata["version"]),
                trained_at=str(model.metadata["trainedAt"]),
            )
            for model in (request.app.state.login_model, request.app.state.categorizer)
            if model is not None
        ]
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

    @v1.post("/categorize", response_model=CategorizeResponse, response_model_by_alias=True)
    def categorize(
        body: CategorizeRequest,
        model: Annotated[TransactionCategorizer, Depends(get_categorizer)],
    ) -> CategorizeResponse:
        """Spending category of each statement label (null when too ambiguous)."""
        predictions = model.predict([item.description for item in body.transactions])
        return CategorizeResponse(
            model=str(model.metadata["name"]),
            model_version=str(model.metadata["version"]),
            results=[
                CategoryResult(
                    id=item.id,
                    category=prediction.category,
                    confidence=prediction.confidence,
                    alternatives=[
                        Alternative(category=name, confidence=value)
                        for name, value in prediction.alternatives
                    ],
                )
                for item, prediction in zip(body.transactions, predictions, strict=True)
            ],
        )

    app.include_router(v1)
    return app


app = create_app()
