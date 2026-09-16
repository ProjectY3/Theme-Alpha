"""B1 synthetic projection fixture. No database, network or real market records."""
import copy
import hashlib
import importlib
import importlib.util
import unittest
from contextlib import contextmanager
from types import SimpleNamespace as NS
from unittest.mock import patch

from data.theme_context.models import canonical
from data.theme_context.membership import load_membership
from data.theme_context.price import calculate
from data.theme_context.snapshot import build_snapshot
from test_theme_context_price import membership_bytes
from test_theme_context_time_contract import inputs
from test_theme_context_events import REGISTRY


class BenchmarkCompanionTests(unittest.TestCase):
    def test_generator_binds_real_projection_identity_and_rejects_drift(self):
        self.assertIsNotNone(importlib.util.find_spec('data.theme_context.benchmark'), 'B1 benchmark generator required')
        derive = importlib.import_module('data.theme_context.benchmark').from_publication
        member = load_membership(membership_bytes(), 'AI', '2026-06-08')
        calendar, stocks, benchmark = inputs()
        result = calculate(member, calendar, stocks, benchmark, publication_revision=4,
                           publication_digest='a'*64, research_as_of='2026-09-10', market_data_cutoff='2026-09-09')
        snapshot = build_snapshot(member, result, [], REGISTRY, '2026-09-10', published_at='2026-09-12T00:00:00+08:00')
        raw = canonical(snapshot).encode()
        pub = NS(revision=4, digest='a'*64, descriptor=object(), generation=object())
        series = []
        for item in [*stocks, benchmark]:
            entity = NS(code=item['code'], name='Synthetic market benchmark' if item is benchmark else 'Synthetic member',
                        kind='MARKET_BENCHMARK' if item is benchmark else 'STOCK')
            manifest = NS(entities=[entity], adjustment=item['adjustment'], adjustment_vintage=item['vintage'], source_id='synthetic')
            series.append(NS(segments=[NS(manifest=manifest)], points=[NS(date=p['date'],close=p['close']) for p in item['points']]))
        bundle = NS(series=series, calendar=NS(trading_dates=calendar))
        @contextmanager
        def projected(*args, **kwargs):
            yield bundle
        with patch('data.byod.analytics_input.projection_generation',projected), patch('data.byod.provider_publication.config_for',return_value=NS(policy=object())):
            out = derive(pub, object(), raw, member, REGISTRY)
            self.assertEqual(hashlib.sha256(raw).hexdigest(), out['snapshotDigest'])
            self.assertEqual(member['digest'],out['membershipDigest'])
            self.assertEqual('000300',out['benchmark']['code'])
            self.assertEqual('Synthetic market benchmark',out['benchmark']['name'])
            self.assertAlmostEqual(.1,out['benchmark']['return20'])
            self.assertEqual('RAW',out['benchmark']['adjustment'])
            self.assertEqual('2026-09-10',out['researchAsOf'])
            self.assertEqual('2026-09-09',out['marketDataAsOf'])
            for mutation in ('publication','price','identity'):
                altered=copy.deepcopy(snapshot)
                if mutation=='publication':pub.digest='b'*64
                elif mutation=='price':series[0].points[-2].close=999
                else:series.append(series[-1])
                with self.assertRaises(ValueError):derive(pub,object(),canonical(altered).encode(),member,REGISTRY)
                pub.digest='a'*64
                series[0].points[-2].close=stocks[0]['points'][-2]['close']
                if mutation=='identity':series.pop()
        self.assertEqual(raw,canonical(snapshot).encode())


if __name__=='__main__':unittest.main()
