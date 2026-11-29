"""Entry point: `python -m app` starts the server with the validated settings."""

import uvicorn

from app.config import get_settings


def main() -> None:
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level,
        reload=settings.env == "development",
        # Do not trust X-Forwarded-* headers: the service is called directly by the API.
        proxy_headers=False,
        server_header=False,
    )


if __name__ == "__main__":
    main()
