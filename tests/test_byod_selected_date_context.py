"""D7A: exclusively SYNTHETIC differential and request-bounding contracts."""
from dataclasses import FrozenInstanceError, fields, is_dataclass, replace
import importlib
import unittest
from unittest.mock import patch

from data.byod.models import Entity, NormalizedDataset, StockHistoryPoint
from data.byod.position_activity import position_activity
from data.byod.relative_strength import relative_strength
from data.byod.stock_metrics import stock_metrics
from data.byod.validation import ByodError
from test_byod_relative_strength import comparison_data, day


class SelectedDateContextTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod._selected_date_context')
        except ModuleNotFoundError:
            self.fail('D7A selected-date helper is missing')

    def compare(self, data, as_of, code='000001', theme='DEMO_THEME', benchmark='DEMO_MARKET'):
        result = self.module.selected_date_results(data, code, theme, as_of, benchmark_id=benchmark)
        known = any(e.code == code and e.kind == 'STOCK' for e in data.manifest.entities)
        dates = sorted({p.date for p in data.points if known and isinstance(p, StockHistoryPoint)
                        and p.entity_id == code and p.date <= as_of})[-120:]
        self.assertEqual(tuple(item.date for item in result), tuple(sorted(set(dates + [as_of]))))
        self.assertIsInstance(result, tuple)
        self.assertLessEqual(len(result), 121)
        for item in result:
            with self.subTest(date=item.date):
                self.assertEqual(item.position_activity, position_activity(data, code, item.date))
                self.assertEqual(item.relative_strength, relative_strength(
                    data, code, theme, item.date, benchmark_id=benchmark))
        return result

    def test_dense_prior_windows_missing_date_and_no_lookahead(self):
        entries = [(i, 100 + i) for i in range(1, 241)]
        data = comparison_data(entries, entries, entries)
        result = self.compare(data, day(241))
        self.assertEqual(len(result), 121)
        self.assertEqual(result[0].position_activity.position_60.observed_count, 60)
        self.assertEqual(result[0].position_activity.activity.ratio.observed_count, 20)
        self.compare(data, day(180))

    def test_sparse_independent_full_intersections(self):
        data = comparison_data([(i, 100 + i) for i in range(1, 300) if i % 3],
                               [(i, 80 + i) for i in range(1, 300) if i % 5],
                               [(i, 120 + i) for i in range(1, 300) if i % 7])
        self.compare(data, day(300))

    def test_zero_one_old_two_benchmark_and_unmatched_presence(self):
        entries = [(i, 100 + i) for i in range(1, 240, 2)]
        for benchmark in ([], [(1, 100)], [(1, 100), (3, 120)], [(2, 100), (4, 120)]):
            with self.subTest(benchmark=benchmark):
                self.compare(comparison_data(entries, entries, benchmark), day(241))
        self.compare(comparison_data(entries, [(2, 100)], [(4, 120)]), day(241))

    def test_empty_unknown_and_same_code_all_kinds(self):
        entries = [(1, 10), (2, 20)]
        data = comparison_data(entries, entries, entries)
        self.compare(replace(data, points=()), day(3))
        self.compare(data, day(3), code='UNKNOWN')
        self.compare(data, day(3), theme='UNKNOWN', benchmark='UNKNOWN')
        self.compare(data, day(3), benchmark=None)
        catalog = tuple(Entity(code, 'Synthetic kind', kind) for code in
                        ('000001', 'DEMO_THEME', 'DEMO_MARKET') for kind in
                        ('STOCK', 'RESEARCH_THEME', 'MARKET_BENCHMARK'))
        self.compare(replace(data, manifest=replace(data.manifest, entities=catalog)), day(3))

    def test_null_zero_flat_short_and_numeric_range(self):
        from test_byod_position_activity import dataset
        for amounts, flat in [([10] * 19, False), ([10] * 70 + [None], False),
                              ([0] * 80, True), ([0] * 10 + [5e-324] * 10, False),
                              ([5e-324] * 79 + [1e308], False),
                              ([1e308] * 79 + [5e-324], False),
                              ([1e308] + [10] * 200, False)]:
            self.compare(dataset(amounts, flat=flat), day(len(amounts) + 1))
        entries = [(i, 5e-324 if i == 1 else 1e308) for i in range(1, 181)]
        self.compare(comparison_data(entries, [(i, 100) for i in range(1, 181)]), day(180))

    def test_invalid_original_fails_before_reduction(self):
        data = comparison_data([(1, 10), (2, 20)], [(1, 100), (2, 200)])
        entities = data.manifest.entities
        cases = [replace(data, manifest=replace(data.manifest, source_name='bad/name')),
                 replace(data, manifest=replace(data.manifest, entities=entities + (Entity('unused', 'bad/name', 'STOCK'),))),
                 replace(data, manifest=replace(data.manifest, entities=entities + (Entity('unused', 'Synthetic', 'BAD'),))),
                 replace(data, manifest=replace(data.manifest, entities=entities + (entities[0],))),
                 replace(data, points=tuple(reversed(data.points))),
                 replace(data, points=(replace(data.points[0], date='bad'),) + data.points[1:]),
                 replace(data, manifest=replace(data.manifest, entities=tuple(
                     e for e in entities if e.code != '000001') + (Entity('000001', 'Wrong kind', 'RESEARCH_THEME'),)))]
        for invalid in cases:
            with self.subTest(invalid=invalid):
                with self.assertRaises(ByodError) as expected:
                    stock_metrics(invalid, '000001', day(3))
                    relative_strength(invalid, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
                with patch.object(self.module, 'position_activity', wraps=position_activity) as d4, \
                     patch.object(self.module, 'relative_strength', wraps=relative_strength) as d3:
                    with self.assertRaises(ByodError) as actual:
                        self.module.selected_date_results(invalid, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
                    self.assertEqual(str(actual.exception), str(expected.exception))
                    self.assertEqual(d4.call_count, 0)
                    self.assertLessEqual(d3.call_count, 1)
                    if d3.call_count:
                        self.assertIs(d3.call_args.args[0], invalid)

    def test_bounds_original_references_immutable_results_and_no_io(self):
        entries = [(i, 100 + i) for i in range(1, 241)]
        data = comparison_data(entries, entries, [(1, 100), (2, 101)])
        before = repr(data)
        refs = {id(p): i for i, p in enumerate(data.points)}
        seen = []
        def d4(view, code, as_of):
            self.assertIsNot(view, data)
            self.assertLessEqual(len(view.points), 364)
            self.assertLessEqual(len(view.manifest.entities), 9)
            self.assertIs(view.source_receipt, data.source_receipt)
            self.assertEqual(view.content_digest, data.content_digest)
            ordinals = [refs[id(p)] for p in view.points]
            self.assertEqual(ordinals, sorted(set(ordinals)))
            self.assertTrue(all(p.date <= as_of for p in view.points))
            seen.append(view.manifest)
            return position_activity(view, code, as_of)
        with patch.object(self.module, 'stock_metrics', wraps=stock_metrics) as d2, \
             patch.object(self.module, 'position_activity', side_effect=d4) as d4_call, \
             patch.object(self.module, 'relative_strength', wraps=relative_strength) as d3, \
             patch('builtins.open', side_effect=AssertionError('file I/O')), \
             patch('sqlite3.connect', side_effect=AssertionError('DB I/O')), \
             patch('socket.socket', side_effect=AssertionError('network I/O')):
            result = self.module.selected_date_results(data, '000001', 'DEMO_THEME', day(241), benchmark_id='DEMO_MARKET')
        self.assertEqual(d2.call_count, 1)
        self.assertIs(d2.call_args.args[0], data)
        self.assertEqual(d4_call.call_count, 121)
        self.assertEqual(d3.call_count, 122)
        self.assertIs(d3.call_args_list[0].args[0], data)
        self.assertTrue(all(m is seen[0] for m in seen))
        self.assertEqual(repr(data), before)
        with self.assertRaises(FrozenInstanceError):
            result[0].date = day(1)
        def no_view(value):
            self.assertNotIsInstance(value, NormalizedDataset)
            if is_dataclass(value):
                for field in fields(value):
                    no_view(getattr(value, field.name))
            elif isinstance(value, tuple):
                for item in value:
                    no_view(item)
        no_view(result)

    def test_original_scan_counts_and_full_nine_kind_catalog(self):
        class CountedTuple(tuple):
            def __iter__(self):
                self.scans = getattr(self, 'scans', 0) + 1
                return super().__iter__()
        entries = [(i, 100 + i) for i in range(1, 241)]
        data = comparison_data(entries, entries, entries)
        points = CountedTuple(data.points)
        points.scans = 0
        entities = CountedTuple(tuple(Entity(code, 'Synthetic', kind) for code in
                              ('000001', 'DEMO_THEME', 'DEMO_MARKET', 'UNUSED') for kind in
                              ('STOCK', 'RESEARCH_THEME', 'MARKET_BENCHMARK')))
        entities.scans = 0
        data = replace(data, points=points, manifest=replace(data.manifest, entities=entities))
        observed = []
        def capture(view, code, as_of):
            observed.append(view.manifest.entities)
            return position_activity(view, code, as_of)
        with patch.object(self.module, 'position_activity', side_effect=capture):
            result = self.module.selected_date_results(data, '000001', 'DEMO_THEME', day(241), benchmark_id='DEMO_MARKET')
        self.assertEqual(len(result), 121)
        # D2 history + D3 stock/theme/benchmark + one request indexing scan.
        self.assertEqual(points.scans, 5)
        # Two original parse_manifest/asdict traversals + one catalog selection.
        self.assertEqual(entities.scans, 3)
        expected = tuple(e for e in entities if e.code != 'UNUSED')
        self.assertEqual(len(expected), 9)
        self.assertTrue(all(catalog is observed[0] for catalog in observed))
        self.assertEqual(observed[0], expected)
        self.assertTrue(all(a is b for a, b in zip(observed[0], expected)))

    def test_each_relevant_entity_invalid_date_chronology_and_kind_is_atomic(self):
        entries = [(1, 10), (2, 20)]
        data = comparison_data(entries, entries, entries)
        for code in ('000001', 'DEMO_THEME', 'DEMO_MARKET'):
            indices = [i for i, p in enumerate(data.points) if p.entity_id == code]
            for fault in ('date', 'chronology', 'kind'):
                with self.subTest(entity=code, fault=fault):
                    points = list(data.points)
                    if fault == 'date':
                        points[indices[0]] = replace(points[indices[0]], date='2026-02-30')
                    elif fault == 'chronology':
                        points[indices[0]], points[indices[1]] = points[indices[1]], points[indices[0]]
                    catalog = tuple(replace(e, kind='MARKET_BENCHMARK' if e.kind == 'STOCK' else 'STOCK')
                                    if fault == 'kind' and e.code == code else e for e in data.manifest.entities)
                    invalid = replace(data, points=tuple(points), manifest=replace(data.manifest, entities=catalog))
                    with self.assertRaises(ByodError) as expected:
                        stock_metrics(invalid, '000001', day(3))
                        relative_strength(invalid, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
                    with patch.object(self.module, 'position_activity', wraps=position_activity) as d4, \
                         patch.object(self.module, 'relative_strength', wraps=relative_strength) as d3:
                        with self.assertRaises(ByodError) as actual:
                            self.module.selected_date_results(invalid, '000001', 'DEMO_THEME', day(3), benchmark_id='DEMO_MARKET')
                    self.assertEqual(str(actual.exception), str(expected.exception))
                    self.assertEqual(d4.call_count, 0)
                    self.assertLessEqual(d3.call_count, 1)

    def test_closed_date_input_and_future_values_ignored(self):
        data = comparison_data([(1, 10), (2, 20), (3, 30)], [(1, 100), (2, 200)])
        points = tuple(replace(p, amount=-1, close=float('nan')) if p.entity_id == '000001'
                       and p.date == day(3) else p for p in data.points)
        self.compare(replace(data, points=points), day(2))
        with self.assertRaises(TypeError):
            self.module.selected_date_results(data, '000001', 'DEMO_THEME', day(2), dates=[day(3)])
        with self.assertRaises(ByodError) as error:
            self.module.selected_date_results(data, '000001', 'DEMO_THEME', '2027-01-01')
        self.assertEqual(error.exception.reason, 'QUERY_BEYOND_DATASET')

    def test_module_has_no_io_graph_or_private_view_export(self):
        import ast
        import inspect
        import data.byod as public_api
        tree = ast.parse(inspect.getsource(self.module))
        imports = {node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom)}
        self.assertEqual(imports, {'bisect', 'dataclasses', 'analytics_models', 'models',
                                  'position_activity', 'relative_strength', 'stock_metrics'})
        self.assertFalse(any(isinstance(n, ast.Import) for n in ast.walk(tree)))
        self.assertFalse(hasattr(public_api, 'selected_date_results'))
        self.assertFalse(hasattr(public_api, 'SelectedDateResult'))
        banned = {'check_dataset', 'normalize_rows', 'content_digest', 'asdict', 'open',
                  'relationship_factors', 'relationship_metadata', 'time', 'now'}
        calls = {n.func.id for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
        self.assertFalse(calls & banned)


if __name__ == '__main__':
    unittest.main()
