"""D5 synthetic formula and window contracts, not market acceptance."""
from copy import deepcopy
from dataclasses import asdict, replace
from datetime import date
import importlib
import json
import unittest
from unittest.mock import patch

from data.byod import ByodError
from test_byod_relationship_metadata import day, pair_data, metadata


def source_probe(n):
    """Bounded invented registry for correctness and optional non-gating timings."""
    from data.byod.models import SourceReceipt
    from data.byod.validation import normalize_rows
    from test_byod_adapters import manifest
    entities = [dict(code=c, name='Invented stock', kind='STOCK') for c in ('000001', '000002')]
    entities += [dict(code=f'T{i:05d}', name='Invented theme', kind='RESEARCH_THEME') for i in range(n)]
    data = normalize_rows([], manifest(entities=entities, as_of=day(300)), 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))
    raw = metadata(data)
    raw['sources'] = [dict(raw['sources'][0], source_id=f'S{i:05d}') for i in range(n)]
    template = raw['memberships'][0]
    raw['memberships'] = [dict(template, stock_code='000001' if i % 2 else '000002',
                               theme_id=f'T{i:05d}', source_id=f'S{i:05d}', source_ref=f'R{i:05d}') for i in range(n)]
    return data, raw


class RelationshipFactorTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.relationship_factors')
        except ModuleNotFoundError:
            self.fail('D5 relationship factors are missing')

    def calculate(self, data, raw=None, as_of=None, calendar=None, reverse=False):
        a, b = ('000002', '000001') if reverse else ('000001', '000002')
        return self.module.relationship_factors(data, a, b, as_of or max(p.date for p in data.points),
                                                metadata=raw, session_calendar=calendar)

    def test_jaccard_configured_partial_and_synthetic_precedence(self):
        for local, configured, expected in [(True, False, 'REAL'), (True, True, 'PARTIAL'), (False, True, 'PROTOTYPE')]:
            data = pair_data(local=local)
            result = self.calculate(data, metadata(data, configured=configured, local=local))
            self.assertAlmostEqual(result.a.value, 1 / 3)
            self.assertEqual(result.a.quality, expected)
            self.assertEqual(result.quality, expected)
            self.assertEqual(result.coverage_percent, 85)
            self.assertIsNone(result.d.value)
            self.assertIn('BUSINESS_SOURCE_AND_RULE_MISSING', result.d.reasons)

    def test_disjoint_zero_missing_and_temporal_membership(self):
        data = pair_data()
        raw = metadata(data)
        raw['memberships'] = [raw['memberships'][0], raw['memberships'][-1]]
        result = self.calculate(data, raw)
        self.assertEqual(result.a.value, 0)
        self.assertTrue(result.a.available)
        self.assertIsNone(self.calculate(data).a.value)
        for key, value in [('source_date', day(90)), ('effective_from', day(90)), ('effective_to', day(5))]:
            altered = deepcopy(raw); altered['memberships'][0][key] = value
            self.assertIsNone(self.calculate(data, altered).a.value)

    def test_intervals_match_both_endpoints_and_calendar_is_not_verified(self):
        data = pair_data(4, gaps_b=(1,))
        result = self.calculate(data)
        self.assertEqual(result.b.sample_count, 1)
        self.assertEqual(result.b.pair_identities, ((day(2), day(3)),))
        self.assertFalse(result.b.available)
        both = replace(data, points=tuple(p for p in data.points if p.date != day(1)))
        self.assertEqual(self.calculate(both).b.sample_count, 2)
        result = self.calculate(both, calendar=tuple(day(i) for i in range(4)))
        self.assertEqual(result.b.sample_count, 1)
        supplied = self.calculate(both, calendar=(day(0), day(2), day(3)))
        self.assertEqual(supplied.b.sample_count, 2)
        self.assertTrue(supplied.calendar_provided)
        self.assertFalse(supplied.calendar_verified)
        self.assertEqual(supplied.b.method_version, 'supplied-calendar-adjacent-return-correlation.v1')

    def test_calendar_and_query_validation(self):
        data = pair_data(4)
        for calendar in [(day(0), day(2)), (day(0), day(0)), (day(2), day(0)), ('2026-1-1',), True]:
            with self.assertRaises(ByodError): self.calculate(data, calendar=calendar)
        for query in ['2026-1-1', day(301), True]:
            with self.assertRaises(ByodError): self.calculate(data, as_of=query)
        for a, b in [('000001', '000001'), ('X', '000002'), (True, '000002')]:
            with self.assertRaises(ByodError): self.module.relationship_factors(data, a, b, day(3))

    def test_pearson_formula_guard_and_product_minimum(self):
        for ys, expected in [((.1, .2, .3), 1), ((.3, .2, .1), -1)]:
            value, reasons = self.module._pearson((.1, .2, .3), ys)
            self.assertAlmostEqual(value, expected)
            self.assertEqual(reasons, ())
        for xs in [(1, 1, 1), (1, 1 + 1e-14, 1), (.1, .1, .1)]:
            value, reasons = self.module._pearson(xs, (.1, .2, .3))
            self.assertIsNone(value)
            self.assertIn('NEGLIGIBLE_VARIATION', reasons)
        self.assertIsNone(self.calculate(pair_data(4)).b.value)
        value, _ = self.module._pearson((1e308, 5e307, 1e307), (1e308, 5e307, 1e307))
        self.assertAlmostEqual(value, 1)

    def test_b_window_counts_current_and_negative_measurement(self):
        for n, count, complete in [(41, 40, 'PARTIAL'), (60, 59, 'PARTIAL'), (61, 60, 'COMPLETE'), (90, 60, 'COMPLETE')]:
            result = self.calculate(pair_data(n))
            self.assertEqual(result.b.sample_count, count)
            self.assertEqual(result.b.window_completeness, complete)
            self.assertAlmostEqual(result.b.value, 1)
        data = pair_data(61)
        stale = self.calculate(data, as_of=day(61))
        self.assertIsNone(stale.b.value)
        self.assertIn('CURRENT_PAIR_MISSING', stale.b.reasons)
        points = []
        close = 100
        for point in data.points:
            if point.entity_id == '000002':
                i = (date.fromisoformat(point.date) - date(2026, 1, 1)).days
                close *= 1 - (.01 + (i % 7) * .003)
                point = replace(point, open=close, close=close, high=close * 1.1, low=close * .9)
            points.append(point)
        result = self.calculate(replace(data, points=tuple(points)))
        self.assertAlmostEqual(result.b.correlation, -1)
        self.assertEqual(result.b.value, 0)
        self.assertTrue(result.b.available)

    def test_c_warmup_and_independent_count(self):
        for n, expected in [(59, 39), (60, 40), (80, 60)]:
            result = self.calculate(pair_data(n))
            self.assertEqual(result.c.sample_count, expected)
            self.assertEqual(result.c.available, n >= 60)
        data = pair_data(80, amounts=[100 + i % 7 for i in range(80)])
        points = tuple(replace(p, amount=None) if p.date == day(70) else p for p in data.points)
        result = self.calculate(replace(data, points=points))
        self.assertLess(result.c.sample_count, result.b.sample_count)
        self.assertIn('CURRENT_PAIR_MISSING', result.c.reasons)

    def test_examined_numeric_failure_not_refilled_but_old_error_ignored(self):
        data = pair_data(100)
        for index, fails in [(90, True), (1, False)]:
            points = tuple(replace(p, amount=5e-324) if p.date == day(index) else
                           replace(p, amount=1e308) if index - 19 <= (date.fromisoformat(p.date) - date(2026, 1, 1)).days < index else p
                           for p in data.points)
            result = self.calculate(replace(data, points=points))
            self.assertEqual('NUMERIC_RANGE' in result.c.reasons, fails)
            if fails: self.assertIsNone(result.c.value)
        points = tuple(replace(p, open=5e-324, close=5e-324, low=5e-324, high=5e-324)
                       if p.date == day(90) else p for p in data.points)
        self.assertIn('NUMERIC_RANGE', self.calculate(replace(data, points=points)).b.reasons)

    def test_zero_median_is_missing_not_numeric_error(self):
        data = pair_data(90, amounts=[0] * 25 + [100 + i % 9 for i in range(65)])
        result = self.calculate(data)
        self.assertNotIn('NUMERIC_RANGE', result.c.reasons)
        self.assertTrue(result.c.available)

    def test_aggregation_integer_budgets_and_reconciliation(self):
        for values, coverage, score in [((.8, .6, .4, None), 85, 54 / 85),
                    ((.8, .6, .4, 0), 100, .54), ((.8, .6, None, None), 65, 46 / 65),
                    ((None, .6, .4, None), 50, None), ((None,) * 4, 0, None)]:
            result = self.module._synthetic_aggregate(values)
            self.assertEqual(result.coverage_percent, coverage)
            if score is None:
                self.assertIsNone(result.normalized_score)
                self.assertEqual(result.quality, 'NOT_CONNECTED')
            else:
                self.assertAlmostEqual(result.normalized_score, score)
                self.assertEqual(result.quality, 'PROTOTYPE')
                self.assertAlmostEqual(sum(c.normalized for c in result.contributions if c.normalized is not None), score)

    def test_symmetry_prefix_immutability_and_no_io(self):
        data = pair_data(90)
        raw = metadata(data)
        before = asdict(data)
        with patch('builtins.open', side_effect=AssertionError('No I/O')):
            result = self.calculate(data, raw, as_of=day(79))
        reverse = self.calculate(data, raw, as_of=day(79), reverse=True)
        self.assertEqual(result.normalized_score, reverse.normalized_score)
        prefix = replace(data, points=tuple(p for p in data.points if p.date <= day(79)))
        self.assertEqual(result, self.calculate(prefix, raw))
        self.assertEqual(before, asdict(data))
        with self.assertRaises((AttributeError, TypeError)): result.a.value = 0
        payload = json.dumps(asdict(result), allow_nan=False)
        self.assertNotIn('source_receipt', payload)
        self.assertNotIn('row_locator', payload)

    def test_production_exact_65_gate_and_mixed_synthetic_metadata(self):
        data = pair_data(61, local=True, amounts=[None] * 61)
        result = self.calculate(data, metadata(data, local=True))
        self.assertEqual(result.coverage_percent, 65)
        self.assertIsNotNone(result.normalized_score)
        self.assertEqual(result.quality, 'REAL')
        mixed = self.calculate(data, metadata(data))
        self.assertEqual(mixed.quality, 'PROTOTYPE')
        missing = metadata(data, configured=True, local=True)
        missing['memberships'] = missing['memberships'][:2]
        self.assertIn('MEMBERSHIP_MISSING', self.calculate(data, missing).a.reasons)

    def test_match_before_truncate_and_unmatched_error_does_not_poison(self):
        data = pair_data(100)
        # B's only observations are the first 61; retain exactly 60 old matched intervals.
        subset = replace(data, points=tuple(p for p in data.points if p.entity_id == '000001' or p.date <= day(60)))
        result = self.calculate(subset, as_of=day(99))
        self.assertEqual(result.b.sample_count, 60)
        self.assertEqual(result.b.end_date, day(60))
        self.assertIn('CURRENT_PAIR_MISSING', result.b.reasons)
        points = tuple(replace(p, close=5e-324, open=5e-324, low=5e-324, high=5e-324)
                       if p.entity_id == '000001' and p.date == day(80) else p for p in subset.points)
        self.assertNotIn('NUMERIC_RANGE', self.calculate(replace(subset, points=points)).b.reasons)

    def test_source_selection_single_traversal_and_eligible_truth(self):
        from types import SimpleNamespace
        from data.byod.relationship_metadata import parse_relationship_metadata
        data = pair_data(local=True)
        raw = metadata(data, local=True)
        raw['sources'] = [dict(raw['sources'][0], source_id=f's{i:03d}') for i in range(100)]
        raw['sources'][-1]['source_kind'] = 'SYNTHETIC'
        for membership in raw['memberships']:
            membership['source_id'] = 's099'
        raw['memberships'][0].update(source_id='s001', source_date=day(90))
        raw['memberships'][-1].update(source_id='s002', effective_to=day(2))
        parsed = parse_relationship_metadata(raw, data)
        reads = []

        class CountedMembership:
            def __init__(self, record): self.record = record
            def __getattr__(self, name):
                if name == 'source_id': reads.append(name)
                return getattr(self.record, name)

        counted = SimpleNamespace(sources=parsed.sources,
                                  memberships=tuple(CountedMembership(m) for m in parsed.memberships))
        with patch.object(self.module, 'parse_relationship_metadata', return_value=counted):
            result = self.calculate(data, raw)
        self.assertEqual(tuple(s.source_id for s in result.membership_sources), ('s099',))
        self.assertEqual(result.quality, 'PROTOTYPE')
        self.assertLessEqual(len(reads), 2, 'Eligible membership source IDs must be traversed once')
        raw['sources'][-1]['source_kind'] = 'LOCAL_BYOD'
        raw['sources'][1]['source_kind'] = 'SYNTHETIC'
        self.assertEqual(self.calculate(data, raw).quality, 'REAL')

    def test_public_type_hints_resolve_without_runtime_io(self):
        from typing import get_type_hints
        from data.byod.analytics_models import RelationshipFactors
        from data.byod.relationship_metadata import ResearchMembership, MembershipSource
        with patch('builtins.open', side_effect=AssertionError('No I/O')):
            hints = get_type_hints(RelationshipFactors)
        self.assertEqual(hints['memberships_a'], tuple[ResearchMembership, ...])
        self.assertEqual(hints['membership_sources'], tuple[MembershipSource, ...])

    def test_many_distinct_sources_retain_canonical_order(self):
        data, raw = source_probe(128)
        raw['sources'].reverse()
        raw['sources'].append(dict(raw['sources'][0], source_id='UNUSED'))
        result = self.calculate(data, raw, as_of=day(1))
        self.assertEqual(tuple(s.source_id for s in result.membership_sources), tuple(f'S{i:05d}' for i in range(128)))
