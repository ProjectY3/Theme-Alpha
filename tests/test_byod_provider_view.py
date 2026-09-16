"""R5 page contracts: invented SYNTHETIC data only; no acquisition."""
from dataclasses import replace
from datetime import date, timedelta
import importlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from data.byod import ByodError
from data.byod.provider_config import parse_config
from data.byod.provider_store import EntitySnapshot, EntityHealth, make_generation, price_digest
from data.byod.provider_references import normalize_reference
from test_byod_provider_collection import config_value
from test_byod_r4_analytics import forward_rows, converted, reference, POLICY


def api(test, name='provider_view'):
    test.assertTrue((Path(__file__).parents[1]/'data/byod'/f'{name}.py').exists(), 'R5 provider-only owner missing')
    return importlib.import_module('data.byod.'+name)


def fixture(root, n=85, gaps=()):
    end=(date(2026,1,1)+timedelta(days=n-1)).isoformat()
    symbols=[dict(symbol='sz.'+c,name='Invented '+c,kind='STOCK') for c in ('000001','000002')]
    symbols.append(dict(symbol='sz.000003',name='Invented market',kind='MARKET_BENCHMARK'))
    refs=[dict(reference_id='calendar',kind='CALENDAR',symbol='',name='',date=None)]
    refs += [dict(reference_id='industry-'+s['symbol'],kind='INDUSTRY',symbol=s['symbol'],name=s['name'],date=end) for s in symbols[:2]]
    cfg=parse_config(config_value(root,symbols=symbols,references=refs,end_date=end,adjustment='FORWARD',adjustment_vintage='2026-07-01T00:00:00+00:00'))
    entries=[];health=[]
    for s in symbols:
        raw=forward_rows(s['symbol'][3:],n,gaps=gaps if s['kind']=='STOCK' else (),mode='FORWARD' if s['kind']=='STOCK' else 'RAW')
        raw.update(entity=dict(code=s['symbol'][3:],name=s['name'],kind=s['kind']),received_kind=s['kind'],received_name=s['name'])
        if s['kind']=='MARKET_BENCHMARK': raw['fetched_at']='2026-07-02T00:00:00+00:00'
        ds=converted(raw);e=EntitySnapshot(s['symbol'],1,'',(ds,));entries.append(replace(e,price_digest=price_digest(e,cfg)))
        health.append(EntityHealth(s['symbol'],raw['fetched_at'],raw['fetched_at'],end,raw['fetched_at'],None,False))
    snapshots=[];rh=[]
    for r in refs:
        raw=reference(r['kind'],end=end,symbol=r['symbol'],name=r['name'],requested_date=r['date'])
        snapshots.append(normalize_reference(raw,source_id=r['reference_id'],policy=POLICY))
        rh.append(EntityHealth(r['reference_id'],raw['fetched_at'],raw['fetched_at'],end,raw['fetched_at'],None,False))
    return cfg,make_generation(1,1,entries,health,cfg,snapshots,rh)


class ProviderViewTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name))

    def project(self, **kw):
        return api(self).project_stock(self.generation, self.cfg, '000001', **kw)

    def test_latest_market_missing_theme_and_per_series_lineage(self):
        value=self.project()
        self.assertEqual(value['schema_version'],'provider-workspace.v1')
        self.assertIsNone(value['theme']);self.assertEqual(value['as_of'],'2026-03-26')
        plot=value['relative_plot'];self.assertEqual(plot['comparator']['name'],'Invented market')
        self.assertEqual(plot['points'][0]['stock_index'],100)
        self.assertEqual(plot['points'][0]['comparator_index'],100)
        self.assertEqual({s['adjustment'] for s in value['sources']},{'RAW','FORWARD'})
        self.assertEqual(len({tuple(s['fetched_at']) for s in value['sources']}),2)
        self.assertTrue(value['graph']['edges']);self.assertEqual(value['graph']['center_id'],'stock:000001')

    def test_historical_no_future_membership_and_future_request_cutoff(self):
        value=self.project(as_of='2026-03-20')
        self.assertTrue(all(p['date']<='2026-03-20' for p in value['history']))
        self.assertFalse(any(e['type']=='INDUSTRY_MEMBERSHIP' for e in value['graph']['edges']))
        future=self.project(as_of='2026-08-10')
        self.assertEqual(future['requested_as_of'],'2026-08-10')
        self.assertEqual(future['as_of'],'2026-08-10')
        self.assertEqual(future['actual_data_cutoff'],'2026-03-26')
        self.assertFalse(future['snapshot']['available'])
        self.assertIsNone(future['snapshot']['close'])
        self.assertEqual(future['requested_facts_date'],'2026-08-10')
        self.assertEqual(future['requested_facts']['kind'],'missing-date')
        self.assertIsNone(future['requested_facts']['facts'])
        self.assertTrue(all(f['value'] is None for f in future['metrics']['returns']))
        self.assertFalse(any(e['type']=='INDUSTRY_MEMBERSHIP' for e in future['graph']['edges']))

    def test_warmup_calendar_endpoint_and_rolling_facts_match_owner(self):
        from data.byod.analytics_input import compose_generation
        from data.byod.position_activity import position_activity
        from data.byod.relative_strength import relative_strength
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=150,gaps=(144,))
        value=self.project();bundle=compose_generation(self.generation,policy=self.cfg.policy)
        self.assertLessEqual(len(value['history']),120)
        for day in (value['history'][0]['date'],value['history'][-1]['date'],value['relative_plot']['points'][0]['date']):
            actual=value['facts_by_date'][day]
            pa=position_activity(bundle,'000001',day)
            rs=relative_strength(bundle,'000001',None,day,benchmark_id='000003')
            self.assertEqual(actual['activity']['baseline']['value'],pa.activity.baseline.value)
            self.assertEqual(actual['relative']['benchmark_change_20']['value'],rs.benchmark_change_20.value)
        self.assertIsNone(value['metrics']['returns'][1]['value'])

    def test_bad_date_symbol_comparison_and_policy(self):
        for kw in ({'as_of':'bad'},{'comparison_codes':tuple(str(i) for i in range(17))}):
            with self.assertRaises(ByodError):self.project(**kw)
        with self.assertRaises(ByodError):api(self).project_stock(self.generation,self.cfg,'999999')
        cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
        with self.assertRaises(ByodError):api(self).project_stock(self.generation,cfg,'000001')

    def test_public_privacy_and_homepage(self):
        import json
        value=self.project();text=json.dumps(value)
        for token in ('row_locator','receipt_hash','requested_windows','"response"','"rows"',str(self.cfg.data_root)):
            self.assertNotIn(token,text)
        home=api(self).project_homepage(self.generation,self.cfg)
        self.assertEqual(home['schema_version'],'provider-homepage.v1')
        self.assertEqual(len(home['stocks']),2);self.assertIsNone(home['theme'])

    def test_factors_have_typed_classification_calendar_public_lineage(self):
        value=self.project();self.assertTrue('reference_sources' in value)
        references={s['id']:s for s in value['reference_sources']}
        detail=value['factor_details'][0]
        self.assertTrue(detail['factors']['A']['source_ids'])
        self.assertTrue(all(references[s]['kind']=='INDUSTRY' for s in detail['factors']['A']['source_ids']))
        self.assertTrue(any(s in references and references[s]['kind']=='CALENDAR' for s in detail['factors']['B']['source_ids']))
        self.assertEqual(detail['factors']['D']['source_ids'],[])

    def test_batch_replays_once_and_forged_digest_still_fails(self):
        import data.byod.analytics_input as ai
        with patch.object(ai,'compose_analytics',wraps=ai.compose_analytics) as replay:
            self.project()
        self.assertEqual(replay.call_count,1)
        bundle=ai.compose_generation(self.generation,policy=self.cfg.policy)
        with self.assertRaises(ByodError):ai.validate_input(replace(bundle,content_digest='forged'))

    def test_latest_is_subject_observation_not_benchmark_date(self):
        self.cfg,self.generation=fixture(Path(self.tmp.name),gaps=(84,))
        value=self.project()
        self.assertEqual(value['as_of'],'2026-03-25')
        self.assertTrue(value['snapshot']['available'])
        exact=self.project(as_of='2026-03-26')
        self.assertFalse(exact['snapshot']['available'])
        self.assertEqual(exact['subject_data_cutoff'],'2026-03-25')

    def test_projection_lease_nested_exit_copy_and_full_owner_parity(self):
        from contextvars import copy_context
        from data.byod.analytics_input import compose_generation, projection_generation, validate_input
        from data.byod.relationship_factors import relationship_factors
        normal=compose_generation(self.generation,policy=self.cfg.policy)
        expected=relationship_factors(normal,'000001','000002','2026-03-26')
        with projection_generation(self.generation,policy=self.cfg.policy) as outer:
            self.assertEqual(relationship_factors(outer,'000001','000002','2026-03-26'),expected)
            with self.assertRaises(ByodError):validate_input(replace(outer,content_digest='forged'))
            with projection_generation(self.generation,policy=self.cfg.policy) as inner:
                self.assertIsNot(inner,outer);validate_input(inner)
            validate_input(outer);copied=copy_context()
        import data.byod.analytics_input as ai
        with patch.object(ai,'compose_analytics',wraps=ai.compose_analytics) as replay:
            copied.run(validate_input,outer)
        self.assertEqual(replay.call_count,1)

    def test_projection_context_rejects_mutable_nested_reference(self):
        from data.byod.analytics_input import projection_generation
        ref=self.generation.references[0]
        generation=replace(self.generation,references=(replace(ref,calendar=list(ref.calendar)),)+self.generation.references[1:])
        with self.assertRaises(ByodError):
            with projection_generation(generation,policy=self.cfg.policy):
                pass

    def test_context_exception_and_concurrent_requests_are_isolated(self):
        from concurrent.futures import ThreadPoolExecutor
        from data.byod.analytics_input import projection_generation, validate_input
        import data.byod.analytics_input as ai
        with self.assertRaisesRegex(RuntimeError,'invented'):
            with projection_generation(self.generation,policy=self.cfg.policy) as bundle:
                raise RuntimeError('invented')
        with patch.object(ai,'compose_analytics',wraps=ai.compose_analytics) as replay:
            validate_input(bundle)
        self.assertEqual(replay.call_count,1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures=[pool.submit(self.project,as_of=day) for day in ('2026-03-01','2026-03-20')]
            results=[f.result(timeout=10) for f in futures]
        self.assertEqual([v['as_of'] for v in results],['2026-03-01','2026-03-20'])
