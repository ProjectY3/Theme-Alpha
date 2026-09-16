"""D7B synthetic original-owner transport proofs; no real-market evidence."""
from dataclasses import fields, replace
import importlib
import json
import unittest
import time
from unittest.mock import patch

from data.byod.position_activity import position_activity
from data.byod.relative_strength import relative_strength
from test_byod_relative_strength import comparison_data, day
from test_byod_position_activity import dataset


class LocalAnalyticsTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.local_analytics')
        except ModuleNotFoundError:
            self.fail('D7B safe selected-date projection is missing')

    def compare(self, data, date, benchmark=None, code='000001'):
        before = repr(data)
        result = self.module.project_analytics(data, code, 'DEMO_THEME', date, benchmark_id=benchmark)
        self.assertEqual(result['schema_version'], 'selected-date-facts.v3')
        self.assertEqual(result['interpretation_state'], 'FACTS_ONLY')
        self.assertEqual(len(result['sources']), 1)
        bundles = result['price_date_facts'] + ([result['requested_facts']['facts']]
                   if result['requested_facts']['kind'] == 'missing-date' else [])
        self.assertLessEqual(len(bundles), 121)
        for bundle in bundles:
            pa = position_activity(data, code, bundle['date'])
            rs = relative_strength(data, code, 'DEMO_THEME', bundle['date'], benchmark_id=benchmark)
            facts = [(bundle['position'][key], getattr(pa, key)) for key in
                     ('high_60', 'low_60', 'position_60', 'distance_high_60', 'distance_low_60')]
            facts += [(bundle['activity'][key], getattr(pa.activity, key)) for key in ('baseline', 'ratio')]
            facts += [(bundle['relative'][key], getattr(rs, key)) for key in
                      ('current_theme_gap', 'current_benchmark_gap', 'theme_change_20', 'benchmark_change_20',
                       'pair_status', 'benchmark_status')]
            for actual, original in facts:
                expected = {f.name: getattr(original, f.name) for f in fields(original) if f.name != 'lineage'}
                expected['reasons'] = list(expected['reasons'])
                expected['source_ref'] = 'source-0'
                self.assertEqual(actual, expected)
                for field in ('source_id', 'source_name', 'source_kind', 'dataset_as_of',
                              'source_updated_at', 'adjustment', 'adjustment_vintage'):
                    self.assertEqual(result['sources'][0][field], getattr(original.lineage, field))
            self.assertEqual(bundle['activity']['selected_amount'], pa.activity.selected_amount)
            self.assertEqual(bundle['activity']['numeric_count'], pa.activity.numeric_count)
            self.assertEqual(bundle['activity']['category'], pa.activity.category)
            for key in ('theme_id', 'benchmark_id', 'date_basis_version', 'base_date', 'last_common_date', 'stale'):
                self.assertEqual(bundle['relative'][key], getattr(rs, key))
        self.assertEqual(repr(data), before)
        payload = json.dumps(result)
        for private in ('dataset_id', 'updated_at"', 'receipt', 'row_locator', 'local_use_attested'):
            if private == 'updated_at"':
                self.assertNotIn('"updated_at"', payload)
            else:
                self.assertNotIn(private, payload)
        return result

    def test_full_history_and_earliest_transport_preserve_original_windows(self):
        rows = [(i, 100 + i) for i in range(1, 241)]
        result = self.compare(comparison_data(rows, rows, rows), day(240), 'DEMO_MARKET')
        self.assertEqual(len(result['price_date_facts']), 120)
        self.assertEqual(result['price_date_facts'][0]['position']['position_60']['observed_count'], 60)
        self.assertEqual(result['requested_facts'], dict(kind='price-date-ref', date=day(240)))

    def test_missing_requested_date_is_not_last_observation(self):
        rows = [(i, 100 + i) for i in range(1, 141)]
        result = self.compare(comparison_data(rows, rows), day(141))
        missing = result['requested_facts']['facts']
        self.assertIsNone(missing['observation_date'])
        self.assertIsNone(missing['position']['position_60']['value'])
        self.assertEqual(missing['position']['position_60']['observed_count'], 60)
        self.assertEqual(missing['position']['position_60']['window_completeness'], 'PARTIAL')

    def test_empty_short_flat_zero_missing_and_local_truth(self):
        for amounts, flat, local in [([], False, False), ([10]*3, False, True),
                ([0]*70, True, False), ([10]*69+[None], False, False), ([10]*70, False, True)]:
            with self.subTest(amounts=len(amounts), flat=flat, local=local):
                self.compare(dataset(amounts, flat=flat, local=local), day(max(1, len(amounts))))

    def test_old_two_benchmark_stale_basis_and_unknown_stock(self):
        rows = [(i, 100+i) for i in range(1, 141)]
        result = self.compare(comparison_data(rows, rows, rows[:2]), day(140), 'DEMO_MARKET')
        relative = result['price_date_facts'][-1]['relative']
        self.assertEqual(relative['date_basis_version'], 'ALL_THREE_COMMON_V1')
        self.assertTrue(relative['stale'])
        self.assertIsNone(relative['current_theme_gap']['value'])
        self.compare(comparison_data(rows, rows), day(140), code='UNKNOWN')

    def test_composition_calls_context_once_graph_not_in_date_loop(self):
        from data.byod import local_view, local_relative
        from test_byod_local_view import broad_entry
        entry = broad_entry(local_view, 140)
        with patch.object(local_relative, 'selected_date_results', wraps=local_relative.selected_date_results) as context, \
                patch.object(local_view, 'relationship_factors', wraps=local_view.relationship_factors) as graph:
            value = local_view.project(entry, '000001', day(141))
        self.assertEqual(context.call_count, 1)
        self.assertEqual(graph.call_count, 44)
        self.assertEqual(value['schema_version'], 'byod-workspace.v5')
        self.assertEqual(value['deferred_stages'], [])
        self.assertEqual([f['date'] for f in value['analytics']['price_date_facts']], [p['date'] for p in value['history']])
        self.assertLess(len(local_view.encode_response(value)), 2*1024*1024)

    def test_whole_response_max_graph_long_labels_and_atomic_cap(self):
        from data.byod import local_view, ByodError
        from data.byod.validation import content_digest
        from test_byod_local_view import broad_entry
        start = time.perf_counter()
        entry = broad_entry(local_view, 140)
        manifest = replace(entry.dataset.manifest, source_name='测'*160, source_id='S'*80,
                           entities=tuple(replace(e, name='测'*160) for e in entry.dataset.manifest.entities))
        points = tuple(replace(p, source_id=manifest.source_id) for p in entry.dataset.points)
        data = replace(entry.dataset, manifest=manifest, points=points, content_digest=content_digest(manifest, points))
        meta = replace(entry.metadata, content_digest=data.content_digest,
                       sources=tuple(replace(s, source_name='测'*160) for s in entry.metadata.sources))
        entry = local_view.prepare_entry('D'*80, data, metadata=meta, theme_id='X', benchmark_id=None,
                                         comparison_codes=entry.comparison_codes)
        normalization = time.perf_counter()-start
        original_graph, original_analytics = local_view.relationship_factors, local_view.project_workspace_analytics
        for cutoff in (data.points[-1].date, day(141)):
            costs = dict(graph=0., analytics=0.)
            def graph(*args, **kwargs):
                start = time.perf_counter(); result = original_graph(*args, **kwargs)
                costs['graph'] += time.perf_counter()-start
                return result
            def analytics(*args, **kwargs):
                start = time.perf_counter(); result = original_analytics(*args, **kwargs)
                costs['analytics'] += time.perf_counter()-start
                return result
            with patch.object(local_view, 'relationship_factors', side_effect=graph), \
                    patch.object(local_view, 'project_workspace_analytics', side_effect=analytics):
                start = time.perf_counter(); response = local_view.project(entry, '000001', cutoff)
                total = time.perf_counter()-start
            start = time.perf_counter(); encoded = local_view.encode_response(response); encoding = time.perf_counter()-start
            self.assertEqual(len(response['factor_details']), 44)
            self.assertLessEqual(len(encoded), local_view.MAX_RESPONSE_BYTES)
            print(json.dumps(dict(cutoff=cutoff, bytes=len(encoded), normalization_registry=normalization,
                                  projection_total=total, encoding=encoding, **costs)))
            with patch.object(local_view, 'MAX_RESPONSE_BYTES', len(encoded)-1):
                with self.assertRaisesRegex(ByodError, 'RESPONSE_SIZE_LIMIT'):
                    local_view.project(entry, '000001', cutoff)

    def test_unknown_reason_and_changed_lineage_fail_atomically(self):
        from data.byod import ByodError
        data = dataset([10]*70)
        results = self.module.selected_date_results(data, '000001', 'DEMO_THEME', day(70))
        for altered in (replace(results[0].position_activity.high_60, reasons=('UNREVIEWED_REASON',)),
                        replace(results[0].position_activity.high_60, lineage=replace(
                            results[0].position_activity.high_60.lineage, source_name='Other source'))):
            changed = (replace(results[0], position_activity=replace(results[0].position_activity, high_60=altered)),)+results[1:]
            with patch.object(self.module, 'selected_date_results', return_value=changed):
                with self.assertRaisesRegex(ByodError, 'INVALID_PROJECTION'):
                    self.module.project_analytics(data, '000001', 'DEMO_THEME', day(70))
