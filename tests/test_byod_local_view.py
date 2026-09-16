"""Synthetic local projections only; no application or real data bootstrap."""
from dataclasses import replace
import importlib
import json
import unittest
from unittest.mock import patch

from data.byod import ByodError
from test_byod_relationship_metadata import pair_data, metadata, day


def broad_entry(module, rows=80):
    from data.byod.models import SourceReceipt
    from data.byod.validation import normalize_rows
    from test_byod_adapters import HEADERS, manifest
    base = pair_data(rows)
    stocks = [f'{i:06d}' for i in range(1, 18)]
    entities = [dict(code=c, name='Invented ' + c, kind='STOCK') for c in stocks]
    entities.append(dict(code='X', name='Invented theme', kind='RESEARCH_THEME'))
    inputs = []
    for code in stocks:
        for point in base.points:
            if point.entity_id == '000001':
                raw = {h: getattr(point, h, None) for h in HEADERS}
                raw['entity_id'] = code
                inputs.append(raw)
    data = normalize_rows(inputs, manifest(entities=entities, as_of=day(300), amount_unit='CNY',
                          volume_unit='SHARES', turnover_unit='PERCENT'), 'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))
    raw = metadata(data)
    raw['memberships'] = [dict(raw['memberships'][0], stock_code=c, theme_id='X', source_ref='ref-' + c) for c in stocks]
    return module.prepare_entry('broad', data, metadata=raw, theme_id='X', benchmark_id=None, comparison_codes=tuple(stocks[1:]))


class LocalViewTests(unittest.TestCase):
    def setUp(self):
        try: self.module = importlib.import_module('data.byod.local_view')
        except ModuleNotFoundError: self.fail('D6A local projection is missing')

    def entry(self, data=None, memberships=True):
        data = data or pair_data(140)
        return self.module.prepare_entry('example', data, metadata=metadata(data) if memberships else None,
                                         theme_id='X', benchmark_id=None, comparison_codes=('000002',))

    def test_whitelist_chart_cutoff_snapshot_truth_and_privacy(self):
        entry = self.entry()
        value = self.module.project(entry, '000001', day(130))
        self.assertEqual(value['schema_version'], 'byod-workspace.v5')
        self.assertEqual(len(value['history']), 120)
        self.assertEqual(value['history'][-1]['date'], day(130))
        self.assertEqual(value['snapshot']['observation_date'], day(130))
        self.assertEqual(value['source']['quality'], 'PROTOTYPE')
        self.assertEqual(value['deferred_stages'], [])
        missing = self.module.project(entry, '000001', day(141))
        self.assertFalse(missing['snapshot']['available'])
        self.assertIsNone(missing['snapshot']['observation_date'])
        self.assertEqual(missing['last_observed_date'], day(139))
        payload = self.module.encode_response(value)
        for secret in (b'local_use_attested', b'row_locator', b'source_receipt', b'imported_at', b'protected_paths', b'NOT_AUTHORIZED'):
            self.assertNotIn(secret, payload)
        self.assertEqual(value, self.module.project(entry, '000001', day(130)))

    def test_graph_factors_and_membership_only_or_empty(self):
        entry = self.entry()
        value = self.module.project(entry, '000001', day(100))
        edges = value['graph']['edges']
        self.assertTrue(any(e['type'] == 'STOCK_RELATIONSHIP' for e in edges))
        memberships = [e for e in edges if e['type'] == 'RESEARCH_MEMBERSHIP']
        self.assertTrue(memberships)
        self.assertTrue(all('coefficient' not in e for e in memberships))
        detail = value['factor_details'][0]
        self.assertEqual(detail['coverage_percent'], 85)
        self.assertIsNone(detail['factors']['D']['value'])
        short = self.module.project(self.entry(pair_data(4)), '000001', day(3))
        self.assertTrue(short['graph']['edges'])
        self.assertFalse(any(e['type'] == 'STOCK_RELATIONSHIP' for e in short['graph']['edges']))
        empty = self.module.project(self.entry(pair_data(4), False), '000001', day(3))
        self.assertEqual(len(empty['graph']['nodes']), 1)
        self.assertEqual(empty['graph']['edges'], [])

    def test_registry_settings_bounds_and_query_validation(self):
        entry = self.entry()
        registry = self.module.prepare_registry((entry,))
        self.assertEqual(registry.entries, (entry,))
        with self.assertRaises((AttributeError, TypeError)): registry.entries = ()
        for entries in [(entry,) * 5, (entry, entry)]:
            with self.assertRaises(ByodError): self.module.prepare_registry(entries)
        for changes in [dict(theme_id='bad'), dict(comparison_codes=('000002',) * 17), dict(comparison_codes=('X',)), dict(benchmark_id='X')]:
            options = dict(metadata=None, theme_id='X', benchmark_id=None, comparison_codes=('000002',)); options.update(changes)
            with self.assertRaises(ByodError): self.module.prepare_entry('example', entry.dataset, **options)
        for code, cutoff in [('OTHER', day(2)), ('X', day(2)), ('000001', '2026-1-1'), ('000001', day(301))]:
            with self.assertRaises(ByodError): self.module.project(entry, code, cutoff)

    def test_request_local_pair_cache_and_revision_identity(self):
        entry = self.entry()
        actual = self.module.relationship_factors
        with patch.object(self.module, 'relationship_factors', wraps=actual) as count:
            first = self.module.project(entry, '000001', day(100))
            self.assertEqual(count.call_count, 1)
            self.module.project(entry, '000001', day(101))
            self.assertEqual(count.call_count, 2)
            self.module.project(entry, '000001', day(100))
            self.assertEqual(count.call_count, 3)
        other = self.entry(memberships=False)
        self.assertNotEqual(first['revision'], self.module.project(other, '000001', day(100))['revision'])

    def test_nonfinite_and_response_cap_fail_closed(self):
        entry = self.entry()
        bad = replace(entry.dataset, points=tuple(replace(p, close=float('nan')) if p.entity_id == '000001' else p for p in entry.dataset.points))
        with self.assertRaises(ByodError): self.module.project(replace(entry, dataset=bad), '000001', day(100))
        for value in [dict(bad=float('nan')), dict(large='x' * (2 * 1024 * 1024))]:
            with self.assertRaises(ByodError): self.module.encode_response(value)

    def test_graph_ceiling_pair_dedup_and_membership_truncation(self):
        entry = broad_entry(self.module)
        actual = self.module.relationship_factors
        with patch.object(self.module, 'relationship_factors', wraps=actual) as calls:
            value = self.module.project(entry, '000001', day(79))
        self.assertEqual(calls.call_count, 44)
        self.assertEqual(len(value['graph']['nodes']), 10)
        self.assertEqual(value['graph']['displayed_count'], 8)
        self.assertEqual(value['graph']['considered_count'], 16)
        self.assertTrue(value['graph']['truncated'])
        self.assertEqual(len([e for e in value['graph']['edges'] if e['type'] == 'STOCK_RELATIONSHIP']), 36)
        self.assertEqual([n['entity_id'] for n in value['graph']['nodes'] if n['type'] == 'STOCK'], [f'{i:06d}' for i in range(1, 10)])
        self.assertLess(len(self.module.encode_response(value)), 2 * 1024 * 1024)
        short = self.module.project(broad_entry(self.module, 4), '000001', day(3))
        self.assertTrue(short['graph']['truncated'], 'Omitted sourced membership candidates must be disclosed')

    def test_center_membership_without_comparison_has_source_truth(self):
        entry = replace(self.entry(pair_data(4, local=True)), comparison_codes=())
        value = self.module.project(entry, '000001', day(3))
        self.assertEqual(value['source']['quality'], 'REAL')
        self.assertEqual(value['factor_details'], [])
        edge = value['graph']['edges'][0]
        self.assertEqual(edge['quality'], 'PROTOTYPE')
        self.assertEqual(edge['source_provenance']['source_name'], 'Invented metadata')

    def test_theme_cap_prunes_unreachable_comparison_without_reselection(self):
        from data.byod.models import Entity
        from data.byod.validation import content_digest, parse_manifest
        data = pair_data(4)
        manifest = replace(data.manifest, entities=tuple(e for e in data.manifest.entities if e.kind == 'STOCK') +
                           tuple(Entity(t, 'Invented ' + t, 'RESEARCH_THEME') for t in ('A', 'B', 'C', 'Z')))
        manifest = parse_manifest(manifest)
        data = replace(data, manifest=manifest, content_digest=content_digest(manifest, data.points))
        raw = metadata(data)
        template = raw['memberships'][0]
        raw['memberships'] = [dict(template, stock_code=code, theme_id=theme, source_ref=code + '-' + theme)
                               for code, theme in [('000001', 'A'), ('000001', 'B'), ('000001', 'C'),
                                                   ('000001', 'Z'), ('000002', 'Z')]]
        entry = self.module.prepare_entry('cap', data, metadata=raw, theme_id='A', benchmark_id=None,
                                          comparison_codes=('000002',))
        result = self.module.project(entry, '000001', day(3))
        graph = result['graph']
        self.assertEqual([n['id'] for n in graph['nodes']], ['stock:000001', 'theme:A', 'theme:B', 'theme:C'])
        self.assertEqual((graph['considered_count'], graph['displayed_count']), (1, 0))
        self.assertTrue(graph['truncated'])
        self.assertIn('CONNECTIONS_OUTSIDE_THEME_LIMIT', graph['reasons'])
        self.assertTrue(result['factor_details'], 'Off-graph missing-state details remain inspectable')
        self.assertEqual([e['target'] for e in graph['edges']], ['theme:A', 'theme:B', 'theme:C'])

    def test_every_delivered_graph_is_center_reachable_without_dangling_edges(self):
        for entry, cutoff in [(self.entry(), day(100)), (self.entry(pair_data(4)), day(3)),
                              (self.entry(pair_data(4), False), day(3)), (broad_entry(self.module), day(79))]:
            graph = self.module.project(entry, '000001', cutoff)['graph']
            ids = {n['id'] for n in graph['nodes']}
            reached = {graph['center_id']}
            for edge in graph['edges']:
                self.assertIn(edge['source'], ids)
                self.assertIn(edge['target'], ids)
            while True:
                expanded = reached | {endpoint for edge in graph['edges'] if
                    edge['source'] in reached or edge['target'] in reached for endpoint in (edge['source'], edge['target'])}
                if expanded == reached: break
                reached = expanded
            self.assertEqual(reached, ids)
