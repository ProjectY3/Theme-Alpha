import math
import asyncio
import hashlib
import json
import sqlite3
import sys
import tempfile
import types
import unittest
from contextlib import closing
from datetime import date, datetime, timezone
from pathlib import Path

from pydantic import TypeAdapter, ValidationError


ROOT = Path(__file__).resolve().parent.parent
package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)


class EvidenceDatabaseFixture:
    codes = ("000001", "000002")

    @staticmethod
    def create(path: Path) -> None:
        connection = sqlite3.connect(path)
        connection.executescript(
            """
            CREATE TABLE stock_daily(code TEXT, date TEXT, close REAL);
            CREATE TABLE stock_scores(code TEXT, theme TEXT, date TEXT, final_score REAL);
            CREATE TABLE market_status(
              date TEXT, sh_change REAL, hs300_change REAL, zz500_change REAL,
              zz1000_change REAL, cyb_change REAL
            );
            CREATE TABLE theme_index(theme TEXT, date TEXT, index_value REAL);
            CREATE TABLE theme_strength(theme TEXT, date TEXT, strength_score REAL);
            CREATE TABLE label_strength(date TEXT, theme TEXT, label TEXT);
            CREATE TABLE signals(date TEXT, theme TEXT, code TEXT);
            """
        )
        EvidenceDatabaseFixture.add_complete(connection, "2026-08-08")
        # A newer but incomplete date must be skipped.
        connection.execute("INSERT INTO stock_daily VALUES (?,?,?)", ("000001", "2026-08-09", 10.0))
        connection.execute("INSERT INTO stock_scores VALUES (?,?,?,?)", ("000001", "AI", "2026-08-09", 60.0))
        connection.execute("INSERT INTO theme_index VALUES (?,?,?)", ("AI", "2026-08-09", 100.0))
        connection.commit()
        connection.close()

    @staticmethod
    def add_complete(connection: sqlite3.Connection, day: str) -> None:
        for code in EvidenceDatabaseFixture.codes:
            connection.execute("INSERT INTO stock_daily VALUES (?,?,?)", (code, day, 10.0))
            connection.execute("INSERT INTO stock_scores VALUES (?,?,?,?)", (code, "AI", day, 60.0))
        connection.execute("INSERT INTO market_status VALUES (?,?,?,?,?,?)", (day, 1, 2, 3, 4, 5))
        connection.execute("INSERT INTO theme_index VALUES (?,?,?)", ("AI", day, 100.0))


def database_fingerprint(path: Path):
    stat = path.stat()
    sidecars = {suffix: (path.with_name(path.name + suffix).stat().st_size if path.with_name(path.name + suffix).exists() else None) for suffix in ("-wal", "-shm", "-journal")}
    with closing(sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)) as connection:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
        counts = {table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in ("stock_daily", "stock_scores", "market_status", "theme_index", "signals")}
    return {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "size": stat.st_size, "mtime_ns": stat.st_mtime_ns, "integrity": integrity, "sidecars": sidecars, "counts": counts}


class ResearchEvidenceDtoTests(unittest.TestCase):
    def setUp(self):
        from theme_alpha.api.models import research_evidence as models
        self.models = models

    def factor(self, factor_id="correlation"):
        m = self.models
        unavailable = factor_id in {"technical", "value"}
        return {
            "id": factor_id, "label": factor_id, "stored_score": 50.0,
            "effective_score": 50.0, "display_score": None if unavailable else 50.0,
            "weight": 0.25, "contribution": 12.5,
            "availability": "UNAVAILABLE" if unavailable else "AVAILABLE",
            "calculation_state": "NEUTRAL_FALLBACK" if unavailable else "DERIVED",
            "fallback_applied": unavailable, "fallback_value": 50.0 if unavailable else None,
            "fallback_reason": "input unavailable" if unavailable else None,
            "method": "persisted", "inputs": [], "source_refs": [],
        }

    def rule(self, rule_id):
        return {
            "id": rule_id, "label": rule_id, "result": "NOT_TRIGGERED",
            "condition": "deterministic", "threshold": [], "observed_values": [],
            "reason": "not met", "severity": "INFO", "evaluated_at": "2026-08-08",
            "source_refs": [], "group": None,
        }

    def test_models_forbid_extra_and_nonfinite_values(self):
        m = self.models
        payload = self.factor()
        payload["surprise"] = True
        with self.assertRaises(ValidationError):
            m.FactorEvidenceDTO.model_validate(payload)
        with self.assertRaises(ValidationError):
            m.CoverageMetricDTO.model_validate({"expected": "1", "observed": 1, "status": "COMPLETE", "source_date": None})
        with self.assertRaises(ValidationError):
            m.EvidenceInputDTO.model_validate({"name": "x", "value": True, "unit": None, "source_date": None, "availability": "AVAILABLE"})
        payload.pop("surprise")
        payload["stored_score"] = math.inf
        with self.assertRaises(ValidationError):
            m.FactorEvidenceDTO.model_validate(payload)

    def test_score_requires_exact_four_factors_in_order(self):
        m = self.models
        base = {
            "date": "2026-08-08", "code": "000001", "name": "One", "rank": 1,
            "universe_size": 2, "final_score": 50, "rating": "A",
            "rating_basis": "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",
            "factors": [self.factor(i) for i in ("correlation", "technical", "overlap", "value")],
        }
        m.ScoreEvidenceDTO.model_validate(base)
        for factors in (base["factors"][:3], list(reversed(base["factors"]))):
            with self.assertRaises(ValidationError):
                m.ScoreEvidenceDTO.model_validate({**base, "factors": factors})

    def test_market_and_ranking_nested_cardinality_is_strict(self):
        m = self.models
        indices = [{"id": i, "name": i, "change_pct": 1, "availability": "AVAILABLE"} for i in ("sh", "hs300", "zz500", "zz1000", "cyb")]
        context = {"date": "2026-08-08", "status": "GREEN", "detail": None, "indices": indices, "weighted_change_pct": 1, "availability": "AVAILABLE", "evidence_quality": "FULL", "history": []}
        m.MarketContextDTO.model_validate(context)
        with self.assertRaises(ValidationError):
            m.MarketContextDTO.model_validate({**context, "indices": indices[:-1]})

    def test_company_requires_exact_eight_rules_and_two_groups(self):
        m = self.models
        rule_ids = list(m.REQUIRED_RULE_IDS)
        base = {
            "subject": {"code": "000001", "name": "One", "theme": "AI", "concepts": [], "concept_mapping_availability": "UNAVAILABLE"},
            "price": None, "score": None, "evidence_summary": [],
            "rule_evaluations": [self.rule(i) for i in rule_ids],
            "rule_groups": [
                {"id": "POSITIVE_RESEARCH_GATE", "member_rule_ids": ["RELATIVE_RATING_THRESHOLD", "SAMPLE_SCORE_THRESHOLD", "MARKET_REGIME_GATE", "MA20_POSITION"], "operator": "AND", "result": "NOT_TRIGGERED", "reason": "not met"},
                {"id": "DOWNSIDE_RESEARCH_GATE", "member_rule_ids": ["DOWNSIDE_RATING_STATE", "MA60_POSITION"], "operator": "AND", "result": "NOT_TRIGGERED", "reason": "not met"},
            ],
            "rule_events": [], "timeline": [],
        }
        m.CompanyEvidenceDTO.model_validate(base)
        with self.assertRaises(ValidationError):
            m.CompanyEvidenceDTO.model_validate({**base, "rule_evaluations": base["rule_evaluations"][:-1]})
        with self.assertRaises(ValidationError):
            m.CompanyEvidenceDTO.model_validate({**base, "rule_groups": base["rule_groups"][:1]})
        wrong = [dict(item) for item in base["rule_groups"]]
        wrong[0]["member_rule_ids"] = ["MARKET_REGIME_GATE"] * 4
        with self.assertRaises(ValidationError):
            m.CompanyEvidenceDTO.model_validate({**base, "rule_groups": wrong})

    def test_discriminated_empty_contract_and_invalid_date(self):
        m = self.models
        adapter = TypeAdapter(m.EvidenceResponse)
        result = adapter.validate_python({
            "state": "empty", "data": None,
            "empty": {"code": "NO_RESEARCH_SNAPSHOT", "message": "none", "requested_theme": "AI", "requested_date": "2026-08-08", "requested_code": None, "available_dates": []},
        })
        self.assertEqual(result.state, "empty")
        with self.assertRaises(ValidationError):
            m.LegalEmptyDTO.model_validate({"code": "NO_RESEARCH_SNAPSHOT", "message": "none", "requested_theme": "AI", "requested_date": "not-a-date", "requested_code": None, "available_dates": []})

    def test_workspace_rejects_future_as_of_metadata(self):
        m = self.models
        validator = m.validate_as_of_dates
        with self.assertRaises(ValueError):
            validator(date(2026, 8, 8), date(2099, 1, 1))

    def workspace_payload(self):
        rules = [self.rule(item) for item in self.models.REQUIRED_RULE_IDS]
        return {
            "schema_version": "research-evidence.v1", "methodology_version": "research-evidence.v1", "methodology_fingerprint": "f",
            "pipeline_version": None, "pipeline_version_availability": "UNAVAILABLE",
            "theme": {"name": "AI", "display_name": "AI", "universe_size": 2},
            "request": {"requested_date": "2026-08-08", "requested_code": "000001", "date_resolution": "EXPLICIT", "code_resolution": "EXPLICIT"},
            "research_date": "2026-08-08", "latest_data_date": "2026-08-08", "generated_at": "2026-08-08T12:00:00Z", "research_state": "CONSTRAINED",
            "coverage": {key: {"expected": 1, "observed": 1, "status": "COMPLETE", "source_date": "2026-08-08"} for key in ("stock_rows", "score_rows", "market_indices", "theme_index")},
            "market_context": {"date": "2026-08-08", "status": "GREEN", "detail": None, "indices": [{"id": i, "name": i, "change_pct": 1, "availability": "AVAILABLE"} for i in ("sh", "hs300", "zz500", "zz1000", "cyb")], "weighted_change_pct": 1, "availability": "AVAILABLE", "evidence_quality": "FULL", "history": [{"date": "2026-08-08", "status": "GREEN"}]},
            "theme_context": {"date": "2026-08-08", "index_value": 100, "index_change_pct": 1, "index_availability": "AVAILABLE", "strength_score": None, "strength_components": [{"id": i, "score": None, "availability": "UNAVAILABLE", "calculation_state": "NOT_COMPUTED", "fallback_reason": "missing"} for i in ("momentum", "breadth", "volume")], "rank": None, "strength_availability": "UNAVAILABLE", "evidence_quality": "PARTIAL", "labels": [], "index_history": [{"date": "2026-08-08", "value": 100, "change_pct": 1}]},
            "ranking": {"date": "2026-08-08", "total": 0, "sort": "FINAL_SCORE_DESC_CODE_ASC", "items": []},
            "selected_company": {"subject": {"code": "000001", "name": "One", "theme": "AI", "concepts": [], "concept_mapping_availability": "UNAVAILABLE"}, "price": None, "score": None, "evidence_summary": [], "rule_evaluations": rules, "rule_groups": [{"id": "POSITIVE_RESEARCH_GATE", "member_rule_ids": ["RELATIVE_RATING_THRESHOLD", "SAMPLE_SCORE_THRESHOLD", "MARKET_REGIME_GATE", "MA20_POSITION"], "operator": "AND", "result": "NOT_TRIGGERED", "reason": "not met"}, {"id": "DOWNSIDE_RESEARCH_GATE", "member_rule_ids": ["DOWNSIDE_RATING_STATE", "MA60_POSITION"], "operator": "AND", "result": "NOT_TRIGGERED", "reason": "not met"}], "rule_events": [], "timeline": []},
            "conclusion": {"status": "CONSTRAINED", "summary": "s", "basis": [], "unavailable_factors": [], "is_investment_advice": False},
            "invalidation_conditions": [], "warnings": [], "provenance": [{"id": "db", "source_type": "DATABASE", "source_name": "canonical", "logical_resource": "scores", "fields": [], "source_date": "2026-08-08", "availability": "AVAILABLE", "configured_provider_chain": [], "observed_source": None, "observed_source_availability": "UNAVAILABLE", "note": None}], "outputs": [],
        }

    def test_workspace_rejects_nested_lookahead_and_non_utc_generated_at(self):
        payload = self.workspace_payload()
        self.models.EvidenceWorkspaceDTO.model_validate(payload)
        for mutate in (
            lambda p: p["market_context"]["history"].__setitem__(0, {"date": "2099-01-01", "status": "GREEN"}),
            lambda p: p["theme_context"]["index_history"].__setitem__(0, {"date": "2099-01-01", "value": 100, "change_pct": 1}),
            lambda p: p["selected_company"]["rule_evaluations"][0].__setitem__("evaluated_at", "2099-01-01"),
            lambda p: p["provenance"][0].__setitem__("source_date", "2099-01-01"),
        ):
            candidate = json.loads(json.dumps(payload)); mutate(candidate)
            with self.assertRaises(ValidationError): self.models.EvidenceWorkspaceDTO.model_validate(candidate)
        candidate = json.loads(json.dumps(payload)); candidate["generated_at"] = "2026-08-08T12:00:00+08:00"
        with self.assertRaises(ValidationError): self.models.EvidenceWorkspaceDTO.model_validate(candidate)

    def test_conclusion_accepts_only_literal_boolean_false(self):
        payload = {"status": "CONSTRAINED", "summary": "s", "basis": [], "unavailable_factors": []}
        conclusion = self.models.DeterministicConclusionDTO.model_validate({**payload, "is_investment_advice": False})
        self.assertIs(conclusion.is_investment_advice, False)
        self.assertIs(conclusion.model_dump()["is_investment_advice"], False)
        for invalid in (0, 1, "false", True):
            with self.subTest(invalid=invalid), self.assertRaises(ValidationError):
                self.models.DeterministicConclusionDTO.model_validate({**payload, "is_investment_advice": invalid})

    def test_workspace_rejects_future_factor_input_source_date(self):
        payload = self.workspace_payload()
        score = {
            "date": "2026-08-08", "code": "000001", "name": "One", "rank": 1,
            "universe_size": 2, "final_score": 50, "rating": "A",
            "rating_basis": "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",
            "factors": [self.factor(i) for i in ("correlation", "technical", "overlap", "value")],
        }
        score["factors"][0]["inputs"] = [{"name": "future", "value": 1, "unit": None, "source_date": "2099-01-01", "availability": "AVAILABLE"}]
        payload["selected_company"]["score"] = score
        with self.assertRaises(ValidationError):
            self.models.EvidenceWorkspaceDTO.model_validate(payload)


class ResearchEvidenceQueryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / "evidence.db"
        EvidenceDatabaseFixture.create(self.db_path)

    def tearDown(self):
        self.temp.cleanup()

    def test_connection_is_physically_read_only_and_never_creates_missing_db(self):
        from theme_alpha.database.evidence_queries import open_evidence_connection
        with closing(open_evidence_connection(self.db_path)) as connection:
            self.assertEqual(connection.execute("PRAGMA query_only").fetchone()[0], 1)
            attached = Path(self.temp.name) / "attached.db"
            for statement in ("INSERT INTO stock_daily VALUES ('x','2026-01-01',1)", "UPDATE stock_daily SET close=2", "DELETE FROM stock_daily", "CREATE TABLE nope(x)", "CREATE TEMP TABLE nope_temp(x)", f"ATTACH DATABASE '{attached.as_posix()}' AS external"):
                with self.assertRaises(sqlite3.DatabaseError):
                    connection.execute(statement)
            self.assertFalse(attached.exists())
            with self.assertRaises(sqlite3.DatabaseError):
                connection.execute("PRAGMA query_only=OFF")
            self.assertEqual(connection.execute("PRAGMA query_only").fetchone()[0], 1)
        missing = Path(self.temp.name) / "missing.db"
        with self.assertRaises(sqlite3.OperationalError):
            open_evidence_connection(missing)
        self.assertFalse(missing.exists())

    def test_exact_date_does_not_fallback_or_read_test_theme(self):
        from theme_alpha.database.evidence_queries import query_exact_scores
        with closing(sqlite3.connect(self.db_path)) as writable:
            writable.execute("INSERT INTO stock_scores VALUES (?,?,?,?)", ("000001", "AI_TEST", "2026-08-07", 99))
            writable.commit()
        self.assertEqual(query_exact_scores(self.db_path, "AI", date(2026, 8, 7), self.codes), [])
        rows = query_exact_scores(self.db_path, "AI", date(2026, 8, 8), self.codes)
        self.assertEqual({row["code"] for row in rows}, set(self.codes))

    @property
    def codes(self):
        return EvidenceDatabaseFixture.codes

    def test_latest_complete_skips_incomplete_and_nonfinite_gate(self):
        from theme_alpha.database.evidence_queries import resolve_latest_complete_date
        self.assertEqual(resolve_latest_complete_date(self.db_path, "AI", self.codes), date(2026, 8, 8))

    def test_latest_complete_default_clock_never_selects_future_only_snapshot(self):
        from theme_alpha.database.evidence_queries import resolve_latest_complete_date
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "future.db"
            EvidenceDatabaseFixture.create(db_path)
            with closing(sqlite3.connect(db_path)) as writable:
                writable.execute("DELETE FROM stock_daily WHERE date<'2099-01-01'")
                writable.execute("DELETE FROM stock_scores WHERE date<'2099-01-01'")
                writable.execute("DELETE FROM market_status WHERE date<'2099-01-01'")
                writable.execute("DELETE FROM theme_index WHERE date<'2099-01-01'")
                EvidenceDatabaseFixture.add_complete(writable, "2099-01-01")
                writable.commit()
            self.assertIsNone(resolve_latest_complete_date(db_path, "AI", self.codes))
            self.assertEqual(resolve_latest_complete_date(db_path, "AI", self.codes, date(2099, 1, 1)), date(2099, 1, 1))
        with closing(sqlite3.connect(self.db_path)) as writable:
            EvidenceDatabaseFixture.add_complete(writable, "2026-08-10")
            writable.execute("UPDATE theme_index SET index_value=? WHERE theme='AI' AND date='2026-08-10'", (math.inf,))
            writable.commit()
        self.assertEqual(resolve_latest_complete_date(self.db_path, "AI", self.codes), date(2026, 8, 8))

    def test_future_sentinel_does_not_change_historical_as_of_queries(self):
        from theme_alpha.database.evidence_queries import query_latest_data_date, resolve_latest_complete_date
        before = query_latest_data_date(self.db_path, self.codes, date(2026, 8, 8))
        with closing(sqlite3.connect(self.db_path)) as writable:
            EvidenceDatabaseFixture.add_complete(writable, "2099-01-01")
            writable.commit()
        self.assertEqual(query_latest_data_date(self.db_path, self.codes, date(2026, 8, 8)), before)
        self.assertEqual(resolve_latest_complete_date(self.db_path, "AI", self.codes, date(2026, 8, 8)), date(2026, 8, 8))

    def test_future_sentinel_preserves_all_historical_logic_and_file_is_preserved_by_readers(self):
        from theme_alpha.database.evidence_queries import describe_snapshot
        before = describe_snapshot(self.db_path, "AI", date(2026, 8, 8), self.codes)
        with closing(sqlite3.connect(self.db_path)) as writable:
            EvidenceDatabaseFixture.add_complete(writable, "2099-01-01"); writable.commit()
        sentinel_baseline = database_fingerprint(self.db_path)
        after = describe_snapshot(self.db_path, "AI", date(2026, 8, 8), self.codes)
        self.assertEqual(after, before)
        self.assertEqual(database_fingerprint(self.db_path), sentinel_baseline)

    def test_any_p0_table_row_is_not_legal_empty_and_available_dates_are_stable(self):
        from theme_alpha.database.evidence_queries import has_any_evidence, query_available_dates
        for table, statement in (
            ("theme_strength", "INSERT INTO theme_strength VALUES ('AI','2026-08-07',50)"),
            ("label_strength", "INSERT INTO label_strength VALUES ('2026-08-06','AI','x')"),
            ("signals", "INSERT INTO signals VALUES ('2026-08-05','AI','000001')"),
        ):
            with closing(sqlite3.connect(self.db_path)) as writable: writable.execute(statement); writable.commit()
        self.assertTrue(has_any_evidence(self.db_path, "AI", date(2026, 8, 7), self.codes))
        self.assertEqual(query_available_dates(self.db_path, "AI", self.codes, limit=3), [date(2026, 8, 9), date(2026, 8, 8), date(2026, 8, 7)])


class ResearchRouterContractTests(unittest.TestCase):
    def test_router_is_mounted_and_batch1_fails_honestly_before_aggregation(self):
        from theme_alpha.api.app import app
        from theme_alpha.api.routers.research import EvidenceApiError, resolve_evidence_request
        self.assertIn("/themes/{theme}/evidence", app.openapi()["paths"])
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "evidence.db"
            EvidenceDatabaseFixture.create(db_path)
            with self.assertRaises(EvidenceApiError) as caught:
                resolve_evidence_request("AI", date(2026, 8, 8), "000001", db_path, EvidenceDatabaseFixture.codes)
        self.assertEqual(caught.exception.status_code, 501)
        self.assertEqual(caught.exception.payload.error.code, "EVIDENCE_AGGREGATION_NOT_IMPLEMENTED")
        handler = app.exception_handlers[EvidenceApiError]
        response = asyncio.run(handler(None, caught.exception))
        self.assertEqual(response.status_code, 501)
        self.assertEqual(json.loads(response.body)["error"]["code"], "EVIDENCE_AGGREGATION_NOT_IMPLEMENTED")

    def test_partial_snapshot_returns_501_and_true_absence_returns_stable_empty(self):
        from theme_alpha.api.routers.research import EvidenceApiError, resolve_evidence_request
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "evidence.db"; EvidenceDatabaseFixture.create(db_path)
            with self.assertRaises(EvidenceApiError) as caught: resolve_evidence_request("AI", date(2026, 8, 9), None, db_path, EvidenceDatabaseFixture.codes)
            self.assertEqual(caught.exception.status_code, 501)
            empty = resolve_evidence_request("AI", date(2026, 8, 1), None, db_path, EvidenceDatabaseFixture.codes)
            self.assertEqual(empty.state, "empty")
            self.assertEqual(empty.empty.available_dates, [date(2026, 8, 9), date(2026, 8, 8)])

    def test_db_failures_and_validation_use_stable_error_envelope(self):
        from theme_alpha.api.routers.research import EvidenceApiError, parse_requested_date, validate_code, resolve_evidence_request
        for operation, code in ((lambda: parse_requested_date("bad"), "INVALID_RESEARCH_DATE"), (lambda: validate_code("ABC"), "INVALID_SUBJECT_CODE"), (lambda: resolve_evidence_request("AI", date(2026, 8, 8), None, Path("missing.db"), EvidenceDatabaseFixture.codes), "EVIDENCE_READ_FAILED")):
            with self.assertRaises(EvidenceApiError) as caught: operation()
            self.assertEqual(caught.exception.payload.error.code, code)
            self.assertNotIn("missing.db", caught.exception.payload.error.message)

    def test_theme_missing_and_invalid_config_are_distinct(self):
        from unittest.mock import patch
        from theme_alpha.api.routers import research
        with patch.object(research, "THEMES_DIR", Path("missing-root")):
            with self.assertRaises(research.EvidenceApiError) as caught:
                research._theme_codes("NOPE")
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(caught.exception.payload.error.code, "THEME_NOT_FOUND")
        with tempfile.TemporaryDirectory() as directory:
            theme_dir = Path(directory) / "AI"; theme_dir.mkdir(); (theme_dir / "stocks.json").write_text("{broken", encoding="utf-8")
            with patch.object(research, "THEMES_DIR", Path(directory)), patch.object(research, "load_theme_config", side_effect=json.JSONDecodeError("bad", "{", 0)):
                with self.assertRaises(research.EvidenceApiError) as caught:
                    research._theme_codes("AI")
        self.assertEqual(caught.exception.status_code, 500)
        self.assertEqual(caught.exception.payload.error.code, "EVIDENCE_CONFIG_INVALID")
        for config in ([], {}, {"stocks": "bad"}, {"stocks": ["bad"]}, {"stocks": [{}]}, {"stocks": [{"code": "ABC"}]}):
            with tempfile.TemporaryDirectory() as directory:
                theme_dir = Path(directory) / "AI"; theme_dir.mkdir(); (theme_dir / "stocks.json").write_text("{}", encoding="utf-8")
                with patch.object(research, "THEMES_DIR", Path(directory)), patch.object(research, "load_theme_config", return_value=config):
                    with self.assertRaises(research.EvidenceApiError) as caught:
                        research._theme_codes("AI")
            self.assertEqual(caught.exception.payload.error.code, "EVIDENCE_CONFIG_INVALID")

    def test_invalid_persisted_date_maps_to_read_failed(self):
        from theme_alpha.api.routers.research import EvidenceApiError, resolve_evidence_request
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "bad-date.db"; EvidenceDatabaseFixture.create(db_path)
            with closing(sqlite3.connect(db_path)) as writable:
                writable.execute("INSERT INTO market_status VALUES ('not-a-date',1,2,3,4,5)"); writable.commit()
            with self.assertRaises(EvidenceApiError) as caught:
                resolve_evidence_request("AI", date(2026, 8, 1), None, db_path, EvidenceDatabaseFixture.codes)
        self.assertEqual(caught.exception.status_code, 500)
        self.assertEqual(caught.exception.payload.error.code, "EVIDENCE_READ_FAILED")

    def test_future_request_date_is_rejected(self):
        from theme_alpha.api.routers.research import EvidenceApiError, validate_requested_date
        with self.assertRaises(EvidenceApiError) as caught:
            validate_requested_date(date(2099, 1, 1))
        self.assertEqual(caught.exception.status_code, 422)
        self.assertEqual(caught.exception.payload.error.code, "INVALID_RESEARCH_DATE")


if __name__ == "__main__":
    unittest.main()
