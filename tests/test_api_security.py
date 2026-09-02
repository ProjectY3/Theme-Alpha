import hashlib
import io
import os
import sys
import tempfile
import types
import unittest
from contextlib import ExitStack, contextmanager, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pandas as pd
from fastapi.testclient import TestClient
from starlette.requests import Request


ROOT = Path(__file__).resolve().parent.parent

package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)

ADMIN_TOKEN = "phase1b-test-admin-token-0123456789abcdef"
ADMIN_HEADER = "X-Theme-Alpha-Admin-Token"


@contextmanager
def api_environment(database_path: Path, *, environment="production", token=ADMIN_TOKEN):
    names = (
        "THEME_ALPHA_DB_PATH",
        "THEME_ALPHA_CORS_ORIGINS",
        "THEME_ALPHA_ADMIN_TOKEN",
        "THEME_ALPHA_ENV",
    )
    original = {name: os.environ.get(name) for name in names}
    values = {
        "THEME_ALPHA_DB_PATH": str(database_path),
        "THEME_ALPHA_CORS_ORIGINS": "https://research.example.invalid",
        "THEME_ALPHA_ADMIN_TOKEN": token,
        "THEME_ALPHA_ENV": environment,
    }
    try:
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


@contextmanager
def application_client(*, environment="production", token=ADMIN_TOKEN):
    from theme_alpha.api.app import create_app
    from theme_alpha.database import db

    with tempfile.TemporaryDirectory() as temp_dir:
        database_path = Path(temp_dir) / "api.db"
        database_path.touch()
        with api_environment(database_path, environment=environment, token=token):
            db.init_db()
            application = create_app()
            with TestClient(application) as client:
                yield application, client, database_path


class ProductionSecurityConfigTests(unittest.TestCase):
    def test_production_startup_fails_closed_without_admin_token(self):
        from theme_alpha.api.app import create_app
        from theme_alpha.api.runtime_config import ProductionConfigurationError

        for token in (None, "", "   "):
            with self.subTest(token=token), tempfile.TemporaryDirectory() as temp_dir:
                database_path = Path(temp_dir) / "api.db"
                database_path.touch()
                with api_environment(database_path, token=token):
                    application = create_app()
                    with self.assertRaises(ProductionConfigurationError):
                        with TestClient(application):
                            pass

    def test_application_startup_initializes_schema_once(self):
        from theme_alpha.api.app import create_app
        from theme_alpha.database import db

        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "api.db"
            database_path.touch()
            with api_environment(database_path), patch.object(
                db, "init_db", wraps=db.init_db
            ) as init_db:
                with TestClient(create_app()) as client:
                    self.assertEqual(client.get("/health").status_code, 200)

        init_db.assert_called_once_with()

    def test_production_docs_are_closed_and_development_docs_are_explicit(self):
        with application_client(environment="production") as (_, client, _):
            for path in ("/docs", "/redoc", "/openapi.json"):
                self.assertEqual(client.get(path).status_code, 404, path)

        with application_client(environment="development") as (_, client, _):
            self.assertEqual(client.get("/docs").status_code, 200)
            self.assertEqual(client.get("/openapi.json").status_code, 200)


class MalformedCredentialTests(unittest.IsolatedAsyncioTestCase):
    async def test_non_ascii_raw_header_is_rejected_without_route_or_echo(self):
        from unittest.mock import AsyncMock

        from theme_alpha.api.security import AdminWriteGuardMiddleware

        application = SimpleNamespace(
            state=SimpleNamespace(
                runtime_config=SimpleNamespace(admin_token=ADMIN_TOKEN)
            )
        )
        request = Request(
            {
                "type": "http",
                "method": "POST",
                "path": "/assistant/run",
                "headers": [(ADMIN_HEADER.lower().encode("ascii"), b"\xff")],
                "app": application,
            }
        )
        route = AsyncMock()
        output = io.StringIO()

        with redirect_stdout(output):
            try:
                response = await AdminWriteGuardMiddleware(application).dispatch(
                    request, route
                )
            except Exception as exc:  # pragma: no cover - documents the old bug
                self.fail(f"malformed credential raised {type(exc).__name__}")

        self.assertEqual(response.status_code, 401)
        route.assert_not_awaited()
        self.assertNotIn("ÿ", response.body.decode("utf-8"))
        self.assertNotIn("ÿ", output.getvalue())


class UnsafeMethodGuardTests(unittest.TestCase):
    WRITE_PATHS = (
        "/themes/strength/refresh",
        "/themes/AI/refresh",
        "/market/refresh",
        "/signals/generate/AI",
        "/assistant/messages/1/read",
        "/assistant/generate",
        "/assistant/run?push=true",
    )

    @contextmanager
    def patched_write_dependencies(self):
        from theme_alpha.api.routers import assistant, market, signals, themes

        with ExitStack() as stack:
            mocks = {
                "theme_strength": stack.enter_context(
                    patch.object(
                        themes,
                        "build_and_save_theme_strength",
                        return_value=pd.DataFrame([{"theme": "AI"}]),
                    )
                ),
                "theme_refresh": stack.enter_context(
                    patch.object(themes, "_run_refresh", return_value=None)
                ),
                "market": stack.enter_context(
                    patch.object(market, "evaluate_market", return_value={"status": "GREEN"})
                ),
                "signals": stack.enter_context(
                    patch.object(signals, "run_all_signals", return_value={"buy": [], "sell": [], "risk": []})
                ),
                "ack": stack.enter_context(
                    patch.object(assistant, "mark_assistant_message_read", return_value=True)
                ),
                "build": stack.enter_context(
                    patch.object(assistant, "build_assistant_messages", return_value=[])
                ),
                "push": stack.enter_context(
                    patch.object(assistant, "push_unpushed_assistant_messages", return_value=False)
                ),
            }
            yield mocks

    def test_every_current_unsafe_route_rejects_missing_and_wrong_token(self):
        with self.patched_write_dependencies() as mocks, application_client() as (
            application,
            client,
            _,
        ):
            unsafe_paths = {
                route.path
                for route in application.routes
                if getattr(route, "methods", set()) - {"GET", "HEAD", "OPTIONS"}
            }
            self.assertEqual(
                unsafe_paths,
                {
                    "/themes/strength/refresh",
                    "/themes/{name}/refresh",
                    "/market/refresh",
                    "/signals/generate/{theme}",
                    "/assistant/messages/{message_id}/read",
                    "/assistant/generate",
                    "/assistant/run",
                },
            )
            for path in self.WRITE_PATHS:
                with self.subTest(path=path, credential="missing"):
                    self.assertEqual(client.post(path).status_code, 401)
                with self.subTest(path=path, credential="wrong"):
                    self.assertEqual(
                        client.post(path, headers={ADMIN_HEADER: "wrong"}).status_code,
                        401,
                    )

        for mocked_dependency in mocks.values():
            mocked_dependency.assert_not_called()

    def test_correct_token_preserves_write_success_responses(self):
        headers = {ADMIN_HEADER: ADMIN_TOKEN}
        with self.patched_write_dependencies() as mocks, application_client() as (_, client, _):
            self.assertEqual(
                client.post("/themes/strength/refresh", headers=headers).json(),
                {"status": "ok", "themes": [{"theme": "AI"}]},
            )
            self.assertEqual(
                client.post("/themes/AI/refresh", headers=headers).json(),
                {"theme": "AI", "status": "started"},
            )
            self.assertEqual(
                client.post("/market/refresh", headers=headers).json(),
                {"status": "GREEN"},
            )
            self.assertEqual(
                client.post("/signals/generate/AI", headers=headers).json(),
                {"buy": [], "sell": [], "risk": []},
            )
            self.assertEqual(
                client.post("/assistant/messages/1/read", headers=headers).json(),
                {"ok": True, "id": 1},
            )
            self.assertEqual(
                client.post("/assistant/generate", headers=headers).json(),
                {"messages": [], "total": 0},
            )
            run_response = client.post(
                "/assistant/run?push=true", headers=headers
            ).json()

        self.assertEqual(run_response["generated"], 0)
        self.assertFalse(run_response["pushed"])
        self.assertEqual(run_response["session"], "auto")
        self.assertIn("summary", run_response)
        mocks["push"].assert_called_once_with(theme="AI", date=None)

    def test_authorized_assistant_run_defaults_to_generation_without_push(self):
        from theme_alpha.api.routers import assistant

        headers = {ADMIN_HEADER: ADMIN_TOKEN}
        summary = {"total": 1, "unread": 1}
        with patch.object(
            assistant,
            "build_assistant_messages",
            return_value=[{"id": 1}],
        ) as build, patch.object(
            assistant,
            "push_unpushed_assistant_messages",
            return_value=True,
        ) as push_messages, patch.object(
            assistant,
            "summarize_assistant_messages",
            return_value=summary,
        ) as summarize, application_client() as (_, client, _):
            response = client.post("/assistant/run", headers=headers)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"generated": 1, "pushed": False, "session": "auto", "summary": summary},
        )
        build.assert_called_once_with(theme="AI", date=None, session="auto", persist=True)
        summarize.assert_called_once_with(theme="AI", date=None)
        push_messages.assert_not_called()

    def test_unauthorized_assistant_run_never_writes_or_pushes(self):
        from theme_alpha.api.routers import assistant

        with patch.object(assistant, "build_assistant_messages") as build, patch.object(
            assistant, "push_unpushed_assistant_messages"
        ) as push_messages, application_client() as (_, client, _):
            response = client.post("/assistant/run?push=true")

        self.assertEqual(response.status_code, 401)
        build.assert_not_called()
        push_messages.assert_not_called()

    def test_internal_refresh_status_requires_admin_token(self):
        from theme_alpha.api.routers import themes

        themes._refresh_status.clear()
        with application_client() as (_, client, _):
            self.assertEqual(client.get("/themes/AI/refresh/status").status_code, 401)
            self.assertEqual(
                client.get(
                    "/themes/AI/refresh/status",
                    headers={ADMIN_HEADER: "wrong"},
                ).status_code,
                401,
            )
            allowed = client.get(
                "/themes/AI/refresh/status",
                headers={ADMIN_HEADER: ADMIN_TOKEN},
            )

        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.json(), {"theme": "AI", "status": "idle"})

    def test_rejection_is_generic_and_does_not_change_temp_database(self):
        output = io.StringIO()
        with application_client() as (_, client, database_path):
            before = hashlib.sha256(database_path.read_bytes()).hexdigest()
            with redirect_stdout(output):
                response = client.post(
                    "/assistant/run?push=true",
                    headers={ADMIN_HEADER: "sentinel-wrong-secret"},
                )
            after = hashlib.sha256(database_path.read_bytes()).hexdigest()

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json(), {"detail": "Administrative credentials required"})
        self.assertEqual(before, after)
        self.assertNotIn("sentinel-wrong-secret", response.text)
        self.assertNotIn("sentinel-wrong-secret", output.getvalue())


class PublicReadOnlyRequestTests(unittest.TestCase):
    def test_health_head_and_cors_preflight_are_not_blocked_by_admin_auth(self):
        with application_client() as (_, client, _):
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertNotEqual(client.head("/health").status_code, 401)
            preflight = client.options(
                "/assistant/run",
                headers={
                    "Origin": "https://research.example.invalid",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": ADMIN_HEADER,
                },
            )

        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(
            preflight.headers.get("access-control-allow-origin"),
            "https://research.example.invalid",
        )
        self.assertIn(
            ADMIN_HEADER.lower(),
            preflight.headers.get("access-control-allow-headers", "").lower(),
        )

    def test_public_get_handlers_do_not_reinitialize_schema(self):
        from theme_alpha.api.routers import assistant, market, signals, stocks, themes
        from theme_alpha.engines import advisor, daily_report

        targets = (assistant, market, signals, stocks, themes, advisor, daily_report)
        with application_client() as (_, client, _), ExitStack() as stack:
            init_mocks = [
                stack.enter_context(patch.object(target, "init_db", create=True))
                for target in targets
            ]
            responses = [
                client.get("/themes/strength"),
                client.get("/themes/AI/ranking"),
                client.get("/themes/AI/index"),
                client.get("/themes/AI/scores/history"),
                client.get("/market/status"),
                client.get("/signals"),
                client.get("/stocks/not-a-code"),
                client.get("/daily-report"),
                client.get("/daily-report/advisor"),
                client.get("/assistant/summary"),
                client.get("/assistant/messages"),
            ]

        self.assertTrue(all(response.status_code < 500 for response in responses))
        for init_db in init_mocks:
            init_db.assert_not_called()

    def test_engine_defaults_still_initialize_schema(self):
        from theme_alpha.engines import advisor, daily_report

        with patch.object(daily_report, "init_db") as daily_init, patch.object(
            daily_report, "_market_section", return_value={}
        ), patch.object(daily_report, "_theme_strength_section", return_value=[]), patch.object(
            daily_report, "_signals_section", return_value={}
        ), patch.object(daily_report, "_rating_changes_section", return_value={}), patch.object(
            daily_report, "_advisor_section", return_value=None
        ), patch.object(daily_report, "_analyst_insights_section", return_value=[]):
            daily_report.generate_daily_report(date="2026-08-10", theme="AI")
        daily_init.assert_called_once_with()

        with patch.object(advisor, "init_db") as advisor_init, patch.object(
            advisor,
            "collect_analyst_data_pack",
            return_value={"date": "2026-08-10", "error": "no data"},
        ), patch.object(advisor, "query_human_insights", return_value=pd.DataFrame()), patch.object(
            advisor, "query_news_signals", return_value=pd.DataFrame()
        ):
            advisor.build_advisor_report("AI", date="2026-08-10")
        advisor_init.assert_called_once_with()

    def test_report_api_explicitly_skips_request_schema_initialization(self):
        from theme_alpha.api.routers import reports

        with patch.object(
            reports,
            "generate_daily_report",
            return_value={"date": "2026-08-10", "market": {}},
        ) as daily, patch.object(
            reports,
            "build_advisor_report",
            return_value={"date": "2026-08-10", "summary": "ok"},
        ) as advisor:
            self.assertEqual(reports.daily_report(date="2026-08-10")["date"], "2026-08-10")
            self.assertEqual(reports.advisor_report(date="2026-08-10")["summary"], "ok")

        daily.assert_called_once_with(
            date="2026-08-10", theme="AI", initialize_schema=False
        )
        advisor.assert_called_once_with(
            theme="AI", date="2026-08-10", initialize_schema=False
        )


if __name__ == "__main__":
    unittest.main()
