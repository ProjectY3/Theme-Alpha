"""Invented vectors only, including tests of the local-attestation truth branch."""
from dataclasses import asdict, replace
from datetime import date, timedelta
import importlib
import json
from pathlib import Path
import unittest

from data.byod.models import SourceReceipt
from data.byod.validation import normalize_rows
from test_byod_adapters import manifest, row


def synthetic_dataset(closes, *, source_kind='SYNTHETIC', gaps=None, amount='0', volume='', turnover='0'):
    start = date(2026, 1, 1)
    rows = []
    for index, close in enumerate(closes):
        day = start + timedelta(days=(gaps[index] if gaps is not None else index))
        rows.append(row(date=day.isoformat(), open=str(close), high=str(close + 1),
                        low=str(close / 2), close=str(close), amount=amount,
                        volume=volume, turnover_rate=turnover))
    metadata = manifest(as_of='2026-12-31', source_kind=source_kind,
                        local_use_attested=source_kind == 'LOCAL_BYOD')
    return normalize_rows(rows, metadata, 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))


class StockMetricsTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.stock_metrics')
        except ModuleNotFoundError:
            self.fail('D2 pure stock metric functionality is missing')
        self.calculate = self.module.stock_metrics

    def test_61_observation_returns_and_60_insufficiency(self):
        data = synthetic_dataset([100 + i for i in range(61)])
        result = self.calculate(data, '000001', data.points[-1].date)
        for intervals, expected in [(1, 1 / 159), (5, 1 / 31), (20, 1 / 7), (60, .6)]:
            fact = result.return_for(intervals)
            self.assertAlmostEqual(fact.value, expected, places=14)
            self.assertEqual(fact.unit, 'FRACTION')
            self.assertEqual(fact.observed_count, intervals + 1)
            self.assertEqual(fact.required_count, intervals + 1)
            self.assertEqual(fact.window_completeness, 'COMPLETE')
            self.assertEqual(fact.quality, 'PROTOTYPE')
        shorter = synthetic_dataset([100 + i for i in range(60)])
        fact = self.calculate(shorter, '000001', shorter.points[-1].date).return_for(60)
        self.assertIsNone(fact.value)
        self.assertEqual((fact.observed_count, fact.required_count), (60, 61))
        self.assertEqual(fact.quality, 'NOT_CONNECTED')
        self.assertEqual(fact.lineage.source_kind, 'SYNTHETIC')

    def test_high_low_ohlc_window_excludes_old_and_future_extremes(self):
        rows = [row(date='2026-01-01', open='500', close='500', high='10000', low='.01')]
        for j in range(1, 61):
            day = (date(2026, 1, 1) + timedelta(days=j)).isoformat()
            rows.append(row(date=day, open=str(j + 1), close=str(j + 1), high=str(j + 2), low=str(j + .5)))
        selected = rows[-1]['date']
        rows.append(row(date='2026-12-01', open='500', close='500', high='100000', low='.001'))
        data = normalize_rows(rows, manifest(as_of='2026-12-31'), 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))
        result = self.calculate(data, '000001', selected)
        self.assertEqual(result.high_60.value, 62)
        self.assertEqual(result.low_60.value, 1.5)
        self.assertEqual(result.high_60.start_date, '2026-01-02')
        self.assertEqual(result.high_60.end_date, selected)
        self.assertEqual(result.high_60.unit, 'CNY')
        short = self.calculate(data, '000001', '2026-01-02')
        self.assertIsNone(short.high_60.value)
        self.assertIsNone(short.low_60.value)

    def test_drawdown_partial_synthetic_and_local_attestation_precedence(self):
        for kind, quality in [('SYNTHETIC', 'PROTOTYPE'), ('LOCAL_BYOD', 'PARTIAL')]:
            data = synthetic_dataset([100, 120, 90, 108], source_kind=kind)
            result = self.calculate(data, '000001', '2026-01-04')
            self.assertAlmostEqual(result.current_drawdown.value, .10)
            self.assertAlmostEqual(result.maximum_drawdown.value, .25)
            for fact in (result.current_drawdown, result.maximum_drawdown):
                self.assertTrue(fact.available)
                self.assertEqual(fact.quality, quality)
                self.assertEqual(fact.lineage.source_kind, kind)
                self.assertEqual(fact.window_completeness, 'PARTIAL')
                self.assertEqual((fact.observed_count, fact.required_count), (4, 60))
                self.assertEqual((fact.start_date, fact.end_date), ('2026-01-01', '2026-01-04'))
            if kind == 'LOCAL_BYOD':
                self.assertIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION', result.current_drawdown.reasons)

    def test_drawdown_one_point_unavailable_rising_and_flat_are_zero(self):
        one = self.calculate(synthetic_dataset([100]), '000001', '2026-01-01')
        self.assertIsNone(one.current_drawdown.value)
        self.assertIsNone(one.maximum_drawdown.value)
        for closes in ([100, 101, 102], [100, 100, 100]):
            result = self.calculate(synthetic_dataset(closes), '000001', '2026-01-03')
            self.assertEqual(result.current_drawdown.value, 0)
            self.assertEqual(result.maximum_drawdown.value, 0)
        flat = self.calculate(synthetic_dataset([100, 100]), '000001', '2026-01-02')
        self.assertEqual(flat.return_for(1).value, 0)
        self.assertTrue(flat.return_for(1).available)

    def test_unknown_empty_and_missing_exact_date_do_not_substitute_stale(self):
        data = synthetic_dataset([100, 105], gaps=[0, 2])
        gap = self.calculate(data, '000001', '2026-01-02')
        self.assertEqual(gap.last_observed_date, '2026-01-01')
        self.assertFalse(gap.snapshot.available)
        self.assertIsNone(gap.snapshot.observation_date)
        self.assertIsNone(gap.snapshot.close)
        self.assertIn('EXACT_DATE_MISSING', gap.snapshot.reasons)
        self.assertTrue(all(f.value is None for f in gap.returns))
        unknown = self.calculate(data, 'UNLISTED', '2026-01-03')
        self.assertIn('UNKNOWN_STOCK', unknown.snapshot.reasons)
        self.assertIsNone(unknown.last_observed_date)
        empty = self.calculate(synthetic_dataset([]), '000001', '2026-01-01')
        self.assertIn('NO_OBSERVATIONS', empty.snapshot.reasons)
        self.assertIsNone(empty.last_observed_date)

    def test_invalid_query_and_code_are_bounded(self):
        from data.byod import ByodError
        data = synthetic_dataset([100])
        for query in ['2026-1-01', '2026-02-30', '20260101', '2027-01-01', True]:
            with self.assertRaises(ByodError):
                self.calculate(data, '000001', query)
        for code in [1, True, '', 'path/private']:
            with self.assertRaises(ByodError):
                self.calculate(data, code, '2026-01-01')

    def test_history_has_no_future_dependency_and_input_is_immutable(self):
        data = synthetic_dataset([100, 120, 90, 108])
        before = asdict(data)
        result = self.calculate(data, '000001', '2026-01-03')
        extended = synthetic_dataset([100, 120, 90, 108, 1000000])
        self.assertEqual(result, self.calculate(extended, '000001', '2026-01-03'))
        self.assertEqual(asdict(data), before)
        self.assertEqual(result, self.calculate(data, '000001', '2026-01-03'))
        with self.assertRaises((AttributeError, TypeError)):
            result.high_60.value = 10

    def test_snapshot_units_nulls_zeros_source_and_no_private_receipt(self):
        data = synthetic_dataset([100, 101])
        result = self.calculate(data, '000001', '2026-01-02')
        snap = result.snapshot
        self.assertEqual(result.code, '000001')
        self.assertEqual((snap.open, snap.high, snap.low, snap.close), (101, 102, 50.5, 101))
        self.assertEqual((snap.amount, snap.volume, snap.turnover_rate), (0, None, 0))
        self.assertEqual((snap.price_currency, snap.amount_unit, snap.volume_unit, snap.turnover_unit),
                         ('CNY', 'CNY', 'SHARES', 'PERCENT'))
        self.assertEqual(snap.lineage.source_id, 'invented')
        self.assertEqual(snap.lineage.adjustment, 'RAW')
        self.assertEqual(snap.lineage.adjustment_vintage, data.manifest.adjustment_vintage)
        payload = json.dumps(asdict(result), allow_nan=False)
        self.assertNotIn('source_receipt', payload)
        self.assertNotIn('imported_at', payload)
        self.assertNotIn('row_locator', payload)

    def test_complete_local_attestation_is_real_but_unavailable_facts_are_not(self):
        data = synthetic_dataset([100 + i for i in range(60)], source_kind='LOCAL_BYOD')
        result = self.calculate(data, '000001', data.points[-1].date)
        self.assertEqual(result.high_60.quality, 'REAL')
        self.assertEqual(result.current_drawdown.quality, 'REAL')
        self.assertEqual(result.return_for(60).quality, 'NOT_CONNECTED')
        self.assertIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION', result.high_60.reasons)

    def test_numeric_overflow_is_unavailable_not_infinite(self):
        data = synthetic_dataset([1e-300, 1e300])
        result = self.calculate(data, '000001', '2026-01-02')
        self.assertIsNone(result.return_for(1).value)
        self.assertIn('NUMERIC_RANGE', result.return_for(1).reasons)
        json.dumps(asdict(result), allow_nan=False)

    def test_invalid_normalized_scalar_types_fail_closed(self):
        from data.byod import ByodError
        data = synthetic_dataset([100, 101])
        for value in [True, '101', float('nan'), float('inf'), -1]:
            altered = replace(data, points=(data.points[0], replace(data.points[1], close=value)))
            with self.assertRaises(ByodError):
                self.calculate(altered, '000001', '2026-01-02')

    def test_calculation_has_no_io_or_current_clock_calls(self):
        import ast
        from unittest.mock import patch
        data = synthetic_dataset([100, 101])
        with patch('builtins.open', side_effect=AssertionError('I/O forbidden')):
            self.calculate(data, '000001', '2026-01-02')
        tree = ast.parse(Path(self.module.__file__).read_text())
        banned = {'open', 'connect', 'now', 'utcnow', 'today', 'time', 'stat', 'read_text', 'read_bytes'}
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                name = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, 'id', '')
                self.assertNotIn(name, banned)
