"""D4 invented observations only; local attestation branches are not market evidence."""
from dataclasses import asdict, replace
from datetime import date, timedelta
import importlib
import json
import unittest

from data.byod import ByodError
from data.byod.models import SourceReceipt
from data.byod.validation import normalize_rows
from test_byod_adapters import manifest, row


def dataset(amounts, *, flat=False, local=False):
    rows = []
    for i, amount in enumerate(amounts):
        j = i + 1
        rows.append(row(date=(date(2026, 1, 1) + timedelta(days=i)).isoformat(),
                        open=str(10 if flat else j + 1), close=str(10 if flat else j + 1),
                        high=str(10 if flat else j + 2), low=str(10 if flat else j + .5),
                        amount='' if amount is None else str(amount)))
    return normalize_rows(rows, manifest(as_of='2026-12-31', amount_unit='CNY',
                          source_kind='LOCAL_BYOD' if local else 'SYNTHETIC',
                          local_use_attested=local), 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))


class PositionActivityTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.position_activity')
        except ModuleNotFoundError:
            self.fail('D4 position/activity functionality is missing')

    def calculate(self, data, day=None, code='000001'):
        return self.module.position_activity(data, code, day or data.points[-1].date)

    def test_position_exact_vector_and_short_window(self):
        result = self.calculate(dataset([10] * 60))
        self.assertAlmostEqual(result.position_60.value, 119 / 121)
        self.assertAlmostEqual(result.distance_high_60.value, -1 / 62)
        self.assertAlmostEqual(result.distance_low_60.value, 119 / 3)
        self.assertEqual((result.high_60.value, result.low_60.value), (62, 1.5))
        self.assertEqual(result.position_60.unit, 'FRACTION_OF_RANGE')
        short = self.calculate(dataset([10] * 59))
        for fact in (short.position_60, short.distance_high_60, short.distance_low_60):
            self.assertIsNone(fact.value)
            self.assertEqual((fact.observed_count, fact.required_count), (59, 60))

    def test_flat_and_boundary_positions(self):
        result = self.calculate(dataset([10] * 60, flat=True))
        self.assertIsNone(result.position_60.value)
        self.assertIn('FLAT_RANGE', result.position_60.reasons)
        self.assertEqual((result.distance_high_60.value, result.distance_low_60.value), (0, 0))
        data = dataset([10] * 60)
        for close, expected in [(1.5, 0), (62, 1)]:
            point = replace(data.points[-1], open=close, close=close, low=1.5, high=62)
            result = self.calculate(replace(data, points=data.points[:-1] + (point,)))
            self.assertEqual(result.position_60.value, expected)

    def test_medians_and_selected_zero(self):
        for amounts, baseline, ratio, category in [([10] * 20 + [30], 10, 3, 'ACTIVE'),
                (list(range(1, 21)) + [20], 10.5, 40 / 21, 'ACTIVE'), ([10] * 20 + [0], 10, 0, 'LOW')]:
            result = self.calculate(dataset(amounts)).activity
            self.assertEqual(result.baseline.value, baseline)
            self.assertAlmostEqual(result.ratio.value, ratio)
            self.assertEqual(result.category, category)
            self.assertEqual(result.numeric_count, 20)
            self.assertEqual(result.baseline.unit, 'CNY')

    def test_thresholds_are_not_rounded(self):
        for amount, category in [(7, 'NORMAL'), (13, 'NORMAL'), (6.9, 'LOW'), (13.1, 'ACTIVE')]:
            self.assertEqual(self.calculate(dataset([10] * 20 + [amount])).activity.category, category)

    def test_null_not_rescued_from_older_observations(self):
        result = self.calculate(dataset([10] * 20 + [None])).activity
        self.assertEqual(result.numeric_count, 20)
        self.assertEqual(result.baseline.value, 10)
        self.assertEqual(result.ratio.observed_count, 20)
        self.assertEqual(result.ratio.window_completeness, 'COMPLETE')
        self.assertEqual(result.ratio.quality, 'NOT_CONNECTED')
        self.assertIn('MISSING_AMOUNT', result.ratio.reasons)
        self.assertIsNone(result.category)
        self.assertIsNone(result.selected_amount)
        self.assertIsNone(self.calculate(dataset([10] * 19)).activity.ratio.value)

    def test_zero_and_unrepresentable_midpoint_are_distinct(self):
        for amounts, reason in [([0] * 11 + [10] * 9, 'ZERO_MEDIAN'),
                                ([0] * 10 + [5e-324] * 10, 'NUMERIC_RANGE')]:
            result = self.calculate(dataset(amounts + [10])).activity
            self.assertIsNone(result.ratio.value)
            self.assertIsNone(result.category)
            self.assertIn(reason, result.ratio.reasons)
            self.assertEqual(result.baseline.value, 0 if reason == 'ZERO_MEDIAN' else None)
        for amount in [5e-324, 1e308]:
            result = self.calculate(dataset([amount] * 21)).activity
            self.assertEqual(result.baseline.value, amount)
            self.assertEqual(result.ratio.value, 1)

    def test_ratio_and_distance_overflow_are_unavailable(self):
        result = self.calculate(dataset([5e-324] * 20 + [1e308])).activity
        self.assertIsNone(result.ratio.value)
        self.assertIn('NUMERIC_RANGE', result.ratio.reasons)
        data = dataset([10] * 60)
        first = replace(data.points[0], low=5e-324)
        result = self.calculate(replace(data, points=(first,) + data.points[1:]))
        self.assertIsNone(result.distance_low_60.value)
        self.assertIn('NUMERIC_RANGE', result.distance_low_60.reasons)
        json.dumps(asdict(result), allow_nan=False)

    def test_positive_ratio_underflow_is_not_legitimate_zero(self):
        result = self.calculate(dataset([1e308] * 20 + [5e-324])).activity
        self.assertIsNone(result.ratio.value)
        self.assertFalse(result.ratio.available)
        self.assertEqual(result.ratio.quality, 'NOT_CONNECTED')
        self.assertIn('NUMERIC_RANGE', result.ratio.reasons)
        self.assertIsNone(result.category)
        self.assertEqual(result.baseline.value, 1e308)
        self.assertTrue(result.baseline.available)
        self.assertEqual(result.selected_amount, 5e-324)
        zero = self.calculate(dataset([1e308] * 20 + [0])).activity
        self.assertEqual(zero.ratio.value, 0)
        self.assertTrue(zero.ratio.available)
        self.assertEqual(zero.category, 'LOW')

    def test_missing_exact_unknown_and_invalid_queries(self):
        data = dataset([10] * 60)
        result = self.calculate(data, '2026-03-03')
        self.assertIsNone(result.position_60.value)
        self.assertIsNone(result.activity.ratio.value)
        self.assertIn('EXACT_DATE_MISSING', result.activity.ratio.reasons)
        self.assertEqual(result.last_observed_date, data.points[-1].date)
        unknown = self.calculate(data, code='OTHER')
        self.assertIn('UNKNOWN_STOCK', unknown.activity.ratio.reasons)
        for query in ['2026-1-01', '2027-01-01', True]:
            with self.assertRaises(ByodError):
                self.calculate(data, query)

    def test_future_and_older_extremes_do_not_enter_windows(self):
        data = dataset([10] * 62)
        before = self.calculate(data, data.points[60].date)
        points = list(data.points)
        points[0] = replace(points[0], high=1e300, low=5e-324, amount=1e300)
        points[-1] = replace(points[-1], high=1e300, low=5e-324, amount=1e300)
        self.assertEqual(before, self.calculate(replace(data, points=tuple(points)), data.points[60].date))

    def test_truth_immutability_and_public_serialization(self):
        for local, quality in [(False, 'PROTOTYPE'), (True, 'REAL')]:
            data = dataset([10] * 60, local=local)
            original = asdict(data)
            result = self.calculate(data)
            self.assertEqual(result.position_60.quality, quality)
            self.assertEqual(result.activity.ratio.quality, quality)
            self.assertEqual(asdict(data), original)
            self.assertEqual(result, self.calculate(data))
            if local:
                self.assertIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION', result.activity.ratio.reasons)
            with self.assertRaises((AttributeError, TypeError)):
                result.activity.category = 'ACTIVE'
            payload = json.dumps(asdict(result), allow_nan=False)
            for private in ('source_receipt', 'row_locator', 'imported_at'):
                self.assertNotIn(private, payload)

    def test_invalid_geometry_types_and_no_io(self):
        from unittest.mock import patch
        data = dataset([10] * 60)
        for changes in [dict(close=1000), dict(amount=True), dict(close='61'), dict(low=float('nan'))]:
            altered = replace(data, points=data.points[:-1] + (replace(data.points[-1], **changes),))
            with self.assertRaises(ByodError):
                self.calculate(altered)
        with patch('builtins.open', side_effect=AssertionError('No I/O')):
            self.calculate(data)
