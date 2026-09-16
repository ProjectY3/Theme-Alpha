"""B2 synthetic management -> durable publication -> production read service."""
from dataclasses import replace
from pathlib import Path
import tempfile
import inspect
import unittest
from unittest.mock import patch
from test_byod_provider_update import updater, synthetic
from test_byod_provider_view import fixture
from data.byod.provider_service import ProviderService
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_publication import describe


class PublishedServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,_=fixture(Path(self.tmp.name),n=25);self.now=1782864000.0
        for target in ('data.byod.provider_worker.acquire','socket.create_connection'):
            p=patch(target,side_effect=AssertionError('B2 synthetic only'));p.start();self.addCleanup(p.stop)

    def setup_service(self):
        self.assertIn('store',inspect.signature(ProviderService).parameters,'Missing explicit publication read mode')
        updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=synthetic,sleep=lambda _:None,clock=lambda:self.now)
        self.reads=0
        def read(cfg):
            self.reads+=1;return PublicationRunStore(cfg,clock=lambda:self.now).read()
        return ProviderService(lambda:self.cfg,store='publication',publication_reader=read)

    def test_actual_published_cache_and_future_stale_not_overwritten(self):
        service=self.setup_service()
        status,first=service.request('GET','/api/provider/stocks/000001');self.assertEqual(status,200)
        first['subject']['name']='mutated'
        status,second=service.request('GET','/api/provider/stocks/000001');self.assertEqual(status,200)
        self.assertNotEqual(second['subject']['name'],'mutated');self.assertEqual(self.reads,2)
        status,future=service.request('GET','/api/provider/stocks/000001?as_of=2026-08-01')
        self.assertEqual(status,200);self.assertTrue(future['freshness']['stale']);self.assertFalse(future['freshness']['update_failed'])

    def test_pending_expiry_without_health_write_and_new_publication(self):
        service=self.setup_service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        self.cfg,_=fixture(Path(self.tmp.name),n=26)
        store=PublicationRunStore(self.cfg,clock=lambda:self.now);store.begin_new(2,describe(self.cfg).digest,deadline_seconds=5)
        status,pending=service.request('GET','/api/provider/homepage');self.assertEqual(status,200)
        self.assertTrue(pending['freshness']['stale']);self.assertFalse(pending['freshness']['update_failed'])
        revision=store.read().health_revision;self.now+=6
        status,expired=service.request('GET','/api/provider/homepage');self.assertEqual(status,200)
        self.assertTrue(expired['freshness']['update_failed']);self.assertEqual(store.read().health_revision,revision)

    def test_conflicting_reader_and_no_new_store_fallback(self):
        updater(self)
        self.assertIn('store',inspect.signature(ProviderService).parameters,'Missing explicit publication read mode')
        with self.assertRaises(Exception):ProviderService(lambda:self.cfg,store='publication',reader=lambda _:None)
        service=ProviderService(lambda:self.cfg,store='publication')
        self.assertEqual(service.request('GET','/api/provider/health')[0],200)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.assertFalse((self.cfg.data_root/'provider-state.db').exists())

    def test_update_changes_generation_dates_cache_and_preserves_history(self):
        service=self.setup_service()
        prior_snapshot=PublicationRunStore(self.cfg,clock=lambda:self.now).read()
        _,old=service.request('GET','/api/provider/stocks/000001')
        self.cfg,_=fixture(Path(self.tmp.name),n=26)
        updater(self).execute(lambda:self.cfg,'update',sequence=2,transport=synthetic,sleep=lambda _:None,clock=lambda:self.now)
        code,new=service.request('GET','/api/provider/stocks/000001');self.assertEqual(code,200)
        self.assertEqual(len(service._cache.entries),1,'New publication must invalidate prior computed pages')
        self.assertGreater(new['generation_id'],old['generation_id']);self.assertEqual(new['as_of'],'2026-01-26')
        self.assertFalse(new['freshness']['stale']);self.assertFalse(new['freshness']['update_failed'])
        code,history=service.request('GET','/api/provider/stocks/000001?as_of=2026-01-20');self.assertEqual(code,200)
        self.assertTrue(all(row['date']<='2026-01-20' for row in history['history']))
        self.assertFalse(any(e['type']=='INDUSTRY_MEMBERSHIP' for e in history['graph']['edges']))
        held=[PublicationRunStore(self.cfg,clock=lambda:self.now).read()]
        rollback=ProviderService(lambda:self.cfg,store='publication',publication_reader=lambda _:held[0])
        self.assertEqual(rollback.request('GET','/api/provider/homepage')[0],200)
        held[0]=prior_snapshot
        self.assertEqual(rollback.request('GET','/api/provider/homepage')[0],503)

    def test_scope_removal_additions_policy_and_corruption_no_fallback(self):
        from data.byod.provider_config import Symbol
        service=self.setup_service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        original=self.cfg
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols+(Symbol('sz.000004','Invented 000004','STOCK'),))
        code,home=service.request('GET','/api/provider/homepage');self.assertEqual(code,200)
        self.assertNotIn('000004',{s['code'] for s in home['sources']})
        self.assertEqual(service.request('GET','/api/provider/stocks/000004')[0],503)
        self.cfg=replace(original,symbols=original.symbols[1:],references=tuple(r for r in original.references if r.symbol!='sz.000001'))
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.cfg=replace(original,policy=replace(original.policy,display_enabled=False))
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],403)
        self.cfg=original
        (self.cfg.data_root/'provider-state.db').write_bytes(b'not sqlite SYNTHETIC')
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.assertEqual(service._cache.byte_count,0)

    def test_same_revision_digest_conflict_and_health_rollback_fail_closed(self):
        from data.byod.provider_publication import make_publication
        self.setup_service()
        current=PublicationRunStore(self.cfg,clock=lambda:self.now).read();held=[current]
        service=ProviderService(lambda:self.cfg,store='publication',publication_reader=lambda _:held[0])
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        other_cfg,other_generation=fixture(Path(self.tmp.name),n=26)
        other=make_publication(describe(other_cfg),other_generation,1,self.cfg)
        held[0]=replace(current,publication=other)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        held[0]=replace(current,health_revision=current.health_revision-1)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        held[0]=current
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)

    def test_policy_rechecked_after_projection_even_on_cache_hit(self):
        self.setup_service();calls=[]
        original=self.cfg
        def supply():
            calls.append(1)
            return original if len(calls)%2 else replace(original,policy=replace(original.policy,display_enabled=False))
        service=ProviderService(supply,store='publication')
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],403)
        self.assertEqual(len(calls),2);self.assertEqual(service._cache.byte_count,0)
        calls.clear()
        def warm_supply():
            calls.append(1)
            return original if len(calls)<4 else replace(original,policy=replace(original.policy,display_enabled=False))
        service=ProviderService(warm_supply,store='publication')
        from data.byod import provider_service
        with patch.object(provider_service,'project_homepage',wraps=provider_service.project_homepage) as project:
            self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
            self.assertGreater(service._cache.byte_count,0)
            self.assertEqual(service.request('GET','/api/provider/homepage')[0],403)
            self.assertEqual(project.call_count,1)
        self.assertEqual(len(calls),4);self.assertEqual(service._cache.byte_count,0)

    def test_same_publication_current_config_change_evicts_old_pages(self):
        service=self.setup_service()
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],200)
        self.assertEqual(len(service._cache.entries),2)
        self.cfg=replace(self.cfg,min_interval_seconds=self.cfg.min_interval_seconds+1)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        self.assertEqual(len(service._cache.entries),1)
