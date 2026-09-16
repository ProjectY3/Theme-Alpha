"""SYNTHETIC read boundary tests, no live server or provider."""
from dataclasses import replace
from pathlib import Path
import json
import tempfile
import unittest
from test_byod_provider_view import api, fixture


class ProviderServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name));self.reads=0

    def service(self, **kw):
        def read(config):
            self.reads+=1
            return self.generation
        return api(self,'provider_service').ProviderService(lambda:self.cfg,reader=read,**kw)

    def test_good_partial_retains_only_verified_inprocess_and_cold_unavailable(self):
        service=self.service();status,value=service.request('GET','/api/provider/stocks/000001')
        self.assertEqual(status,200);self.assertEqual(self.reads,1)
        self.generation=replace(self.generation,generation_id=2,complete=False)
        status,stale=service.request('GET','/api/provider/stocks/000001')
        self.assertEqual(status,200);self.assertTrue(stale['freshness']['stale'])
        self.assertEqual(stale['generation_id'],value['generation_id'])
        status,cold=self.service().request('GET','/api/provider/stocks/000001')
        self.assertEqual(status,503);self.assertNotIn('history',cold)

    def test_policy_revocation_and_identity_change_clear_retained(self):
        service=self.service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        original=self.cfg
        self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],403)
        self.cfg=original;self.generation=replace(self.generation,complete=False)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)

    def test_closed_routes_queries_methods_bodies_and_rate_limit(self):
        service=self.service(rate_limit=100)
        for method,path,body in [('POST','/api/provider/homepage',b''),('GET','/private',b''),
            ('GET','/api/provider/homepage?as_of=2026-01-01&as_of=2026-01-02',b''),
            ('GET','/api/provider/homepage?unknown=x',b''),('GET','/api/provider/homepage',b'x'),
            ('GET','/api/provider/stocks/999999',b'')]:
            self.assertGreaterEqual(service.request(method,path,body=body)[0],400)
        service=self.service(rate_limit=1)
        self.assertEqual(service.request('GET','/api/provider/health')[0],200)
        self.assertEqual(service.request('GET','/api/provider/health')[0],429)

    def test_requests_do_not_mutate_prior_dtos(self):
        service=self.service();_,old=service.request('GET','/api/provider/stocks/000001?as_of=2026-03-01')
        before=json.dumps(old,sort_keys=True)
        _,new=service.request('GET','/api/provider/stocks/000002')
        self.assertEqual(json.dumps(old,sort_keys=True),before)
        self.assertEqual(new['subject']['code'],'000002')

    def test_policy_change_during_read_revokes_and_clears_cache(self):
        service=self.service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        original=self.cfg
        def read(config):
            self.cfg=replace(config,policy=replace(config.policy,display_enabled=False))
            return self.generation
        service._reader=read
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],403)
        self.assertIsNone(service._last_good)
        self.cfg=original

    def test_corruption_does_not_fallback_and_generation_coherent(self):
        service=self.service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        old=self.generation
        entry=old.entities[0];ds=entry.segments[0]
        bad=replace(ds,points=(replace(ds.points[0],close=float('nan')),)+ds.points[1:])
        self.generation=replace(old,generation_id=2,entities=(replace(entry,segments=(bad,)),)+old.entities[1:])
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.generation=replace(old,generation_id=3)
        code,value=service.request('GET','/api/provider/homepage')
        self.assertEqual(code,200);self.assertEqual(value['generation_id'],3)

    def test_corrupt_refresh_invalidates_retained_snapshot(self):
        service=self.service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        old=self.generation;self.generation=replace(old,entities=())
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.generation=replace(old,complete=False)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)

    def test_http_host_origin_body_and_default_unbound_loopback(self):
        import io
        mod=api(self,'provider_service');service=self.service()
        server=mod.create_server(service)
        self.addCleanup(server.server_close)
        self.assertEqual(server.server_address,('127.0.0.1',0))
        class Socket:
            def __init__(self,data):self.data=io.BytesIO(data);self.sent=b''
            def makefile(self,*args):return self.data
            def sendall(self,data):self.sent+=data
            def settimeout(self,value):self.timeout=value
        for header,expected in [('Host: evil.invalid\r\n',400),('Host: 127.0.0.1:0\r\nOrigin: https://evil.invalid\r\n',400),
                                ('Host: 127.0.0.1:0\r\nContent-Length: 3\r\n',400),('Host: 127.0.0.1:0\r\n',200)]:
            sock=Socket(('GET /api/provider/health HTTP/1.1\r\n'+header+'\r\n').encode())
            server.RequestHandlerClass(sock,('127.0.0.1',1234),server)
            self.assertIn((' '+str(expected)+' ').encode(),sock.sent.split(b'\r\n')[0])
        from data.byod import ByodError
        with self.assertRaises(ByodError):mod.create_server(service,host='0.0.0.0')

    def test_default_store_reader_never_initializes_or_acquires(self):
        from unittest.mock import patch
        from data.byod.provider_store import ProviderGenerationStore
        mod=api(self,'provider_service');store=ProviderGenerationStore(self.cfg)
        service=mod.ProviderService(lambda:self.cfg)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
        self.assertFalse(store.path.exists())
        with store.writer() as connection:
            store.publish(connection,self.generation)
        with patch('data.byod.provider_worker.acquire',side_effect=AssertionError('No page acquisition')), \
             patch('data.byod.provider_collection.Collector.run',side_effect=AssertionError('No page collection')), \
             patch.object(ProviderGenerationStore,'ensure_owned',side_effect=AssertionError('No page initialization')):
            self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
            # R6A computed-cache hit still cannot acquire or initialize.
            self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)

    def test_source_identity_change_cannot_reuse_last_good(self):
        service=self.service();self.assertEqual(service.request('GET','/api/provider/homepage')[0],200)
        self.cfg=replace(self.cfg,data_root=self.cfg.data_root.parent/'different-synthetic-source')
        self.generation=replace(self.generation,complete=False)
        self.assertEqual(service.request('GET','/api/provider/homepage')[0],503)
