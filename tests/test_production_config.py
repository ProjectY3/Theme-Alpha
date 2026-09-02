import os
import subprocess
import sys
import tempfile
import types
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parent.parent

package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)


@contextmanager
def runtime_environment(
    *,
    database_path=None,
    cors_origins=None,
    admin_token="test-admin-token-0123456789abcdefghi",
    environment="production",
):
    names = (
        "THEME_ALPHA_DB_PATH",
        "THEME_ALPHA_CORS_ORIGINS",
        "THEME_ALPHA_ADMIN_TOKEN",
        "THEME_ALPHA_ENV",
    )
    original = {name: os.environ.get(name) for name in names}
    try:
        values = {
            "THEME_ALPHA_DB_PATH": database_path,
            "THEME_ALPHA_CORS_ORIGINS": cors_origins,
            "THEME_ALPHA_ADMIN_TOKEN": admin_token,
            "THEME_ALPHA_ENV": environment,
        }
        for name, value in values.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value
        yield
    finally:
        for name, value in original.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value


class DatabaseRuntimeConfigTests(unittest.TestCase):
    def test_database_path_is_required(self):
        from theme_alpha.api.runtime_config import ProductionConfigurationError, validate_database_path

        for value in (None, "", "   "):
            with self.subTest(value=value):
                with self.assertRaisesRegex(
                    ProductionConfigurationError, "THEME_ALPHA_DB_PATH is required"
                ):
                    validate_database_path(value)

    def test_database_path_must_be_absolute_existing_regular_file(self):
        from theme_alpha.api.runtime_config import ProductionConfigurationError, validate_database_path

        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            missing = root / "missing.db"

            with self.assertRaisesRegex(ProductionConfigurationError, "absolute path"):
                validate_database_path("data/theme_alpha.db")
            with self.assertRaisesRegex(ProductionConfigurationError, "does not exist"):
                validate_database_path(str(missing))
            self.assertFalse(missing.exists())
            with self.assertRaisesRegex(ProductionConfigurationError, "regular file"):
                validate_database_path(str(root))

    def test_existing_database_file_is_accepted_without_initialization(self):
        from theme_alpha.api.runtime_config import load_runtime_config
        from theme_alpha.database import db

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "runtime.db"
            database_path.touch()
            with runtime_environment(
                database_path=str(database_path),
                cors_origins="https://research.example.invalid",
            ), patch.object(db, "init_db") as init_db:
                config = load_runtime_config()

        self.assertEqual(config.database_path, database_path.resolve())
        init_db.assert_not_called()


class CorsRuntimeConfigTests(unittest.TestCase):
    def test_cors_allowlist_is_required(self):
        from theme_alpha.api.runtime_config import ProductionConfigurationError, parse_cors_origins

        for value in (None, "", " ,  , "):
            with self.subTest(value=value):
                with self.assertRaisesRegex(
                    ProductionConfigurationError,
                    "THEME_ALPHA_CORS_ORIGINS is required",
                ):
                    parse_cors_origins(value)

    def test_cors_allowlist_normalizes_explicit_http_origins(self):
        from theme_alpha.api.runtime_config import parse_cors_origins

        origins = parse_cors_origins(
            " https://app.example.invalid/, http://localhost:3000/// "
        )

        self.assertEqual(
            origins,
            (
                "https://app.example.invalid",
                "http://localhost:3000",
            ),
        )

    def test_cors_allowlist_rejects_wildcards_and_invalid_origins(self):
        from theme_alpha.api.runtime_config import ProductionConfigurationError, parse_cors_origins

        invalid_values = (
            "*",
            "https://*.example.invalid",
            "example.invalid",
            "ftp://example.invalid",
            "https://example.invalid/path",
            "https://example.invalid?query=1",
            "https://example.invalid#fragment",
            "https://user@example.invalid",
        )
        for value in invalid_values:
            with self.subTest(value=value):
                with self.assertRaises(ProductionConfigurationError):
                    parse_cors_origins(value)


class AdminTokenRuntimeConfigTests(unittest.TestCase):
    def test_admin_token_rejects_short_non_ascii_or_whitespace_values(self):
        from theme_alpha.api.runtime_config import (
            ProductionConfigurationError,
            validate_admin_token,
        )

        for value in ("a" * 31, "a" * 31 + "密", "a" * 31 + " "):
            with self.subTest(length=len(value)):
                with self.assertRaises(ProductionConfigurationError):
                    validate_admin_token(value)

    def test_admin_token_accepts_long_random_style_ascii_value(self):
        from theme_alpha.api.runtime_config import validate_admin_token

        token = "nP7_2gK9-vR4.sQ8~xL6mC3dF1hJ5wZ0"
        self.assertEqual(validate_admin_token(token), token)

    def test_committed_example_admin_token_is_valid_but_obviously_placeholder(self):
        from theme_alpha.api.runtime_config import validate_admin_token

        example = (ROOT / ".env.example").read_text(encoding="utf-8")
        token_line = next(
            line for line in example.splitlines()
            if line.startswith("THEME_ALPHA_ADMIN_TOKEN=")
        )
        token = token_line.partition("=")[2]
        readme = (ROOT / "README.md").read_text(encoding="utf-8")

        self.assertEqual(validate_admin_token(token), token)
        self.assertGreaterEqual(len(token), 32)
        self.assertIn("replace", token.lower())
        self.assertIn(f'export THEME_ALPHA_ADMIN_TOKEN="{token}"', readme)


class RuntimeEnvironmentConfigTests(unittest.TestCase):
    def test_runtime_environment_is_required(self):
        from theme_alpha.api.runtime_config import (
            ProductionConfigurationError,
            load_runtime_config,
        )

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "runtime.db"
            database_path.touch()
            base_environment = {
                "THEME_ALPHA_DB_PATH": str(database_path),
                "THEME_ALPHA_CORS_ORIGINS": "https://research.example.invalid",
                "THEME_ALPHA_ADMIN_TOKEN": "test-admin-token-0123456789abcdefghi",
            }
            for value in (None, "", "   "):
                environment = dict(base_environment)
                if value is not None:
                    environment["THEME_ALPHA_ENV"] = value
                with self.subTest(value=value):
                    with self.assertRaisesRegex(
                        ProductionConfigurationError,
                        "THEME_ALPHA_ENV is required",
                    ):
                        load_runtime_config(environment)

    def test_explicit_production_environment_remains_supported(self):
        from theme_alpha.api.runtime_config import load_runtime_config

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "runtime.db"
            database_path.touch()
            config = load_runtime_config(
                {
                    "THEME_ALPHA_DB_PATH": str(database_path),
                    "THEME_ALPHA_CORS_ORIGINS": "https://research.example.invalid",
                    "THEME_ALPHA_ADMIN_TOKEN": "test-admin-token-0123456789abcdefghi",
                    "THEME_ALPHA_ENV": " production ",
                }
            )

        self.assertEqual(config.environment, "production")
        self.assertFalse(config.docs_enabled)


class SecretConfigurationFileTests(unittest.TestCase):
    def test_root_gitignore_covers_local_environment_variants_only(self):
        expected_ignored = (".env", ".env.local", ".env.production")
        for path in expected_ignored:
            with self.subTest(path=path):
                result = subprocess.run(
                    ["git", "check-ignore", "--no-index", "--quiet", "--", path],
                    cwd=ROOT,
                    check=False,
                )
                self.assertEqual(result.returncode, 0)

        example_result = subprocess.run(
            ["git", "check-ignore", "--no-index", "--quiet", "--", ".env.example"],
            cwd=ROOT,
            check=False,
        )
        self.assertEqual(example_result.returncode, 1)

    def test_public_environment_example_does_not_expose_delivery_configuration(self):
        source = (ROOT / ".env.example").read_text(encoding="utf-8")
        self.assertNotIn("FEISHU", source.upper())
        self.assertNotIn("WEBHOOK", source.upper())


class FastApiProductionConfigTests(unittest.TestCase):
    def test_requirements_pin_verified_fastapi_and_starlette_versions(self):
        requirements = (ROOT / "requirements.txt").read_text(encoding="utf-8")

        self.assertRegex(requirements, r"(?m)^fastapi==0\.133\.1$")
        self.assertRegex(requirements, r"(?m)^starlette==1\.3\.1$")

    def test_requirements_declare_direct_requests_dependency(self):
        requirements = (ROOT / "requirements.txt").read_text(encoding="utf-8")

        self.assertRegex(requirements, r"(?m)^requests>=2\.31\.0,<3\.0\.0$")

    def test_app_uses_public_opportunity_research_positioning(self):
        from theme_alpha.api.app import create_app

        application = create_app()

        self.assertIn("AI Opportunity Research System", application.description)
        self.assertNotIn("选股系统", application.description)

    def test_app_import_is_safe_but_startup_fails_without_runtime_config(self):
        from theme_alpha.api.app import create_app
        from theme_alpha.api.runtime_config import ProductionConfigurationError

        with runtime_environment():
            application = create_app()
            with self.assertRaises(ProductionConfigurationError):
                with TestClient(application):
                    pass

    def test_app_starts_with_valid_runtime_config_and_preserves_get_routes(self):
        from theme_alpha.api.app import create_app

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "runtime.db"
            database_path.touch()
            with runtime_environment(
                database_path=str(database_path),
                cors_origins="https://research.example.invalid/",
            ):
                application = create_app()
                with TestClient(application) as client:
                    response = client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        get_paths = {
            route.path
            for route in application.routes
            if "GET" in getattr(route, "methods", set())
        }
        self.assertIn("/health", get_paths)
        self.assertTrue(any(path.startswith("/themes") for path in get_paths))

    def test_evidence_route_uses_validated_lifespan_runtime_config(self):
        from theme_alpha.api.app import create_app

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "runtime.db"
            database_path.touch()
            with runtime_environment(
                database_path=str(database_path),
                cors_origins="https://research.example.invalid",
                environment="test",
            ):
                application = create_app()
                with TestClient(application) as client:
                    response = client.get(
                        "/themes/AI/evidence",
                        params={"date": "2026-08-10", "code": "300308"},
                    )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["state"], "empty")

    def test_evidence_route_with_missing_or_invalid_runtime_config_fails_closed(self):
        from fastapi import FastAPI
        from theme_alpha.api.routers import research

        invalid_states = (("missing", None), ("mapping", {}), ("object", object()))
        for label, invalid_state in invalid_states:
            with self.subTest(state=label):
                application = FastAPI()
                application.add_exception_handler(
                    research.EvidenceApiError,
                    research.evidence_error_handler,
                )
                application.include_router(research.router, prefix="/themes")
                if label != "missing":
                    application.state.runtime_config = invalid_state

                with TestClient(application, raise_server_exceptions=False) as client:
                    response = client.get(
                        "/themes/AI/evidence",
                        params={"date": "2026-08-10", "code": "002049"},
                    )

                self.assertEqual(response.status_code, 500)
                payload = response.json()
                self.assertEqual(
                    payload["error"]["code"],
                    "EVIDENCE_CONFIG_INVALID",
                )
                self.assertNotIn("detail", payload)

    def test_app_uses_explicit_cors_allowlist_and_server_only_write_auth(self):
        source = (ROOT / "api" / "app.py").read_text(encoding="utf-8")

        self.assertNotIn('allow_origins=["*"]', source)
        self.assertIn("CORSMiddleware", source)
        self.assertIn("AdminWriteGuardMiddleware", source)
        self.assertNotIn("HTTPBearer", source)


if __name__ == "__main__":
    unittest.main()
