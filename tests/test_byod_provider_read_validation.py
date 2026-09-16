"""Request-local validation reuse over invented durable settled receipts."""
from dataclasses import replace
from pathlib import Path
import hashlib
import tempfile
import unittest
from unittest.mock import patch
from test_byod_provider_view import fixture
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_publication import describe
from data.byod.provider_service import ProviderService
from data.byod.provider_page_contract import encode_response
from data.byod import baostock_adapter


class ReadValidationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,generation=fixture(Path(self.tmp.name),n=25)
        self.cfg=replace(self.cfg,budget=dict(goal_id='invented-read',ledger_path=str(self.cfg.data_root/'calls.db'),cutoff=self.cfg.end_date))
        self.store=PublicationRunStore(self.cfg,clock=lambda:1782864000.0)
        self.store.initialize();self.store.begin_new(1,describe(self.cfg).digest)
        token=self.store.open_session(1)
        receipts={**{'price:'+e.symbol:e.segments[0] for e in generation.entities},
                  **{'reference:'+r.source_id:r for r in generation.references}}
        for _ in range(len(receipts)):
            reserved=self.store.reserve(1,token)
            self.store.complete(1,reserved.token,receipts[reserved.job_id])
        self.store.publish(1)
        self.entities=len(generation.entities)
        self.dataset=generation.entities[0].segments[0]
        self.service=ProviderService(lambda:self.cfg,store='publication',publication_reader=lambda _:self.store.read())
        for target in ('data.byod.provider_worker.acquire','socket.create_connection'):
            guard=patch(target,side_effect=AssertionError('Synthetic read must never acquire'))
            guard.start();self.addCleanup(guard.stop)

    def test_cold_and_warm_replay_each_distinct_receipt_at_most_twice(self):
        before=self.store.path.read_bytes();pages=[];counts=[]
        # Spy wraps the actual validation: no correctness work is mocked away.
        for _ in range(2):
            with patch.object(baostock_adapter,'check_provider_dataset',wraps=baostock_adapter.check_provider_dataset) as checked:
                status,page=self.service.request('GET','/api/provider/stocks/000001')
            self.assertEqual(status,200);pages.append(encode_response(page));counts.append(checked.call_count)
        self.assertEqual(pages[0],pages[1]);self.assertEqual(before,self.store.path.read_bytes())
        self.assertEqual(hashlib.sha256(pages[0]).hexdigest(),'34c16d7eb908bd4a5d8cf1723e263157ebfd8d4f7994d74be90d900964a27a82')
        print('READ_VALIDATION_COUNTS',counts,'ENTITIES',self.entities,'DTO_SHA256',hashlib.sha256(pages[0]).hexdigest())
        self.assertLessEqual(counts[0],2*self.entities,'Same receipt repeatedly deep-validated on cold read')
        self.assertLessEqual(counts[1],2*self.entities,'Warm read still repeats full receipt replay')

    def test_changed_container_type_cannot_reuse_validated_dataset(self):
        from data.byod._read_validation import scope,config_key
        from data.byod.store import check_dataset
        from data.byod import ByodError
        with scope():
            config_key(self.cfg);check_dataset(self.dataset)
            with self.assertRaises(ByodError):
                check_dataset(replace(self.dataset,points=list(self.dataset.points)))

    def test_changed_value_cannot_reuse_validated_dataset(self):
        from data.byod._read_validation import scope,config_key
        from data.byod.store import check_dataset
        from data.byod import ByodError
        with scope():
            config_key(self.cfg);check_dataset(self.dataset)
            changed=replace(self.dataset.points[0],close=self.dataset.points[0].close+1)
            with self.assertRaises(ByodError):check_dataset(replace(self.dataset,points=(changed,*self.dataset.points[1:])))

    def test_config_key_cannot_be_forged_by_dataclass_repr(self):
        from dataclasses import fields
        from data.byod._read_validation import config_key
        original=self.cfg
        class ReprAlias(type(original)):
            def __repr__(self):return repr(original)
        values={field.name:getattr(original,field.name) for field in fields(original)}
        values['max_rows']=1
        self.assertNotEqual(config_key(original),config_key(ReprAlias(**values)))

    def test_next_request_corruption_of_publication_or_retained_plan_fails_closed(self):
        import json,sqlite3
        from contextlib import closing
        original=self.store.path.read_bytes()
        for location in ('publication','plan'):
            self.store.path.write_bytes(original)
            self.assertEqual(self.service.request('GET','/api/provider/stocks/000001')[0],200)
            with closing(sqlite3.connect(self.store.path)) as con:
                state=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
                if location=='publication':state['publication']['generation']['entities'][0]['segments'][0]['points'][0]['close']+=1
                else:state['bounded']['plans'][0]['outcomes']['planned']-=1
                con.execute('UPDATE provider_state SET payload=?',(json.dumps(state),))
                con.commit()
            self.assertEqual(self.service.request('GET','/api/provider/stocks/000001')[0],503)
            self.assertEqual(self.service._cache.byte_count,0)

    def test_rights_limits_and_scope_change_after_warm_read(self):
        original=self.cfg
        variants=[(replace(original,policy=replace(original.policy,display_enabled=False)),403),
                  (replace(original,max_generation_bytes=1024),503),
                  (replace(original,symbols=original.symbols[1:]),503)]
        for changed,expected in variants:
            self.cfg=original
            self.assertEqual(self.service.request('GET','/api/provider/homepage')[0],200)
            self.cfg=changed
            self.assertEqual(self.service.request('GET','/api/provider/homepage')[0],expected)

    def test_custom_reader_altered_payload_and_mid_request_policy_drift(self):
        import json
        def corrupt(_):
            snapshot=self.store.read();raw=snapshot.publication.to_dict();raw['digest']='0'*64
            return replace(snapshot,publication=replace(snapshot.publication,encoded=json.dumps(raw)))
        self.service._publication_reader=corrupt
        self.assertEqual(self.service.request('GET','/api/provider/homepage')[0],503)
        def revoke(_):
            snapshot=self.store.read();self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
            return snapshot
        self.service._publication_reader=revoke
        self.assertEqual(self.service.request('GET','/api/provider/homepage')[0],403)

    def test_context_exception_cleanup_and_concurrent_requests(self):
        from concurrent.futures import ThreadPoolExecutor
        from data.byod._read_validation import scope,_current
        with self.assertRaises(RuntimeError):
            with scope():raise RuntimeError('invented')
        self.assertIsNone(_current.get())
        seen=[]
        def invoke(_):
            def read(cfg):
                seen.append(_current.get())
                return self.store.read()
            return ProviderService(lambda:self.cfg,store='publication',publication_reader=read).request('GET','/api/provider/stocks/000001')
        with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(invoke,range(2)))
        self.assertTrue(all(code==200 for code,_ in results));self.assertEqual(results[0],results[1])
        self.assertIsNot(seen[0],seen[1]);self.assertIsNone(_current.get())

    def test_bounded_context_and_mutable_job_map_copy(self):
        from data.byod._read_validation import scope,config_key,_current
        from data.byod.provider_publication import required_jobs
        from data.byod.store import check_dataset
        with scope():
            config_key(self.cfg);desc=describe(self.cfg)
            jobs=required_jobs(desc,self.cfg);jobs[0][1]['name']='tampered'
            self.assertNotEqual(required_jobs(desc,self.cfg)[0][1]['name'],'tampered')
            self.store.read()
            context=_current.get();config_key(replace(self.cfg,max_generation_bytes=1))
            check_dataset(self.dataset)
            self.assertLessEqual(len(context['entries']),context['count_limit'])
            self.assertLessEqual(context['bytes'],context['byte_limit'])
        self.assertIsNone(_current.get())


if __name__=='__main__':unittest.main()
