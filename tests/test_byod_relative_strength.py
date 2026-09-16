"""D3 vectors are invented, including local-attestation branch inputs."""
from dataclasses import asdict, replace
from datetime import date, timedelta
import importlib
import json
from pathlib import Path
import unittest

from data.byod.models import SourceReceipt
from data.byod.validation import normalize_rows
from test_byod_adapters import manifest, row


def day(index):
    return (date(2026, 1, 1) + timedelta(days=index - 1)).isoformat()


def comparison_data(stock, theme, benchmark=(), *, local=False):
    rows = []
    for index, value in stock:
        rows.append(row(date=day(index), open=str(value), high=str(value), low=str(value), close=str(value)))
    for kind, entity, entries in [('RESEARCH_THEME', 'DEMO_THEME', theme),
                                   ('MARKET_BENCHMARK', 'DEMO_MARKET', benchmark)]:
        for index, value in entries:
            rows.append(row(kind=kind, entity_id=entity, date=day(index), open='', high='', low='', close='',
                            volume='', amount='', turnover_rate='', adjustment='', level=str(value)))
    metadata = manifest(as_of='2026-12-31', source_kind='LOCAL_BYOD' if local else 'SYNTHETIC',
                        local_use_attested=local)
    return normalize_rows(rows, metadata, 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))


class RelativeStrengthTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.relative_strength')
        except ModuleNotFoundError:
            self.fail('D3 relative-strength functionality is missing')
        self.calculate = self.module.relative_strength

    def test_pair_intersection_has_no_fill(self):
        data = comparison_data([(1, 10), (2, 11), (4, 12)], [(1, 100), (3, 90), (4, 120)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(4))
        self.assertEqual(result.shared_dates, (day(1), day(4)))
        self.assertEqual([p.stock_rebased for p in result.points], [100, 120])
        self.assertEqual([p.theme_rebased for p in result.points], [100, 120])
        self.assertEqual(result.current_theme_gap.value, 0)
        self.assertEqual(result.current_theme_gap.unit, 'INDEX_POINTS')
        self.assertEqual(result.pair_status.quality, 'PROTOTYPE')
        self.assertEqual(result.pair_status.window_completeness, 'PARTIAL')

    def test_three_points_gap_and_shared_benchmark_base(self):
        data = comparison_data([(1, 10), (2, 12), (3, 15)], [(1, 100), (2, 110), (3, 120)],
                               [(2, 200), (3, 220)])
        pair = self.calculate(data, '000001', 'DEMO_THEME', day(3))
        self.assertAlmostEqual(pair.current_theme_gap.value, 30)
        self.assertFalse(pair.benchmark_status.available)
        self.assertIn('BENCHMARK_NOT_SELECTED', pair.benchmark_status.reasons)
        result = self.calculate(data, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
        self.assertEqual(result.date_basis_version, 'ALL_THREE_COMMON_V1')
        self.assertEqual(result.shared_dates, (day(2), day(3)))
        first, last = result.points
        self.assertEqual((first.stock_rebased, first.theme_rebased, first.benchmark_rebased), (100, 100, 100))
        self.assertAlmostEqual(last.stock_rebased, 125)
        self.assertAlmostEqual(last.theme_rebased, 120 / 110 * 100)
        self.assertAlmostEqual(last.benchmark_rebased, 110)
        self.assertEqual((last.stock_level, last.theme_level, last.benchmark_level), (15, 120, 220))
        self.assertAlmostEqual(last.stock_benchmark_gap, 15)

    def test_one_benchmark_date_keeps_pair_not_independent_third_line(self):
        data = comparison_data([(1, 10), (2, 12), (3, 15)], [(1, 100), (2, 110), (3, 120)], [(3, 220)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
        self.assertEqual(result.date_basis_version, 'PAIR_COMMON_V1')
        self.assertEqual(result.shared_dates, (day(1), day(2), day(3)))
        self.assertFalse(result.benchmark_status.available)
        self.assertIn('INSUFFICIENT_BENCHMARK_INTERSECTION', result.benchmark_status.reasons)
        self.assertTrue(all(p.benchmark_rebased is None for p in result.points))
        self.assertIsNone(result.current_benchmark_gap.value)

    def test_all_three_full_history_intersection_precedes_truncation(self):
        entries = [(i, 100 + i) for i in range(1, 101)]
        data = comparison_data(entries, entries, [(1, 100), (2, 101)], local=True)
        result = self.calculate(data, '000001', 'DEMO_THEME', day(100), benchmark_id='DEMO_MARKET')
        self.assertEqual(result.shared_dates, (day(1), day(2)))
        self.assertEqual(result.date_basis_version, 'ALL_THREE_COMMON_V1')
        self.assertTrue(result.stale)
        self.assertEqual(result.last_common_date, day(2))
        self.assertTrue(result.pair_status.available)
        self.assertEqual(result.pair_status.quality, 'PARTIAL')
        self.assertEqual((result.pair_status.observed_count, result.pair_status.required_count), (2, 60))
        self.assertIsNone(result.current_theme_gap.value)
        self.assertEqual(result.current_theme_gap.quality, 'NOT_CONNECTED')
        self.assertIn('EXACT_COMMON_DATE_MISSING', result.current_theme_gap.reasons)

    def test_change_20_uses_latest_21_not_chart_base(self):
        data = comparison_data([(i + 1, 100 + i) for i in range(31)], [(i, 100) for i in range(1, 32)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(31))
        self.assertAlmostEqual(result.current_theme_gap.value, 30)
        fact = result.theme_change_20
        self.assertAlmostEqual(fact.value, 2 / 11)
        self.assertEqual(fact.start_date, day(11))
        self.assertEqual(fact.end_date, day(31))
        self.assertEqual(fact.unit, 'FRACTION_CHANGE_DIFFERENCE')
        for length in (20, 21):
            result = self.calculate(data, '000001', 'DEMO_THEME', day(length))
            self.assertEqual(result.theme_change_20.available, length == 21)

    def test_latest_60_selected_after_shared_dates_and_future_excluded(self):
        values = [(i, i + 10) for i in range(1, 81)]
        data = comparison_data(values, [(i, 100) for i in range(1, 81)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(70))
        self.assertEqual(result.shared_dates, tuple(day(i) for i in range(11, 71)))
        self.assertEqual(result.points[0].stock_rebased, 100)
        self.assertEqual(result.points[-1].stock_level, 80)
        self.assertEqual(result.pair_status.window_completeness, 'COMPLETE')
        self.assertEqual(result.pair_status.quality, 'PROTOTYPE')

    def test_unknown_wrong_kind_and_insufficient_pair(self):
        from data.byod import ByodError
        data = comparison_data([(1, 10), (2, 12)], [(2, 100)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(2))
        self.assertFalse(result.pair_status.available)
        self.assertIn('INSUFFICIENT_PAIR_INTERSECTION', result.pair_status.reasons)
        self.assertEqual(result.points, ())
        self.assertEqual(len(result.stock_only), 2)
        unknown = self.calculate(data, '000001', 'MISSING', day(2))
        self.assertIn('UNKNOWN_THEME', unknown.pair_status.reasons)
        empty = self.calculate(comparison_data([(1, 10)], []), '000001', 'DEMO_THEME', day(2))
        self.assertIn('NO_THEME_OBSERVATIONS', empty.pair_status.reasons)
        for stock, theme, benchmark in [('DEMO_THEME', 'DEMO_THEME', None),
                                        ('000001', '000001', None),
                                        ('000001', 'DEMO_THEME', 'DEMO_THEME')]:
            with self.assertRaises(ByodError):
                self.calculate(data, stock, theme, day(2), benchmark_id=benchmark)

    def test_stale_synthetic_chart_is_not_current_fact(self):
        data = comparison_data([(1, 10), (2, 12), (3, 15)], [(1, 100), (2, 110)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(3))
        self.assertEqual(result.last_common_date, day(2))
        self.assertTrue(result.stale)
        self.assertEqual(result.pair_status.quality, 'PROTOTYPE')
        self.assertEqual(result.points[-1].date, day(2))
        self.assertFalse(result.current_theme_gap.available)
        self.assertEqual(result.current_theme_gap.lineage.source_kind, 'SYNTHETIC')

    def test_eligible_local_complete_and_missing_benchmark_separate(self):
        rows = [(i, i + 100) for i in range(1, 61)]
        data = comparison_data(rows, rows, local=True)
        result = self.calculate(data, '000001', 'DEMO_THEME', day(60), benchmark_id='MISSING')
        self.assertEqual(result.pair_status.quality, 'REAL')
        self.assertIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION', result.pair_status.reasons)
        self.assertFalse(result.benchmark_status.available)
        self.assertEqual(result.benchmark_status.quality, 'NOT_CONNECTED')
        self.assertIn('UNKNOWN_BENCHMARK', result.benchmark_status.reasons)

    def test_invalid_dates_and_normalized_types(self):
        from data.byod import ByodError
        data = comparison_data([(1, 10), (2, 12)], [(1, 100), (2, 110)])
        for query in ('2026-1-01', '20260101', '2026-02-30', '2027-01-01'):
            with self.assertRaises(ByodError):
                self.calculate(data, '000001', 'DEMO_THEME', query)
        for value in (True, '100', float('nan'), float('inf'), 0):
            points = tuple(replace(p, level=value) if p.kind == 'RESEARCH_THEME' else p for p in data.points)
            with self.assertRaises(ByodError):
                self.calculate(replace(data, points=points), '000001', 'DEMO_THEME', day(2))

    def test_numeric_range_no_infinity_and_immutable_no_io(self):
        from unittest.mock import patch
        import ast
        data = comparison_data([(1, 1e-300), (2, 1e300)], [(1, 100), (2, 110)])
        result = self.calculate(data, '000001', 'DEMO_THEME', day(2))
        self.assertFalse(result.pair_status.available)
        self.assertIn('NUMERIC_RANGE', result.pair_status.reasons)
        json.dumps(asdict(result), allow_nan=False)
        valid = comparison_data([(1, 10), (2, 12)], [(1, 100), (2, 110)])
        before = asdict(valid)
        with patch('builtins.open', side_effect=AssertionError('I/O forbidden')):
            a = self.calculate(valid, '000001', 'DEMO_THEME', day(2))
            b = self.calculate(valid, '000001', 'DEMO_THEME', day(2))
        self.assertEqual(a, b)
        self.assertEqual(asdict(valid), before)
        with self.assertRaises((AttributeError, TypeError)):
            a.points[0].stock_rebased = 1
        payload = json.dumps(asdict(a))
        self.assertNotIn('source_receipt', payload)
        self.assertNotIn('imported_at', payload)
        tree = ast.parse(Path(self.module.__file__).read_text())
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                name = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, 'id', '')
                self.assertNotIn(name, {'open', 'connect', 'now', 'utcnow', 'today', 'stat', 'read_text', 'read_bytes'})
