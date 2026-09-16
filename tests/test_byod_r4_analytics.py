"""R4 contracts using ONLY invented observations and stub provider envelopes."""
from copy import deepcopy
from dataclasses import replace
from datetime import date, timedelta
import importlib
from pathlib import Path
import tempfile
import unittest

from data.byod import ByodError
from data.byod.baostock_adapter import BaoStockAdapter
from data.byod.position_activity import position_activity
from test_byod_position_activity import dataset
from test_byod_provider_adapter import response, FIELDS
from test_byod_provider_collection import config_value, fake_response

POLICY = dict(display_enabled=True, rights_status='UNVERIFIED', restricted=False)


def owner(test, name):
    test.assertTrue((Path(__file__).parents[1]/'data/byod'/f'{name}.py').exists(), 'expected R4 '+name)
    return importlib.import_module('data.byod.'+name)


def reference(kind='CALENDAR', *, start='2026-01-01', end='2026-01-03', symbol='', name='', requested_date=None):
    raw = dict(schema_version='provider-reference-response.v1', provider='BAOSTOCK',provider_version='0.9.3',
        endpoint='public-api.baostock.com:10030',origin='SYNTHETIC',kind=kind,
        requested_symbol=symbol,received_symbol=symbol,received_name=name,
        requested_start=start,requested_end=end,requested_date=requested_date,
        fetched_at='2026-07-01T00:00:00+00:00',error_code='0',single_page_complete=True,
        fields=['calendar_date','is_trading_day'],rows=[])
    first,last=date.fromisoformat(start),date.fromisoformat(end)
    raw['rows']=[[(first+timedelta(days=i)).isoformat(),'1'] for i in range((last-first).days+1)]
    if kind=='INDUSTRY':
        raw['fields']=['updateDate','code','code_name','industry','industryClassification']
        raw['rows']=[[requested_date,symbol,name,'Invented coarse industry','Invented classification']]
    return raw


def forward_rows(code='000001', n=85, *, gaps=(), mode='FORWARD'):
    rows=[]
    for i in range(n):
        d=(date(2026,1,1)+timedelta(days=i)).isoformat()
        close=100+i+(i%7)/5
        rows.append([d,'sz.'+code,str(close),str(close+2),str(close-2),str(close),'100',
                     '1000',str(100+(i*i)%37),'2' if mode=='FORWARD' else '3','1',
                     '0' if i in gaps else '1','0'])
    return response(entity=dict(code=code,name='Invented '+code,kind='STOCK'),
        requested_symbol='sz.'+code,received_symbol='sz.'+code,received_name='Invented '+code,
        requested_end=rows[-1][0],rows=rows,adjustment=mode,
        fetched_at='2026-07-01T00:00:00+00:00',adjustment_vintage='2026-07-01T00:00:00+00:00')


def converted(raw):
    return BaoStockAdapter().convert(raw,dataset_id='invented-'+raw['entity']['code'],source_id='invented-sdk',policy=POLICY)


class R4ActivityTests(unittest.TestCase):
    def test_provider_reason_consumer_accepts_new_bounded_reasons(self):
        from data.byod.local_analytics import REASONS
        self.assertTrue({'PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION','EXACT_SESSION_ENDPOINT_MISSING',
            'INTERVENING_SESSION_GAPS'}<=REASONS)

    def test_prior_twenty_requires_twenty_one_observations(self):
        result=position_activity(dataset(list(range(1,21))),'000001','2026-01-20')
        self.assertIsNone(result.activity.baseline.value)
        self.assertEqual(result.activity.baseline.observed_count,19)

    def test_current_excluded_extreme_and_missing(self):
        result=position_activity(dataset(list(range(1,21))+[1000]),'000001','2026-01-21')
        self.assertEqual(result.activity.baseline.value,10.5)
        self.assertAlmostEqual(result.activity.ratio.value,1000/10.5)
        result=position_activity(dataset([10]*20+[None]),'000001','2026-01-21')
        self.assertEqual(result.activity.baseline.value,10)
        self.assertIsNone(result.activity.ratio.value)
        self.assertIn('MISSING_AMOUNT',result.activity.ratio.reasons)

    def test_missing_prior_not_skipped_zero_and_version(self):
        result=position_activity(dataset([10]*20+[None,0]),'000001','2026-01-22')
        self.assertIsNone(result.activity.baseline.value)
        result=position_activity(dataset([10]*20+[0]),'000001','2026-01-21')
        self.assertEqual(result.activity.ratio.value,0)
        self.assertEqual(result.method_version,'position-activity.v2-prior20')


class R4ForwardTests(unittest.TestCase):
    def test_forward_receipt_roundtrip_and_mixed_flag_rejected(self):
        raw=forward_rows(n=3)
        try: data=converted(raw)
        except ByodError as exc: self.fail('FORWARD capability missing: '+exc.reason)
        from data.byod.store import encode_dataset,decode_dataset
        self.assertEqual(decode_dataset(encode_dataset(data)),data)
        self.assertEqual(data.points[0].adjustment,'FORWARD')
        self.assertEqual(data.manifest.adjustment_vintage,data.source_receipt.response.fetched_at)
        raw['rows'][1][9]='3'
        with self.assertRaises(ByodError): converted(raw)

    def test_operator_tag_not_captured_forward_vintage(self):
        raw=forward_rows(n=3);raw['adjustment_vintage']='2026-01-01T00:00:00+00:00'
        try: data=converted(raw)
        except ByodError as exc: self.fail('FORWARD capability missing: '+exc.reason)
        self.assertEqual(data.manifest.adjustment_vintage,data.source_receipt.response.fetched_at)
        self.assertNotEqual(data.manifest.adjustment_vintage,raw['adjustment_vintage'])

    def test_full_window_forward_refresh_and_failure_retention(self):
        from data.byod.provider_config import parse_config
        from data.byod.provider_collection import Collector
        with tempfile.TemporaryDirectory() as tmp:
            try: cfg=parse_config(config_value(Path(tmp),adjustment='FORWARD'))
            except ByodError as exc: self.fail('FORWARD config missing: '+exc.reason)
            calls=[]
            def transport(job):
                calls.append(job)
                raw=fake_response(job,days=('2026-01-01','2026-01-03'))
                raw['adjustment']='FORWARD'
                for r in raw['rows']: r[9]='2'
                return raw
            c=Collector(cfg,transport=transport,sleep=lambda _:None)
            first=c.run('init'); calls.clear();second=c.run('update')
            self.assertEqual(len(calls),2)
            self.assertEqual(len(second.entities),2)
            self.assertTrue(all(j['start']==cfg.start_date for j in calls))
            self.assertTrue(all(len(e.segments)==1 for e in second.entities))
            self.assertEqual(first.price_version,second.price_version)
            c.transport=lambda j: dict(transport(j),rows=[])
            with self.assertRaises(ByodError):c.run('update')
            self.assertEqual(c.store().read(),second)


class R4ReferenceTests(unittest.TestCase):
    def test_calendar_full_window_closed_tokens_and_tampering(self):
        mod=owner(self,'provider_references')
        snap=mod.normalize_reference(reference(),source_id='invented-calendar',policy=POLICY)
        self.assertEqual(snap.trading_dates,('2026-01-01','2026-01-02','2026-01-03'))
        for altered in (dict(reference(),rows=reference()['rows'][:-1]),
                        dict(reference(),rows=[['2026-01-01','true']])):
            with self.assertRaises(ByodError):mod.normalize_reference(altered,source_id='invented-calendar',policy=POLICY)
        with self.assertRaises(ByodError):mod.validate_reference(replace(snap,content_sha256='0'*64))

    def test_industry_is_exact_date_not_effective_interval(self):
        mod=owner(self,'provider_references')
        raw=reference('INDUSTRY',symbol='sz.000001',name='Invented 000001',requested_date='2026-01-03')
        snap=mod.normalize_reference(raw,source_id='industry',policy=POLICY)
        self.assertEqual(snap.memberships_at('2026-01-02'),())
        self.assertEqual(snap.memberships_at('2026-01-04'),())
        self.assertEqual(snap.memberships_at('2026-01-03')[0].kind,'INDUSTRY')
        raw['rows'][0][0]='2026-01-04'
        with self.assertRaises(ByodError):mod.normalize_reference(raw,source_id='industry',policy=POLICY)
        for policy in (dict(POLICY,display_enabled=False),dict(POLICY,rights_status='RESTRICTED')):
            with self.assertRaises(ByodError):mod.normalize_reference(reference(),source_id='calendar',policy=policy)


class R4CompositionTests(unittest.TestCase):
    def test_comparison_discloses_reference_lineage_without_private_response_rows(self):
        from dataclasses import asdict
        import json
        from data.byod.relationship_factors import relationship_factors
        result=relationship_factors(self.bundle(),'000001','000002','2026-03-26')
        encoded=json.dumps(asdict(result))
        self.assertNotIn('"rows"',encoded)
        self.assertNotIn('"response"',encoded)
        self.assertTrue(result.membership_sources)

    def bundle(self,n=85,gaps=(),industry=True):
        mod=owner(self,'analytics_input');refs=owner(self,'provider_references')
        from data.byod.provider_store import EntitySnapshot
        series=[]
        for code in ('000001','000002'):
            ds=converted(forward_rows(code,n,gaps=gaps))
            series.append(EntitySnapshot('sz.'+code,1,'', (ds,)))
        end=(date(2026,1,1)+timedelta(days=n-1)).isoformat()
        cal=refs.normalize_reference(reference(end=end),source_id='calendar',policy=POLICY)
        classes=tuple(refs.normalize_reference(reference('INDUSTRY',end=end,symbol='sz.'+c,
            name='Invented '+c,requested_date=end),source_id='industry',policy=POLICY) for c in ('000001','000002')) if industry else ()
        return mod.compose_analytics(tuple(series),calendar=cal,classifications=classes)

    def test_composition_preserves_series_and_rejects_forged_adjusted_fragments(self):
        mod=owner(self,'analytics_input')
        bundle=self.bundle()
        self.assertFalse(hasattr(bundle,'manifest'))
        self.assertEqual(len(bundle.provenance),2)
        from data.byod.provider_store import EntitySnapshot
        ds=converted(forward_rows(n=3));new=converted(dict(forward_rows(n=3),fetched_at='2026-07-02T00:00:00+00:00'))
        with self.assertRaises(ByodError):mod.compose_analytics((EntitySnapshot('sz.000001',1,'',(ds,new)),))

    def test_calendar_exact_endpoints_and_suspended_correlation(self):
        from data.byod.stock_metrics import stock_metrics
        from data.byod.relationship_factors import relationship_factors
        bundle=self.bundle(gaps=(79,))
        selected='2026-03-26'
        facts=stock_metrics(bundle,'000001',selected)
        self.assertIsNone(facts.return_for(5).value)  # actual endpoint day79 is suspended
        self.assertEqual(facts.return_for(5).start_date,'2026-03-21')
        self.assertEqual(facts.return_for(1).interval_basis,'EXCHANGE_SESSIONS')
        result=relationship_factors(bundle,'000001','000002',selected)
        self.assertTrue(result.calendar_verified)
        self.assertNotIn(('2026-03-20','2026-03-22'),result.b.pair_identities)
        self.assertFalse(any('2026-03-21' in pair for pair in result.b.pair_identities))
        self.assertEqual(result.coverage_percent,85)
        self.assertIn('COARSE_INDUSTRY_CLASSIFICATION',result.a.reasons)
        self.assertIsNone(relationship_factors(bundle,'000001','000002','2026-03-20').a.value)

    def test_provider_truth_and_policy_with_no_theme(self):
        owner(self,'analytics_input')
        from data.byod.stock_metrics import _status
        from data.byod.analytics_models import SourceLineage
        source=SourceLineage('d','s','Provider','PROVIDER_API','2026-01-03','2026-07-01T00:00:00+00:00',None,'FORWARD','2026-07-01T00:00:00+00:00')
        reasons=_status(1,1,1,source)[2]
        self.assertIn('PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION',reasons)
        self.assertNotIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',reasons)

    def test_real_stock_market_without_theme_rebases_two_actual_series(self):
        mod=owner(self,'analytics_input')
        from data.byod.provider_store import EntitySnapshot
        from data.byod.relative_strength import relative_strength
        a=converted(forward_rows(n=65)); raw=forward_rows('000003',65,mode='RAW')
        raw.update(entity=dict(code='000003',name='Invented market',kind='MARKET_BENCHMARK'),
                   received_kind='MARKET_BENCHMARK',received_name='Invented market',
                   fetched_at='2026-07-02T00:00:00+00:00')
        b=converted(raw)
        bundle=mod.compose_analytics((EntitySnapshot('sz.000001',1,'',(a,)),EntitySnapshot('sz.000003',1,'',(b,))))
        result=relative_strength(bundle,'000001','UNCONNECTED_THEME','2026-03-06',benchmark_id='000003')
        self.assertEqual(result.date_basis_version,'STOCK_MARKET_COMMON_V2')
        self.assertTrue(result.benchmark_status.available)
        self.assertFalse(result.pair_status.available)
        self.assertEqual(result.points[0].stock_rebased,100)
        self.assertEqual(result.points[0].benchmark_rebased,100)
        self.assertIsNone(result.points[0].theme_rebased)
        self.assertEqual(len(result.series_provenance),2)
        self.assertNotEqual(result.series_provenance[0].fetched_at,result.series_provenance[1].fetched_at)


if __name__=='__main__':unittest.main()
