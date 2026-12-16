# Kairos AI engine (Step 14). Build context: services/ai-engine.

# ---- Stage 1: install the locked dependencies and train the models ----
FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.11.32 /uv /bin/uv
# Use the Python of the image; copy files instead of linking them into the virtualenv.
# UV_HTTP_TIMEOUT: 5 minutes instead of 30 s per download, for slow networks.
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_HTTP_TIMEOUT=300
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
# Cache mount: downloaded packages stay on this computer between builds (not in the image).
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev
COPY app app
# The models are trained here, from synthetic data, like on a laptop: they are part of the
# image but never of the Git repository (ADR 0018). Training does not call the API, but the
# configuration requires a key: a placeholder, for this command only (not kept in the image).
RUN AI_ENGINE_API_KEY=placeholder-for-training-only-not-a-secret .venv/bin/python -m app.train

# ---- Stage 2: the virtualenv, the code and the models only (no uv, no build tools) ----
FROM python:3.14-slim
ENV PATH="/app/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
  AI_ENGINE_ENV=production AI_ENGINE_HOST=0.0.0.0
RUN useradd --system --uid 10001 --no-create-home kairos
WORKDIR /app
COPY --from=build /app/.venv .venv
COPY --from=build /app/app app
COPY --from=build /app/models models
USER kairos
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request, sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)"]
CMD ["python", "-m", "app"]
