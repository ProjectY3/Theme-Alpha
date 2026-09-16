"""SYNTHETIC cache behavior only; acquisition and external networking forbidden."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path
import tempfile
import time
import json
import unittest
from unittest.mock import patch
from test_byod_provider_view import fixture
from data.byod import provider_service as mod
from data.byod.provider_references import normalize_reference


class ProviderCacheTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=25)
        self.reads=0;self.policies=0
        def config():self.policies+=1;return self.cfg
        def read(config):self.reads+=1;return self.generation
        self.service=mod.ProviderService(config,reader=read,rate_limit=300)
        for target in ('data.byod.provider_worker.acquire','data.byod.provider_collection.Collector.run','socket.create_connection'):
            p=patch(target,side_effect=AssertionError('SYNTHETIC: acquisition/network forbidden'))
            p.start();self.addCleanup(p.stop)

    def get(self,path='/api/provider/stocks/000001'):
        return self.service.request('GET',path)

    def test_identical_reads_project_once_but_validate_read_policy_and_encode(self):
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as project, \
             patch.object(mod,'encode_generation',wraps=mod.encode_generation) as generation, \
             patch.object(mod,'encode_response',wraps=mod.encode_response) as encode:
            first=self.get();second=self.get()
            self.assertEqual(first,second);self.assertEqual(first[0],200)
            self.assertEqual(project.call_count,1)
            self.assertEqual(generation.call_count,2);self.assertGreaterEqual(encode.call_count,1)
        self.assertEqual(self.reads,2);self.assertEqual(self.policies,4)

    def test_returned_deep_mutation_never_changes_cached_bytes(self):
        _,one=self.get();close=one['history'][0]['close'];one['history'][0]['close']=-999
        one['sources'].clear()
        status,two=self.get();self.assertEqual(status,200)
        self.assertEqual(two['history'][0]['close'],close);self.assertTrue(two['sources'])

    def test_subject_route_and_latest_explicit_dates_are_isolated(self):
        paths=['/api/provider/stocks/000001','/api/provider/stocks/000002',
               '/api/provider/homepage','/api/provider/stocks/000001?as_of=2026-01-25',
               '/api/provider/stocks/000001?as_of=2026-01-24']
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as stock, \
             patch.object(mod,'project_homepage',wraps=mod.project_homepage) as home:
            values=[self.get(p) for p in paths]
            for p,v in zip(paths,values):self.assertEqual(self.get(p),v)
            self.assertTrue(all(v[0]==200 for v in values));self.assertEqual(stock.call_count,4);self.assertEqual(home.call_count,1)

    def test_post_policy_revocation_on_hit_invalidates_everything(self):
        self.assertEqual(self.get()[0],200);original=self.cfg
        def read(config):
            self.cfg=replace(config,policy=replace(config.policy,display_enabled=False))
            return self.generation
        self.service._reader=read
        self.assertEqual(self.get()[0],403)
        self.cfg=original;self.service._reader=lambda c:replace(self.generation,complete=False)
        self.assertEqual(self.get()[0],503)

    def test_new_health_generation_and_partial_freshness_never_reuse_healthy_words(self):
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as project:
            first=self.get();self.generation=replace(self.generation,generation_id=2,complete=False)
            status,stale=self.get();self.assertEqual(status,200);self.assertTrue(stale['freshness']['update_failed'])
            self.assertEqual(self.get(),(status,stale));self.assertEqual(project.call_count,2)
            self.generation=replace(self.generation,generation_id=3,complete=True,
                health=(replace(self.generation.health[0],last_attempt='2026-07-03T00:00:00+00:00'),)+self.generation.health[1:])
            status,fresh=self.get();self.assertEqual(status,200);self.assertFalse(fresh['freshness']['update_failed'])
            self.assertEqual(project.call_count,3);self.assertNotEqual(first[1]['generation_id'],fresh['generation_id'])

    def test_rollback_conflicting_health_corruption_and_root_change_fail_closed(self):
        original=self.generation
        for bad in (replace(original,generation_id=0),
                    replace(original,health=(replace(original.health[0],last_attempt='2026-07-03T00:00:00+00:00'),)+original.health[1:]),
                    replace(original,entities=())):
            self.generation=original;self.assertEqual(self.get()[0],200)
            self.generation=bad;self.assertEqual(self.get()[0],503)
            self.generation=replace(original,complete=False);self.assertEqual(self.get()[0],503)
        self.generation=original;self.assertEqual(self.get()[0],200)
        self.cfg=replace(self.cfg,data_root=self.cfg.data_root.parent/'other')
        self.generation=replace(original,complete=False);self.assertEqual(self.get()[0],503)

    def test_failed_projection_not_cached_and_concurrent_hits_serialized(self):
        with patch.object(mod,'project_stock',side_effect=ValueError('SYNTHETIC')):
            self.assertEqual(self.get()[0],503)
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as project:
            with ThreadPoolExecutor(max_workers=4) as pool:values=list(pool.map(lambda _:self.get(),range(4)))
            self.assertTrue(all(v==values[0] and v[0]==200 for v in values))
            self.assertEqual(project.call_count,1)

    def test_lru_count_limit_evicts_oldest_real_encoded_page(self):
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as project:
            for i in range(1,18):self.assertEqual(self.get(f'/api/provider/stocks/000001?as_of=2026-01-{i:02d}')[0],200)
            self.get('/api/provider/stocks/000001?as_of=2026-01-17');self.assertEqual(project.call_count,17)
            self.get('/api/provider/stocks/000001?as_of=2026-01-01');self.assertEqual(project.call_count,18)

    def test_immutable_byte_budget_and_access_order(self):
        self.assertTrue(hasattr(mod,'_ResponseCache'),'Missing bounded encoded cache owner')
        cache=mod._ResponseCache();blob=b'x'*(2*1024*1024)
        for i in range(8):cache.put(i,blob)
        self.assertEqual(cache.get(0),blob)
        cache.put(8,blob);self.assertIsNone(cache.get(1));self.assertEqual(cache.get(0),blob)
        self.assertLessEqual(cache.byte_count,16*1024*1024)
        with self.assertRaises(ValueError):cache.put(9,blob+b'x')
        with self.assertRaises(ValueError):cache.put(9,bytearray(b'x'))
        cache.clear();self.assertEqual(cache.byte_count,0);self.assertIsNone(cache.get(0))

    def test_reference_only_new_generation_invalidates_and_same_revision_conflicts(self):
        from dataclasses import asdict
        original=self.generation
        with patch.object(mod,'project_stock',wraps=mod.project_stock) as project:
            self.assertEqual(self.get()[0],200)
            reference=original.references[1];raw=asdict(reference.response)
            raw['fetched_at']='2026-07-03T00:00:00+00:00'
            updated=normalize_reference(raw,source_id=reference.source_id,policy=self.cfg.policy)
            refs=(original.references[0],updated,*original.references[2:])
            self.generation=replace(original,references=refs)
            self.assertEqual(self.get()[0],503)
            self.generation=original;self.assertEqual(self.get()[0],200)
            self.generation=replace(original,generation_id=2,references=refs)
            self.assertEqual(self.get()[0],200);self.assertEqual(self.get()[0],200)
            self.assertEqual(project.call_count,3)

    def test_config_change_during_cache_hit_clears_results(self):
        self.assertEqual(self.get()[0],200)
        old=self.cfg
        def read(config):
            self.cfg=replace(config,max_rows=config.max_rows-1)
            return self.generation
        self.service._reader=read
        self.assertEqual(self.get()[0],503)
        self.assertIsNone(self.service._last_good)
        self.assertEqual(self.service._cache.byte_count,0)
        self.cfg=old

    def test_cache_hit_keeps_rate_limit_and_no_error_or_health_entries(self):
        self.service._rate_limit=2
        self.assertEqual(self.get()[0],200);self.assertEqual(self.get()[0],200)
        self.assertEqual(self.get()[0],429);self.assertEqual(self.reads,2)
        size=len(self.service._cache.entries)
        self.service._rate_limit=300
        self.assertEqual(self.get('/api/provider/health')[0],200)
        self.assertEqual(self.get('/unknown')[0],404)
        self.assertEqual(len(self.service._cache.entries),size)

    def test_synthetic_cold_warm_parity_and_timing_without_throughput_claim(self):
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=150)
        start=time.perf_counter();cold=self.get();middle=time.perf_counter();warm=self.get();end=time.perf_counter()
        self.assertEqual(cold,warm);self.assertEqual(cold[0],200)
        print(json.dumps(dict(sample='SYNTHETIC 2 stocks + 1 market,150 dates,3 references',
            cold_seconds=middle-start,warm_seconds=end-middle,bytes=len(mod.encode_response(cold[1])),
            parity=True,atomic_reads=self.reads,policy_checks=self.policies)))
