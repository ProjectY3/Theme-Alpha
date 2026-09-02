import hashlib
import copy
import json
import math
import sqlite3
import sys
import tempfile
import types
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)


class Batch2Fixture:
    codes = tuple(["002049", *[f"9{i:05d}" for i in range(1, 91)]])

    @classmethod
    def create(cls, path: Path, *, missing_overlap=False):
        connection = sqlite3.connect(path)
        connection.executescript("""
        CREATE TABLE stock_daily(code TEXT, name TEXT, date TEXT, open REAL, close REAL, high REAL, low REAL,
          volume REAL, amount REAL, change_pct REAL, turnover REAL, market_cap REAL, PRIMARY KEY(code,date));
        CREATE TABLE stock_scores(code TEXT, theme TEXT, date TEXT, name TEXT, correlation_score REAL,
          tech_score REAL, overlap_score REAL, value_score REAL, final_score REAL, rating TEXT,
          PRIMARY KEY(code,theme,date));
        CREATE TABLE market_status(date TEXT PRIMARY KEY, sh_change REAL, hs300_change REAL, zz500_change REAL,
          zz1000_change REAL, cyb_change REAL);
        CREATE TABLE theme_index(theme TEXT, date TEXT, index_value REAL, change_pct REAL, PRIMARY KEY(theme,date));
        """)
        for point in range(57):
            day = f"2026-{6 + (point // 28):02d}-{1 + point % 28:02d}"
            connection.execute("INSERT INTO theme_index VALUES (?,?,?,?)", ("AI", day, 100 + point, ((point % 7) - 3) / 10))
            for index, code in enumerate(cls.codes):
                close = 10 + index / 10 + point / 100
                connection.execute("INSERT INTO stock_daily VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
                    code, "Sample" if code == "002049" else code, day, close - .1, close, close + .2, close - .2,
                    1000 + point, 100000 + point, ((point + index) % 9 - 4) / 10, 1.0, None))
        target = "2026-08-10"
        connection.execute("INSERT INTO theme_index VALUES (?,?,?,?)", ("AI", target, 160, 1.2))
        connection.execute("INSERT INTO market_status VALUES (?,?,?,?,?,?)", (target, 1, 2, 3, 4, 5))
        for index, code in enumerate(cls.codes):
            is_sample = code == "002049"
            close = 68.0 if is_sample else 20 + index
            connection.execute("INSERT INTO stock_daily VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
                code, "Sample" if is_sample else code, target, 67.22 if is_sample else close,
                close, 68.02 if is_sample else close, 66.23 if is_sample else close,
                24211173 if is_sample else 1000, 1626076640 if is_sample else 100000,
                1.16 if is_sample else .5, 2.87 if is_sample else 1.0, None))
            corr, tech, overlap, value = ((91.37, 50.0, 12.33, 50.0) if is_sample else (50.0, 50.0, 50.0, 50.0))
            final = corr * .4 + tech * .3 + overlap * .2 + value * .1
            connection.execute("INSERT INTO stock_scores VALUES (?,?,?,?,?,?,?,?,?,?)", (
                code, "AI", target, "Sample" if is_sample else code, corr, tech, overlap, value,
                final, "AAA" if is_sample else "C"))
        connection.commit(); connection.close()
        stocks = [{"code": code, "name": "Sample" if code == "002049" else code} for code in cls.codes]
        concepts = {} if missing_overlap else {
            ("Sample" if code == "002049" else code): ["AI"] for code in cls.codes
        }
        if not missing_overlap:
            concepts["Sample"] = ["FPGA", "security", "domestic"]
        scoring = {"weights": {"correlation": .4, "tech": .3, "overlap": .2, "value": .1},
                   "correlation": {"lookback_days": 60}, "tech": {"ma_periods": [20, 60, 120], "rs_period": 60, "volume_period": 20}}
        return {"stocks": stocks}, concepts, scoring


class EvidenceAggregatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.db = Path(self.temp.name) / "evidence.db"
        self.theme, self.concepts, self.scoring = Batch2Fixture.create(self.db)
        self.signals = {"rules": {"min_score": 55}, "version": 1}
        self.market = {"index_weights": {"sh": .3, "hs300": .3, "zz500": .15, "zz1000": .15, "cyb": .1}}

    def tearDown(self): self.temp.cleanup()

    def aggregate(self, code="002049", **kwargs):
        from theme_alpha.api.services.research_evidence import aggregate_batch2_evidence
        concepts = kwargs.pop("concepts_config", self.concepts)
        theme = kwargs.pop("theme_config", self.theme)
        scoring = kwargs.pop("scoring_config", self.scoring)
        signals = kwargs.pop("signals_config", self.signals)
        market = kwargs.pop("market_config", self.market)
        return aggregate_batch2_evidence(self.db, "AI", date(2026, 8, 10), code,
            theme, concepts, scoring, signals, market, **kwargs)

    def test_002049_exact_persisted_sample_and_coverage(self):
        result = self.aggregate(); score = result.selected_company.score; price = result.selected_company.price
        self.assertEqual((result.coverage.stock_rows.observed, result.coverage.stock_rows.expected), (91, 91))
        self.assertEqual((result.coverage.score_rows.observed, result.coverage.market_indices.observed, result.coverage.theme_index.observed), (91, 5, 1))
        self.assertEqual((score.rank, score.universe_size, score.rating), (1, 91, "AAA"))
        self.assertAlmostEqual(score.final_score, 59.014); self.assertEqual((price.close, price.change_pct, price.history_points, price.market_cap), (68.0, 1.16, 58, None))
        factors = {factor.id: factor for factor in score.factors}
        self.assertEqual(tuple(factors), ("correlation", "technical", "overlap", "value"))
        self.assertEqual({factor_id: [item.name for item in factor.inputs] for factor_id, factor in factors.items()}, {
            "correlation": ["common_return_points", "lookback_days"],
            "technical": ["history_points", "required_history_points"],
            "overlap": ["concept_count", "mapping_state"],
            "value": ["market_cap"],
        })
        self.assertEqual((factors["correlation"].stored_score, factors["correlation"].contribution), (91.37, 36.548))
        self.assertEqual((factors["technical"].effective_score, factors["technical"].display_score, factors["technical"].contribution), (50.0, None, 15.0))
        self.assertEqual((factors["value"].effective_score, factors["value"].display_score, factors["value"].contribution), (50.0, None, 5.0))
        ranking_factors = {factor.id: factor for factor in result.ranking.items[0].factor_summary}
        self.assertEqual((ranking_factors["technical"].display_score, ranking_factors["technical"].availability.value), (None, "UNAVAILABLE"))
        self.assertEqual((ranking_factors["value"].display_score, ranking_factors["value"].availability.value), (None, "UNAVAILABLE"))

    def test_neutral_fallback_and_overlap_missing_are_honest(self):
        result = self.aggregate(); factors = {factor.id: factor for factor in result.selected_company.score.factors}
        for factor_id in ("technical", "value"):
            factor = factors[factor_id]
            self.assertEqual((factor.availability.value, factor.calculation_state.value, factor.display_score, factor.fallback_applied), ("UNAVAILABLE", "NEUTRAL_FALLBACK", None, True))
        concepts = copy.deepcopy(self.concepts); concepts.pop("Sample")
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET overlap_score=0, final_score=56.548 WHERE theme='AI' AND date='2026-08-10' AND code='002049'")
        connection.commit(); connection.close()
        result = self.aggregate(concepts_config=concepts)
        overlap = result.selected_company.score.factors[2]
        self.assertEqual((overlap.effective_score, overlap.availability.value, overlap.calculation_state.value, overlap.fallback_applied), (0.0, "UNAVAILABLE", "NOT_COMPUTED", False))
        self.assertIn("CONCEPT_MAPPING_MISSING", [warning.code for warning in result.warnings])

    def test_ranking_is_persisted_stable_and_ties_break_by_code(self):
        result = self.aggregate()
        values = [(item.final_score, item.code) for item in result.ranking.items]
        self.assertEqual(values, sorted(values, key=lambda item: (-item[0], item[1])))
        self.assertEqual(result.ranking.items[0].code, "002049")

    def test_incomplete_coverage_is_reported_without_dynamic_recalculation(self):
        connection = sqlite3.connect(self.db)
        connection.execute("DELETE FROM stock_daily WHERE date='2026-08-10' AND code=?", (Batch2Fixture.codes[-1],)); connection.commit(); connection.close()
        result = self.aggregate()
        self.assertEqual((result.coverage.stock_rows.observed, result.coverage.stock_rows.status.value), (90, "INCOMPLETE"))
        prices = next(source for source in result.provenance if source.source_name == "stock_daily")
        self.assertEqual(prices.availability.value, "UNAVAILABLE")
        self.assertIsNone(prices.source_date)

    def test_contribution_mismatch_fails_closed(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET final_score=99 WHERE theme='AI' AND date='2026-08-10' AND code='002049'"); connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught: self.aggregate()
        self.assertEqual(caught.exception.code, "EVIDENCE_SCORE_INCONSISTENT")
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET final_score=99 WHERE theme='AI' AND date='2026-08-10' AND code=?", (Batch2Fixture.codes[-1],)); connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught: self.aggregate()
        self.assertEqual(caught.exception.code, "EVIDENCE_SCORE_INCONSISTENT")

    def test_nonfinite_persisted_factor_fails_with_stable_error(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET correlation_score=? WHERE theme='AI' AND date='2026-08-10' AND code='002049'", (math.inf,)); connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught: self.aggregate()
        self.assertEqual(caught.exception.code, "EVIDENCE_NONFINITE_VALUE")
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET correlation_score=50, final_score=? WHERE theme='AI' AND date='2026-08-10' AND code='002049'", (math.inf,))
        connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught: self.aggregate()
        self.assertEqual(caught.exception.code, "EVIDENCE_NONFINITE_VALUE")

    def test_nonfinite_selected_price_fails_with_stable_error(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_daily SET close=? WHERE date='2026-08-10' AND code='002049'", (math.inf,)); connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught: self.aggregate()
        self.assertEqual(caught.exception.code, "EVIDENCE_NONFINITE_VALUE")

    def test_nonfinite_market_cap_fails_with_stable_error(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        # sqlite3 normalizes a bound IEEE NaN to SQL NULL, so the explicit text
        # sentinel exercises the persisted non-finite/invalid NaN representation.
        for value in (math.inf, -math.inf, "NaN"):
            with self.subTest(value=value):
                connection = sqlite3.connect(self.db)
                connection.execute("UPDATE stock_daily SET market_cap=? WHERE date='2026-08-10' AND code='002049'", (value,))
                connection.commit(); connection.close()
                with self.assertRaises(EvidenceAggregationError) as caught:
                    self.aggregate()
                self.assertEqual(caught.exception.code, "EVIDENCE_NONFINITE_VALUE")
                connection = sqlite3.connect(self.db)
                connection.execute("UPDATE stock_daily SET market_cap=NULL WHERE date='2026-08-10' AND code='002049'")
                connection.commit(); connection.close()

    def test_fingerprint_covers_all_configs_and_resolved_method_registry(self):
        from theme_alpha.api.services.research_evidence import DEFAULT_METHOD_IDS, build_methodology_fingerprint
        first = self.aggregate(); second = self.aggregate()
        self.assertEqual(first.methodology_fingerprint, second.methodology_fingerprint)
        self.assertEqual(first.methodology_fingerprint, build_methodology_fingerprint(
            self.scoring, self.signals, self.market, self.theme, self.concepts))
        configs = [self.scoring, self.signals, self.market, self.theme, self.concepts]
        variants = copy.deepcopy(configs)
        variants[0]["weights"]["value"] = .11
        self.assertNotEqual(first.methodology_fingerprint, build_methodology_fingerprint(*variants))
        for index, mutation in enumerate((
            {"rules": {"min_score": 56}}, {"index_weights": {"sh": .31}},
            {"stocks": [*self.theme["stocks"], {"code": "000000", "name": "Extra"}]},
            {**self.concepts, "Sample": ["changed"]},
        ), start=1):
            candidate = copy.deepcopy(configs); candidate[index] = mutation
            with self.subTest(config_index=index):
                self.assertNotEqual(first.methodology_fingerprint, build_methodology_fingerprint(*candidate))
        required_rules = {
            "rule.MARKET_REGIME_GATE", "rule.SAMPLE_SCORE_THRESHOLD", "rule.RELATIVE_RATING_THRESHOLD",
            "rule.MA20_POSITION", "rule.DOWNSIDE_RATING_STATE", "rule.MA60_POSITION",
            "rule.SINGLE_DAY_DRAWDOWN", "rule.THREE_DAY_DRAWDOWN",
        }
        self.assertTrue(required_rules.issubset(DEFAULT_METHOD_IDS))
        for method_id in ("correlation", "rule.MARKET_REGIME_GATE"):
            changed = self.aggregate(method_ids={method_id: f"{method_id}.v99"})
            self.assertNotEqual(first.methodology_fingerprint, changed.methodology_fingerprint)
        changed = self.aggregate(method_ids={"correlation": "correlation.v2"})
        factor = next(item for item in changed.selected_company.score.factors if item.id == "correlation")
        self.assertEqual(factor.method, "correlation.v2")
        for source in first.provenance:
            self.assertIsNone(source.observed_source); self.assertEqual(source.observed_source_availability.value, "UNAVAILABLE")

    def test_fingerprint_is_stable_for_equivalent_mapping_order(self):
        from theme_alpha.api.services.research_evidence import build_methodology_fingerprint
        first = build_methodology_fingerprint(self.scoring, self.signals, self.market, self.theme, self.concepts)
        reordered = [dict(reversed(list(config.items()))) for config in (self.scoring, self.signals, self.market, self.theme, self.concepts)]
        self.assertEqual(first, build_methodology_fingerprint(*reordered))

    def test_unavailable_neutral_fallback_must_equal_persisted_fifty(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        for column in ("tech_score", "value_score"):
            connection = sqlite3.connect(self.db)
            connection.execute(f"UPDATE stock_scores SET {column}=49, final_score=final_score-? WHERE theme='AI' AND date='2026-08-10' AND code='002049'", (.3 if column == "tech_score" else .1,))
            connection.commit(); connection.close()
            with self.subTest(column=column), self.assertRaises(EvidenceAggregationError) as caught:
                self.aggregate()
            self.assertEqual(caught.exception.code, "EVIDENCE_FALLBACK_INCONSISTENT")
            self.tearDown(); self.setUp()

    def test_missing_concept_mapping_requires_persisted_zero(self):
        from theme_alpha.api.services.research_evidence import EvidenceAggregationError
        connection = sqlite3.connect(self.db)
        connection.execute("UPDATE stock_scores SET overlap_score=49, final_score=66.348 WHERE theme='AI' AND date='2026-08-10' AND code='002049'")
        connection.commit(); connection.close()
        with self.assertRaises(EvidenceAggregationError) as caught:
            concepts = copy.deepcopy(self.concepts); concepts.pop("Sample")
            self.aggregate(concepts_config=concepts)
        self.assertEqual(caught.exception.code, "EVIDENCE_OVERLAP_INCONSISTENT")

    def test_ranking_correlation_uses_recent_configured_window_for_every_company(self):
        target = Batch2Fixture.codes[-1]
        connection = sqlite3.connect(self.db)
        for point in range(40):
            day = f"2026-04-{1 + point % 28:02d}" if point < 28 else f"2026-05-{1 + point - 28:02d}"
            connection.execute("INSERT OR IGNORE INTO theme_index VALUES (?,?,?,?)", ("AI", day, 60 + point, ((point % 7) - 3) / 10))
            connection.execute("INSERT OR IGNORE INTO stock_daily VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (target,target,day,10,10,10,10,1,1,((point % 9)-4)/10,1,None))
        connection.execute("UPDATE stock_daily SET change_pct=NULL WHERE code=? AND date>='2026-06-01'", (target,))
        connection.commit(); connection.close()
        result = self.aggregate()
        item = next(item for item in result.ranking.items if item.code == target)
        correlation = next(factor for factor in item.factor_summary if factor.id == "correlation")
        self.assertEqual((correlation.availability.value, correlation.display_score), ("UNAVAILABLE", None))

    def test_nonfinite_recent_correlation_points_are_excluded_for_selected_and_ranking(self):
        target = Batch2Fixture.codes[-1]
        connection = sqlite3.connect(self.db)
        recent_dates = [row[0] for row in connection.execute(
            "SELECT date FROM theme_index WHERE theme='AI' AND date<='2026-08-10' ORDER BY date DESC LIMIT 29 OFFSET 1")]
        marks = ",".join("?" for _ in recent_dates)
        for candidate in (target, "002049"):
            connection.execute(f"UPDATE stock_daily SET close=? WHERE code=? AND date IN ({marks})", (math.inf, candidate, *recent_dates))
        connection.commit(); connection.close()
        result = self.aggregate()
        selected = next(factor for factor in result.selected_company.score.factors if factor.id == "correlation")
        ranked = next(item for item in result.ranking.items if item.code == target)
        ranked_correlation = next(factor for factor in ranked.factor_summary if factor.id == "correlation")
        self.assertEqual((selected.availability.value, selected.display_score), ("UNAVAILABLE", None))
        self.assertEqual((ranked_correlation.availability.value, ranked_correlation.display_score), ("UNAVAILABLE", None))
        self.assertEqual(next(item.value for item in selected.inputs if item.name == "common_return_points"), 29.0)

    def test_provenance_is_truthful_and_all_source_refs_close(self):
        connection = sqlite3.connect(self.db)
        connection.execute("DELETE FROM market_status WHERE date='2026-08-10'")
        connection.execute("UPDATE stock_scores SET overlap_score=0, final_score=56.548 WHERE theme='AI' AND date='2026-08-10' AND code='002049'")
        connection.commit(); connection.close()
        concepts = copy.deepcopy(self.concepts); concepts.pop("Sample")
        result = self.aggregate(concepts_config=concepts)
        sources = {source.source_name: source for source in result.provenance}
        self.assertEqual(sources["market_status"].availability.value, "UNAVAILABLE")
        self.assertIsNone(sources["market_status"].source_date)
        self.assertEqual(sources["market_status"].observed_source_availability.value, "UNAVAILABLE")
        expected = {
            "correlation": {"stock_scores", "stock_daily", "theme_index"},
            "technical": {"stock_scores", "stock_daily"},
            "overlap": {"stock_scores", "theme_concepts"},
            "value": {"stock_scores", "stock_daily"},
        }
        for factor in result.selected_company.score.factors:
            self.assertEqual(set(factor.source_refs), expected[factor.id])
            self.assertTrue(set(factor.source_refs).issubset(sources))
        for warning in result.warnings:
            self.assertTrue(set(warning.source_refs).issubset(sources))

    def test_future_sentinel_does_not_change_historical_result_and_service_does_not_write(self):
        before_bytes = self.db.read_bytes(); before = self.aggregate().model_dump(mode="json")
        self.assertEqual(self.db.read_bytes(), before_bytes)
        connection = sqlite3.connect(self.db)
        connection.execute("INSERT INTO theme_index VALUES ('AI','2099-01-01',9999,99)")
        connection.execute("INSERT INTO stock_daily VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", ("002049","Future","2099-01-01",1,1,1,1,1,1,99,1,1))
        connection.commit(); connection.close()
        after = self.aggregate().model_dump(mode="json")
        self.assertEqual(before, after)

    def test_batch2_service_never_fabricates_batch3_models(self):
        source = (ROOT / "api" / "routers" / "research.py").read_text(encoding="utf-8")
        self.assertIn("assemble_research_workspace", source)
        service = (ROOT / "api" / "services" / "research_evidence.py").read_text(encoding="utf-8")
        self.assertNotIn("model_construct", service)
        self.assertNotIn("RuleEvidenceDTO", service)


if __name__ == "__main__": unittest.main()
