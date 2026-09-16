"""D8 fixed-basis transport: only invented, original-owner data."""
from dataclasses import asdict, fields, replace
import importlib
import inspect
import json
import unittest
import time
from unittest.mock import patch

from data.byod._selected_date_context import selected_date_results
from data.byod.local_analytics import project_analytics
from data.byod.position_activity import position_activity
from data.byod.relative_strength import relative_strength
from test_byod_relative_strength import comparison_data, day


class LocalRelativeTests(unittest.TestCase):
    def projector(self):
        try:
            return importlib.import_module('data.byod.local_relative')
        except ModuleNotFoundError:
            self.fail('D8 shared fixed-plot projection is not implemented')

    def test_opt_in_old_dates_and_default_equality(self):
        self.assertIn('include_comparison_dates', inspect.signature(selected_date_results).parameters)
        rows = [(i, 100+i) for i in range(1, 301)]
        data = comparison_data(rows, rows, rows[60:120])
        default = selected_date_results(data, '000001', 'DEMO_THEME', day(301), benchmark_id='DEMO_MARKET')
        extended = selected_date_results(data, '000001', 'DEMO_THEME', day(301), benchmark_id='DEMO_MARKET', include_comparison_dates=True)
        self.assertEqual(len(default), 121)
        self.assertEqual(len(extended), 181)
        by_date = {r.date:r for r in extended}
        self.assertEqual(default, tuple(by_date[r.date] for r in default))
        for result in extended[:60]:
            self.assertEqual(result.position_activity, position_activity(data, '000001', result.date))
            self.assertEqual(result.relative_strength, relative_strength(data, '000001', 'DEMO_THEME', result.date, benchmark_id='DEMO_MARKET'))
            self.assertTrue(result.position_activity.position_60.available)
            self.assertTrue(result.position_activity.activity.ratio.available)

    def compare(self, data, date, benchmark=None):
        module = self.projector()
        before = repr(data)
        with patch.object(module, 'selected_date_results', wraps=module.selected_date_results) as context:
            analytics, plot = module.project_workspace_analytics(data, '000001', 'DEMO_THEME', date, benchmark_id=benchmark)
        self.assertEqual(context.call_count, 1)
        self.assertTrue(context.call_args.kwargs['include_comparison_dates'])
        self.assertEqual(analytics, project_analytics(data, '000001', 'DEMO_THEME', date, benchmark_id=benchmark))
        original = relative_strength(data, '000001', 'DEMO_THEME', date, benchmark_id=benchmark)
        keys = ('date','stock_rebased','theme_rebased','benchmark_rebased','stock_theme_gap','stock_benchmark_gap')
        self.assertEqual(plot['points'], [{k:getattr(p,k) for k in keys} for p in original.points])
        for key in ('date_basis_version','base_date','last_common_date','stale'):
            self.assertEqual(plot[key], getattr(original,key))
        for key in ('pair_status','benchmark_status'):
            status = getattr(original,key)
            expected = {f.name:getattr(status,f.name) for f in fields(status) if f.name!='lineage'}
            expected.update(reasons=list(status.reasons),source_ref='source-0')
            self.assertEqual(plot[key],expected)
        existing = {f['date'] for f in analytics['price_date_facts']}
        self.assertEqual([f['date'] for f in plot['extra_date_facts']], [p.date for p in original.points if p.date not in existing])
        for f in plot['extra_date_facts']:
            pa = position_activity(data,'000001',f['date'])
            self.assertEqual(f['activity']['selected_amount'],pa.activity.selected_amount)
            for actual, fact in [(f['position']['position_60'],pa.position_60),(f['activity']['ratio'],pa.activity.ratio)]:
                self.assertEqual(actual['value'],fact.value)
                self.assertEqual(actual['quality'],fact.quality)
                self.assertEqual(actual['start_date'],fact.start_date)
        self.assertEqual(repr(data),before)
        for private in ('stock_level','theme_level','benchmark_level','dataset_digest','stock_only','row_locator','receipt','updated_at"'):
            self.assertNotIn(private,json.dumps(plot))
        return analytics,plot

    def test_full_old_two_and_sparse_sixty_fixed_points(self):
        rows=[(i,100+i) for i in range(1,301)]
        for theme,bench in [(rows,rows),(rows,rows[60:62]),(rows[:120:2],None),(rows,rows[60:120])]:
            self.compare(comparison_data(rows,theme,bench or ()),day(301),'DEMO_MARKET' if bench is not None else None)

    def test_empty_short_one_benchmark_and_numeric_domain(self):
        cases=[([],[],None), ([(1,100)],[(1,100)],None),
               ([(i,100+i) for i in range(1,5)],[(i,100+i) for i in range(1,5)],[(1,100)]),
               ([(1,1e308),(2,5e-324)],[(1,1e308),(2,5e-324)],None),
               ([(1,5e-324),(2,1e308)],[(1,100),(2,100)],None)]
        for stock,theme,bench in cases:
            self.compare(comparison_data(stock,theme,bench or ()),day(4),'DEMO_MARKET' if bench is not None else None)

    def test_v3_composes_fixed_plot_and_retains_atomic_cap(self):
        module=self.projector()
        from data.byod import local_view
        rows=[(i,100+i) for i in range(1,141)]
        entry=local_view.prepare_entry('example',comparison_data(rows,rows,rows),metadata=None,comparison_codes=[],theme_id='DEMO_THEME',benchmark_id='DEMO_MARKET')
        response=local_view.project(entry,'000001',day(140))
        self.assertEqual(response['schema_version'],'byod-workspace.v5')
        self.assertEqual(response['deferred_stages'],[])
        self.assertEqual(response['relative_plot'],module.project_workspace_analytics(entry.dataset,'000001','DEMO_THEME',day(140),benchmark_id='DEMO_MARKET')[1])
        self.assertLessEqual(len(local_view.encode_response(response)),2*1024*1024)

    def test_extra_targets_keep_original_scan_and_reference_bounds(self):
        from data.byod import _selected_date_context as context
        class CountedTuple(tuple):
            def __iter__(self):
                self.scans=getattr(self,'scans',0)+1
                return super().__iter__()
        rows=[(i,100+i) for i in range(1,301)]
        data=comparison_data(rows,rows,rows[60:120])
        points=CountedTuple(data.points)
        originals={id(p) for p in points}
        data=replace(data,points=points)
        points.scans=0
        def d4(view,code,date):
            self.assertLessEqual(len(view.points),364)
            self.assertLessEqual(len(view.manifest.entities),9)
            self.assertTrue(all(id(p) in originals and p.date<=date for p in view.points))
            return position_activity(view,code,date)
        with patch.object(context,'position_activity',side_effect=d4) as calls:
            result=context.selected_date_results(data,'000001','DEMO_THEME',day(301),benchmark_id='DEMO_MARKET',include_comparison_dates=True)
        self.assertEqual(len(result),181)
        self.assertEqual(calls.call_count,181)
        self.assertEqual(points.scans,5)

    def test_maximum_complete_response_with_sixty_older_fact_bundles(self):
        from data.byod import local_view, ByodError
        from data.byod.models import Entity, ThemeHistoryPoint, MarketBenchmarkPoint
        from data.byod.validation import HEADERS, normalize_rows
        from test_byod_local_view import broad_entry
        start=time.perf_counter()
        entry=broad_entry(local_view,300)
        source='S'*80
        manifest=replace(entry.dataset.manifest,source_name='测'*160,source_id=source,
                         entities=tuple(replace(e,name='测'*160) for e in entry.dataset.manifest.entities)+(Entity('B','测'*160,'MARKET_BENCHMARK'),))
        stock=[p for p in entry.dataset.points if p.entity_id=='000001']
        points=tuple(replace(p,source_id=source) for p in entry.dataset.points)
        points+=tuple(ThemeHistoryPoint('X',p.date,100+i,source,'synthetic') for i,p in enumerate(stock))
        points+=tuple(MarketBenchmarkPoint('B',p.date,100+i,source,'synthetic') for i,p in enumerate(stock[60:120]))
        data=normalize_rows([{k:asdict(p).get(k) for k in HEADERS} for p in points],manifest,'csv.v1',entry.dataset.source_receipt)
        meta=replace(entry.metadata,content_digest=data.content_digest,sources=tuple(replace(s,source_name='测'*160) for s in entry.metadata.sources))
        entry=local_view.prepare_entry('D'*80,data,metadata=meta,theme_id='X',benchmark_id='B',comparison_codes=entry.comparison_codes)
        setup=time.perf_counter()-start
        costs=dict(graph=0.,analytics=0.)
        original_graph,original_analytics=local_view.relationship_factors,local_view.project_workspace_analytics
        def measured(fn,key):
            def call(*args,**kwargs):
                start=time.perf_counter();result=fn(*args,**kwargs);costs[key]+=time.perf_counter()-start
                return result
            return call
        with patch.object(local_view,'relationship_factors',side_effect=measured(original_graph,'graph')) as graph, \
             patch.object(local_view,'project_workspace_analytics',side_effect=measured(original_analytics,'analytics')) as analytics:
            start=time.perf_counter();response=local_view.project(entry,'000001',day(300));elapsed=time.perf_counter()-start
        self.assertEqual(graph.call_count,44)
        self.assertEqual(analytics.call_count,1)
        self.assertEqual(len(response['analytics']['price_date_facts']),120)
        self.assertEqual(len(response['relative_plot']['extra_date_facts']),60)
        self.assertEqual(len(response['relative_plot']['points']),60)
        start=time.perf_counter();encoded=local_view.encode_response(response);encoding=time.perf_counter()-start
        self.assertLessEqual(len(encoded),local_view.MAX_RESPONSE_BYTES)
        print(json.dumps(dict(bytes=len(encoded),setup=setup,projection=elapsed,encoding=encoding,**costs)))
        with patch.object(local_view,'MAX_RESPONSE_BYTES',len(encoded)-1):
            with self.assertRaisesRegex(ByodError,'RESPONSE_SIZE_LIMIT'):
                local_view.project(entry,'000001',day(300))
