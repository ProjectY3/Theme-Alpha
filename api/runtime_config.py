"""Fail-closed validation for the FastAPI production runtime."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit


class ProductionConfigurationError(RuntimeError):
    """Raised when required FastAPI production configuration is invalid."""


@dataclass(frozen=True)
class RuntimeConfig:
    database_path: Path
    cors_origins: tuple[str, ...]
    admin_token: str
    environment: str
    docs_enabled: bool


def validate_admin_token(value: str | None) -> str:
    normalized = value.strip() if isinstance(value, str) else ""
    if not normalized:
        raise ProductionConfigurationError("THEME_ALPHA_ADMIN_TOKEN is required")
    if (
        len(normalized) < 32
        or not normalized.isascii()
        or any(not 33 <= ord(character) <= 126 for character in normalized)
    ):
        raise ProductionConfigurationError("THEME_ALPHA_ADMIN_TOKEN is invalid")
    return normalized


def parse_runtime_environment(value: str | None) -> str:
    normalized = value.strip().lower() if isinstance(value, str) else "production"
    normalized = normalized or "production"
    if normalized not in {"production", "development", "test"}:
        raise ProductionConfigurationError(
            "THEME_ALPHA_ENV must be production, development, or test"
        )
    return normalized


def validate_database_path(value: str | None) -> Path:
    normalized = value.strip() if isinstance(value, str) else ""
    if not normalized:
        raise ProductionConfigurationError("THEME_ALPHA_DB_PATH is required")

    path = Path(normalized)
    if not path.is_absolute():
        raise ProductionConfigurationError(
            "THEME_ALPHA_DB_PATH must be an absolute path"
        )
    if not path.exists():
        raise ProductionConfigurationError(
            f"THEME_ALPHA_DB_PATH does not exist: {path}"
        )
    if not path.is_file():
        raise ProductionConfigurationError(
            f"THEME_ALPHA_DB_PATH must be a regular file: {path}"
        )

    return path.resolve(strict=True)


def parse_cors_origins(value: str | None) -> tuple[str, ...]:
    raw_origins = value.split(",") if isinstance(value, str) else []
    origins = []
    for raw_origin in raw_origins:
        origin = raw_origin.strip().rstrip("/")
        if not origin:
            continue
        if "*" in origin:
            raise ProductionConfigurationError(
                "THEME_ALPHA_CORS_ORIGINS must not contain wildcards"
            )

        parsed = urlsplit(origin)
        try:
            parsed.port
        except ValueError as exc:
            raise ProductionConfigurationError(
                f"Invalid CORS origin: {origin}"
            ) from exc

        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path
            or parsed.query
            or parsed.fragment
        ):
            raise ProductionConfigurationError(
                f"Invalid CORS origin: {origin}"
            )
        if origin not in origins:
            origins.append(origin)

    if not origins:
        raise ProductionConfigurationError(
            "THEME_ALPHA_CORS_ORIGINS is required"
        )

    return tuple(origins)


def load_runtime_config(
    environ: Mapping[str, str] | None = None,
) -> RuntimeConfig:
    source = os.environ if environ is None else environ
    environment_value = source.get("THEME_ALPHA_ENV")
    if not isinstance(environment_value, str) or not environment_value.strip():
        raise ProductionConfigurationError("THEME_ALPHA_ENV is required")
    environment = parse_runtime_environment(environment_value)
    return RuntimeConfig(
        database_path=validate_database_path(source.get("THEME_ALPHA_DB_PATH")),
        cors_origins=parse_cors_origins(source.get("THEME_ALPHA_CORS_ORIGINS")),
        admin_token=validate_admin_token(source.get("THEME_ALPHA_ADMIN_TOKEN")),
        environment=environment,
        docs_enabled=environment in {"development", "test"},
    )
