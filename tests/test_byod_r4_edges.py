"""Independent invented-series oracles for R4 boundary and arithmetic review."""
from copy import deepcopy
from dataclasses import replace
from datetime import date
import math
import statistics
import unittest

from data.byod import ByodError
from data.byod.analytics_input import compose_analytics
from data.byod.provider_references import normalize_reference
from data.byod.provider_store import EntitySnapshot
from data.byod.stock_metrics import stock_metrics
from data.byod.relative_strength import relative_strength
from data.byod.relationship_factors import relationship_factors
from test_byod_r4_analytics import forward_rows, converted, reference, POLICY


def entry(raw):
    return EntitySnapshot(raw['requested_symbol'],1,'',(converted(raw),))


def calendar(raw):
    return normalize_reference(raw,source_id='calendar',policy=POLICY)


class R4Edges(unittest.TestCase):
    def test_cannot_mix_synthetic_calendar_with_actual_provider_truth(self):
        raw=forward_rows(n=3);raw['origin']='OFFICIAL_SDK_REPLAY'
        with self.assertRaises(ByodError):compose_analytics((entry(raw),),calendar=calendar(reference()))

    def test_industry_result_has_industry_type_not_research_theme_annotation(self):
        from typing import get_type_hints
        from data.byod.provider_references import IndustryMembership, ReferenceLineage
        from test_byod_r4_analytics import R4CompositionTests
        result=relationship_factors(R4CompositionTests().bundle(),'000001','000002','2026-03-26')
        hints=get_type_hints(type(result))
        self.assertEqual(hints['memberships_a'],tuple[IndustryMembership,...])
        self.assertEqual(hints['membership_sources'],tuple[ReferenceLineage,...])

    def test_calendar_weekends_closure_and_each_required_endpoint(self):
        original=forward_rows(n=150)
        cal=reference(end=original['requested_end'])
        for row in cal['rows']:
            row[1]='1' if date.fromisoformat(row[0]).weekday()<5 and row[0]!='2026-02-10' else '0'
        days=calendar(cal).trading_dates
        original['rows']=[r for r in original['rows'] if r[0] in days]
        selected=days[-1]
        for n in (1,5,20,60):
            with self.subTest(n=n):
                raw=deepcopy(original)
                result=stock_metrics(compose_analytics((entry(raw),),calendar=calendar(cal)),'000001',selected).return_for(n)
                prices={r[0]:float(r[5]) for r in raw['rows']}
                self.assertAlmostEqual(result.value,prices[selected]/prices[days[-n-1]]-1)
                self.assertEqual(result.start_date,days[-n-1])
                for target in (selected,days[-n-1]):
                    altered=deepcopy(raw)
                    for row in altered['rows']:
                        if row[0]==target:row[11]='0'
                    got=stock_metrics(compose_analytics((entry(altered),),calendar=calendar(cal)),'000001',selected).return_for(n)
                    self.assertIsNone(got.value)
                if n>1:
                    altered=deepcopy(raw)
                    for row in altered['rows']:
                        if row[0]==days[-2]:row[11]='0'
                    got=stock_metrics(compose_analytics((entry(altered),),calendar=calendar(cal)),'000001',selected).return_for(n)
                    self.assertAlmostEqual(got.value,result.value)
                    self.assertIn('INTERVENING_SESSION_GAPS',got.reasons)

    def test_different_scale_activity_independent_pearson_and_contributions(self):
        left=forward_rows(n=100);right=forward_rows('000002',n=100)
        for i,(a,b) in enumerate(zip(left['rows'],right['rows'])):
            a[8]=str(100+i*i%37)
            b[8]=str(1000000*(170-i*i%37))
            close=300-i*.5+math.sin(i)*2
            b[2]=b[5]=str(close);b[3]=str(close+2);b[4]=str(close-2)
        selected=left['rows'][-1][0]
        classes=[]
        for raw in (left,right):
            ref=reference('INDUSTRY',end=selected,symbol=raw['requested_symbol'],name=raw['entity']['name'],requested_date=selected)
            ref['rows'][0][0]=left['rows'][-2][0]  # earlier update is not a validity interval
            classes.append(normalize_reference(ref,source_id=raw['entity']['code'],policy=POLICY))
        bundle=compose_analytics((entry(left),entry(right)),calendar=calendar(reference(end=selected)),classifications=tuple(classes))
        got=relationship_factors(bundle,'000001','000002',selected)
        amounts=[[float(r[8]) for r in raw['rows']] for raw in (left,right)]
        ratios=[[a[i]/statistics.median(a[i-20:i]) for i in range(40,100)] for a in amounts]
        expected_c=statistics.correlation(*ratios)
        prices=[[float(r[5]) for r in raw['rows']] for raw in (left,right)]
        returns=[[p[i]/p[i-1]-1 for i in range(40,100)] for p in prices]
        self.assertAlmostEqual(got.c.correlation,expected_c)
        self.assertLess(got.c.correlation,0)
        self.assertEqual(got.c.value,0)
        self.assertAlmostEqual(got.b.correlation,statistics.correlation(*returns))
        expected=(35+30*max(0,statistics.correlation(*returns))+20*max(0,expected_c))/85
        self.assertAlmostEqual(got.normalized_score,expected)
        self.assertAlmostEqual(sum(c.normalized for c in got.contributions if c.normalized is not None),expected)
        self.assertEqual(got.coverage_percent,85)
        historical=relationship_factors(bundle,'000001','000002',left['rows'][-2][0])
        self.assertIsNone(historical.a.value);self.assertEqual(historical.coverage_percent,50)
        self.assertIsNone(historical.normalized_score)
        for n,count in ((59,39),(60,40)):
            partial=relationship_factors(bundle,'000001','000002',left['rows'][n-1][0])
            self.assertEqual(partial.c.sample_count,count)
            self.assertEqual(partial.c.available,n==60)

    def test_raw_segments_and_misaligned_real_base_without_future_borrow(self):
        stock=forward_rows(n=90);market=forward_rows('000003',n=90,mode='RAW')
        market.update(entity=dict(code='000003',name='Invented market',kind='MARKET_BENCHMARK'),received_name='Invented market',received_kind='MARKET_BENCHMARK')
        for i,r in enumerate(market['rows']):
            r[5]=str(1000+i*i);r[2]=r[5];r[3]=str(float(r[5])+2);r[4]=str(float(r[5])-2)
        market['rows']=market['rows'][15:]
        first=deepcopy(market);first['rows']=first['rows'][:55];first['requested_end']=first['rows'][-1][0]
        second=deepcopy(market);second['rows']=second['rows'][50:];second['requested_start']=second['rows'][0][0]
        second['fetched_at']='2026-07-02T00:00:00+00:00'
        market_entry=EntitySnapshot(second['requested_symbol'],1,'',(converted(first),converted(second)))
        bundle=compose_analytics((entry(stock),market_entry))
        selected=stock['rows'][65][0]
        got=relative_strength(bundle,'000001',None,selected,benchmark_id='000003')
        self.assertEqual(got.base_date,market['rows'][0][0])
        self.assertEqual(got.points[0].stock_rebased,100)
        self.assertEqual(got.points[0].benchmark_rebased,100)
        self.assertEqual(got.points[-1].date,selected)
        self.assertAlmostEqual(got.points[-1].benchmark_rebased,(1000+65**2)/(1000+15**2)*100)
        self.assertNotEqual(got.points[-1].stock_rebased,got.points[-1].benchmark_rebased)
        self.assertEqual(len(got.series_provenance[1].receipt_hashes),2)
        changed=deepcopy(second);changed['adjustment_vintage']='2026-07-03T00:00:00+00:00'
        with self.assertRaises(ByodError):compose_analytics((EntitySnapshot(second['requested_symbol'],1,'',(converted(first),converted(changed))),))


if __name__=='__main__':unittest.main()
