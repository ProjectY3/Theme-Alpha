"""Theme Alpha FastAPI 应用入口"""
from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from theme_alpha.api.routers import themes, market, signals, stocks, reports, assistant, research
from theme_alpha.api.security import ADMIN_TOKEN_HEADER, AdminWriteGuardMiddleware
from theme_alpha.api.runtime_config import (
    ProductionConfigurationError,
    load_runtime_config,
    parse_cors_origins,
    parse_runtime_environment,
)
from theme_alpha.database import db as database_db


def _configured_cors_origins() -> tuple[str, ...]:
    try:
        return parse_cors_origins(os.environ.get("THEME_ALPHA_CORS_ORIGINS"))
    except ProductionConfigurationError:
        # Keep module imports safe for tooling and router tests. Startup validation
        # still fails closed before the service accepts requests.
        return ()


def create_app() -> FastAPI:
    cors_origins = _configured_cors_origins()
    environment = parse_runtime_environment(os.environ.get("THEME_ALPHA_ENV"))
    docs_enabled = environment in {"development", "test"}

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        runtime_config = load_runtime_config()
        if runtime_config.cors_origins != cors_origins:
            raise ProductionConfigurationError(
                "THEME_ALPHA_CORS_ORIGINS must be set before the app is created"
            )
        if runtime_config.environment != environment:
            raise ProductionConfigurationError(
                "THEME_ALPHA_ENV must be set before the app is created"
            )
        database_db.init_db()
        application.state.runtime_config = runtime_config
        yield

    application = FastAPI(
        title="Theme Alpha API",
        description="Theme Alpha — AI Opportunity Research System API",
        version="1.2.0",
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )
    application.add_exception_handler(research.EvidenceApiError, research.evidence_error_handler)

    application.add_middleware(AdminWriteGuardMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(cors_origins),
        allow_credentials=True,
        allow_methods=["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Accept", "Content-Type", ADMIN_TOKEN_HEADER],
    )

    application.include_router(themes.router, prefix="/themes", tags=["themes"])
    application.include_router(market.router, prefix="/market", tags=["market"])
    application.include_router(signals.router, prefix="/signals", tags=["signals"])
    application.include_router(stocks.router, prefix="/stocks", tags=["stocks"])
    application.include_router(reports.router, prefix="/daily-report", tags=["reports"])
    application.include_router(assistant.router, prefix="/assistant", tags=["assistant"])
    application.include_router(research.router, prefix="/themes", tags=["research-evidence"])

    @application.get("/health")
    def health_check():
        return {"status": "ok"}

    return application


app = create_app()
