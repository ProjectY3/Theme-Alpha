"""B1 real SQLite with explicitly SYNTHETIC normalized fixtures, no transport."""
from dataclasses import replace
from pathlib import Path
import hashlib
import importlib
import tempfile
import unittest
import sqlite3
import json
import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from unittest.mock import patch
from test_byod_provider_view import fixture
from test_byod_provider_publication import owner
from data.byod import ByodError


class RunStoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=25);self.now=1782864000.0
        for target in ('data.byod.provider_worker.acquire','data.byod.provider_collection.Collector.run','socket.create_connection'):
            p=patch(target,side_effect=AssertionError('No B1 transport'));p.start();self.addCleanup(p.stop)

    def store(self):
        owner(self)
        self.assertTrue((Path(__file__).parents[1]/'data/byod/provider_run_store.py').exists(),'Missing durable run owner')
        return importlib.import_module('data.byod.provider_run_store').PublicationRunStore(self.cfg,clock=lambda:self.now)

    def begin(self,store,sequence=1):
        return store.begin_new(sequence,owner(self).describe(self.cfg).digest)

    def receipts(self):
        return {**{'price:'+e.symbol:e.segments[0] for e in self.generation.entities},
                **{'reference:'+r.source_id:r for r in self.generation.references}}

    def fill(self,store,sequence=1):
        token=store.open_session(sequence)
        for _ in range(16):
            reservation=store.reserve(sequence,token)
            if reservation is None:break
            store.complete(sequence,reservation.token,self.receipts()[reservation.job_id])

    def test_explicit_init_read_missing_and_single_atomic_publication(self):
        store=self.store();self.assertIsNone(store.read());self.assertFalse(store.path.exists())
        store.initialize();self.assertIsNone(store.read().publication)
        self.begin(store);self.fill(store)
        old=store.read();self.assertIsNone(old.publication)
        new=store.publish(1);self.assertEqual(new.publication.revision,1)
        self.assertEqual(new.run.state,'PUBLISHED');self.assertEqual(self.store().read(),new)
        self.assertEqual(store.publish(1),new)
        self.assertEqual(self.begin(store).state,'PUBLISHED')

    def test_reservation_expiry_spends_budget_and_rejects_late_result(self):
        store=self.store();store.initialize();self.begin(store)
        session=store.open_session(1);r=store.reserve(1,session)
        self.assertIsNotNone(r)
        with self.assertRaises(ByodError):self.store().open_session(1)
        self.now+=121;store.recover(1)
        with self.assertRaises(ByodError):store.complete(1,r.token,self.receipts()[r.job_id])
        session=store.open_session(1);r2=store.reserve(1,session)
        self.assertEqual(r.job_id,r2.job_id);self.assertNotEqual(r.token,r2.token)
        store.fail(1,r2.token,'CONNECT',retryable=True)
        self.assertEqual(self.store().status(1).state,'FAILED')
        self.assertEqual(self.store().status(1).attempts,2)
        with self.assertRaises(ByodError):store.open_session(1)

    def test_cancel_high_water_reopen_and_explicit_new_run(self):
        store=self.store();store.initialize();self.begin(store);store.cancel(1)
        self.assertEqual(self.begin(self.store()).state,'CANCELLED')
        self.begin(store,2);self.assertEqual(store.status(2).state,'PENDING')
        for seq in range(2,20):
            store.cancel(seq);self.begin(store,seq+1)
        self.assertLessEqual(len(store.read().terminal_runs),16)
        with self.assertRaises(ByodError):self.begin(self.store(),1)
        with self.assertRaises(ByodError):self.begin(self.store(),22)

    def test_explicit_v1_migration_preserves_source_bytes_and_no_auto_read(self):
        from data.byod.provider_store import ProviderGenerationStore
        old=ProviderGenerationStore(self.cfg)
        with old.writer() as con:old.publish(con,self.generation)
        digest=hashlib.sha256(old.path.read_bytes()).hexdigest()
        store=self.store();self.assertIsNone(store.read());store.initialize()
        result=store.migrate(self.cfg)
        self.assertEqual(result.publication.generation,self.generation)
        self.assertEqual(hashlib.sha256(old.path.read_bytes()).hexdigest(),digest)
        with self.assertRaises(ByodError):store.migrate(self.cfg)

    def test_more_than_sixteen_jobs_resume_new_instance_and_keep_old_publication(self):
        from data.byod.provider_config import Symbol
        from data.byod.provider_store import EntitySnapshot,EntityHealth,make_generation,price_digest
        from test_byod_r4_analytics import forward_rows,converted
        from data.byod.provider_store import ProviderGenerationStore
        old_cfg=self.cfg;old_generation=self.generation
        old=ProviderGenerationStore(old_cfg)
        with old.writer() as con:old.publish(con,old_generation)
        store=self.store();store.initialize();store.migrate(old_cfg)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=26)
        added=tuple(Symbol(f'sz.{i:06d}',f'Invented {i:06d}','STOCK') for i in range(4,19))
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols+added)
        entries=list(self.generation.entities);health=list(self.generation.health)
        for symbol in added:
            ds=converted(forward_rows(symbol.symbol[3:],26))
            e=EntitySnapshot(symbol.symbol,1,'',(ds,));entries.append(replace(e,price_digest=price_digest(e,self.cfg)))
            stamp=ds.source_receipt.response.fetched_at
            health.append(EntityHealth(symbol.symbol,stamp,stamp,self.cfg.end_date,stamp,None,False))
        self.generation=make_generation(1,1,entries,health,self.cfg,self.generation.references,self.generation.reference_health)
        store=self.store();self.assertEqual(store.read().publication.descriptor.to_dict()['end_date'],old_cfg.end_date)
        self.begin(store);self.fill(store)
        reopened=self.store();snap=reopened.read()
        self.assertEqual(snap.run.successes,16);self.assertTrue(snap.stale);self.assertFalse(snap.update_failed)
        self.assertEqual(snap.publication.generation,old_generation)
        with self.assertRaises(ByodError):reopened.publish(1)
        self.fill(reopened);result=reopened.publish(1)
        self.assertEqual(result.publication.revision,2);self.assertEqual(result.run.jobs,21)
        self.assertEqual(result.publication.descriptor.to_dict()['end_date'],self.cfg.end_date)
        self.assertEqual(len(result.publication.generation.entities),18)
        self.assertEqual(result.publication.generation.price_version,2)
        self.assertEqual([e.version for e in result.publication.generation.entities[:3]],[2,2,2])
        self.assertTrue(all(e.version==1 for e in result.publication.generation.entities[3:]))

    def test_concurrent_reservation_exactly_one_and_clock_backwards(self):
        store=self.store();store.initialize();self.begin(store);token=store.open_session(1)
        def reserve():
            try:return self.store().reserve(1,token)
            except ByodError:return None
        with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(lambda _:reserve(),range(2)))
        self.assertEqual(sum(r is not None for r in results),1);self.assertEqual(store.status(1).attempts,1)
        self.now-=1
        with self.assertRaises(ByodError):self.store().read()

    def test_validation_failure_persists_old_publication_and_scrubs_payload(self):
        store=self.store();store.initialize();self.begin(store);self.fill(store);store.publish(1)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=26);store=self.store()
        self.begin(store,2);token=store.open_session(2);r=store.reserve(2,token)
        wrong=self.generation.entities[1].segments[0]
        self.assertEqual(store.complete(2,r.token,wrong).state,'FAILED')
        value=self.store().read();self.assertEqual(value.publication.revision,1);self.assertTrue(value.update_failed)
        with closing(sqlite3.connect(store.path)) as con:raw=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
        self.assertIsNone(raw['active']);self.assertEqual(raw['terminal'][-1]['failure'],'VALIDATION')

    def test_deadline_cancelled_health_limits_reopen_and_no_silent_budget(self):
        store=self.store();store.initialize();self.begin(store);token=store.open_session(1);r=store.reserve(1,token)
        self.now+=86401;self.assertEqual(store.recover(1).state,'EXPIRED')
        with self.assertRaises(ByodError):store.complete(1,r.token,self.receipts()[r.job_id])
        self.assertEqual(self.begin(self.store()).state,'EXPIRED')
        self.begin(store,2);token=store.open_session(2);r=store.reserve(2,token)
        store.complete(2,r.token,self.receipts()[r.job_id])
        self.cfg=replace(self.cfg,max_rows=1)
        with self.assertRaises(ByodError):self.store().read()

    def test_owned_schema_sidecar_hardlink_and_lock_guards(self):
        store=self.store();store.path.write_bytes(b'unrelated')
        before=store.path.read_bytes()
        with self.assertRaises(ByodError):store.initialize()
        self.assertEqual(store.path.read_bytes(),before)
        store.path.unlink();store.initialize()
        alias=store.path.with_name(store.path.name+'-journal');target=Path(self.tmp.name)/'synthetic-target'
        target.write_bytes(b'not a journal');os.link(target,alias)
        with self.assertRaises(ByodError):store.read()
        alias.unlink()
        with closing(sqlite3.connect(store.path)) as con:
            con.execute('BEGIN IMMEDIATE')
            with self.assertRaises(ByodError):self.begin(self.store())
            con.rollback()
        self.assertEqual(store.read().high_water,0)

    def test_corrupt_saved_receipt_cannot_be_reused_even_with_recomputed_digest(self):
        store=self.store();store.initialize();self.begin(store);token=store.open_session(1);r=store.reserve(1,token)
        store.complete(1,r.token,self.receipts()[r.job_id])
        with closing(sqlite3.connect(store.path)) as con:
            state=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
            job=state['active']['jobs'][0];job['payload']['points'][0]['close']=-1
            job['digest']=owner(self).digest(job['payload'])
            con.execute('UPDATE provider_state SET payload=?',(json.dumps(state),));con.commit()
        with self.assertRaises(ByodError):self.store().read()

    def test_pending_is_stale_not_failed_and_removed_scope_can_be_replaced(self):
        store=self.store();store.initialize();self.begin(store);self.fill(store);store.publish(1)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=26);store=self.store()
        self.begin(store,2)
        self.assertTrue(store.read().stale);self.assertFalse(store.read().update_failed)
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols[:1]+self.cfg.symbols[2:],
            references=tuple(r for r in self.cfg.references if r.symbol!='sz.000002'))
        store=self.store()
        with self.assertRaises(ByodError):store.read()
        self.assertEqual(store.cancel(2).state,'CANCELLED')
        self.begin(store,3);self.fill(store,3)
        result=store.publish(3)
        self.assertEqual([e.symbol for e in result.publication.generation.entities],['sz.000001','sz.000003'])

    def test_cumulative_payload_overflow_terminal_and_old_publication_preserved(self):
        from data.byod.provider_store import encode_generation
        store=self.store();store.initialize();self.begin(store);self.fill(store);store.publish(1)
        old=self.generation;old_cfg=self.cfg
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=150)
        desc=owner(self).describe(self.cfg)
        sizes=[len(owner(self).canonical(owner(self).receipt_payload(desc,self.cfg,key,value)).encode('utf8')) for key,value in self.receipts().items()]
        limit=max(len(encode_generation(old,old_cfg).encode('utf8'))+4096,max(sizes)+4096)
        self.assertLess(limit,sum(sizes));self.cfg=replace(self.cfg,max_generation_bytes=limit)
        store=self.store();self.begin(store,2);token=store.open_session(2)
        for _ in range(6):
            reservation=store.reserve(2,token)
            result=store.complete(2,reservation.token,self.receipts()[reservation.job_id])
            if result.state=='FAILED':break
        self.assertEqual(result.failure,'PAYLOAD_LIMIT');self.assertGreater(result.attempts,1)
        reopened=self.store().read();self.assertEqual(reopened.publication.generation,old);self.assertTrue(reopened.update_failed)
        with closing(sqlite3.connect(store.path)) as con:
            raw=con.execute('SELECT payload FROM provider_state').fetchone()[0]
        self.assertIsNone(json.loads(raw)['active']);self.assertLessEqual(len(raw.encode('utf8')),store.logical_byte_limit)

    def test_base_cas_conflict_persists_terminal_status_without_old_snapshot_return(self):
        store=self.store();store.initialize();self.begin(store);self.fill(store)
        pub=owner(self).make_publication(owner(self).describe(self.cfg),self.generation,1,self.cfg)
        with closing(sqlite3.connect(store.path)) as con:
            raw=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0]);raw['publication']=pub.to_dict()
            con.execute('UPDATE provider_state SET payload=?',(json.dumps(raw),));con.commit()
        result=store.publish(1);self.assertEqual(result.failure,'BASE_CONFLICT')
        self.assertFalse(hasattr(result,'publication'));self.assertEqual(self.store().read().publication.digest,pub.digest)

    def test_retention_reuses_pages_and_reopen_rejects_pruned_sequence(self):
        store=self.store();store.initialize();size=None
        for sequence in range(1,41):
            self.begin(store,sequence);store.cancel(sequence)
            if sequence==20:size=store.path.stat().st_size
        self.assertLessEqual(store.path.stat().st_size,size+8192)
        snapshot=self.store().read();self.assertEqual(snapshot.high_water,40);self.assertEqual(len(snapshot.terminal_runs),16)
        with self.assertRaises(ByodError):self.begin(self.store(),1)
        self.assertEqual(self.begin(self.store(),41).state,'PENDING')

    def test_raw_multiple_segment_explicit_migration_keeps_original_receipts(self):
        from data.byod.provider_config import parse_config
        from data.byod.baostock_adapter import BaoStockAdapter
        from data.byod.provider_store import ProviderGenerationStore,EntitySnapshot,EntityHealth,make_generation,price_digest,encode_generation
        from test_byod_provider_collection import config_value,fake_response
        self.cfg=parse_config(config_value(Path(self.tmp.name)))
        entries=[];health=[]
        for symbol in self.cfg.symbols:
            segments=[]
            for start,end,days in [('2026-01-01','2026-01-02',('2026-01-01','2026-01-02')),('2026-01-03','2026-01-03',('2026-01-03',))]:
                job=dict(symbol=symbol.symbol,name=symbol.name,kind=symbol.kind,start=start,end=end,adjustment_vintage=self.cfg.adjustment_vintage)
                segments.append(BaoStockAdapter().convert(fake_response(job,days=days),dataset_id=symbol.symbol,source_id='invented',policy=self.cfg.policy))
            entry=EntitySnapshot(symbol.symbol,5,'',tuple(segments));entries.append(replace(entry,price_digest=price_digest(entry,self.cfg)))
            health.append(EntityHealth(symbol.symbol,'2026-01-04T00:00:00+00:00','2026-01-04T00:00:00+00:00','2026-01-03','2026-01-04T00:00:00+00:00',None,False))
        generation=make_generation(7,3,entries,health,self.cfg);old=ProviderGenerationStore(self.cfg)
        with old.writer() as con:old.publish(con,generation)
        before=old.path.read_bytes();store=self.store();store.initialize();publication=store.migrate(self.cfg).publication
        self.assertEqual(old.path.read_bytes(),before)
        self.assertEqual(encode_generation(publication.generation,self.cfg),encode_generation(generation,self.cfg))
        self.assertEqual(len(publication.generation.entities[0].segments),2)
        self.cfg=replace(self.cfg,start_date='2025-12-31')
        fresh=[]
        for symbol in self.cfg.symbols:
            job=dict(symbol=symbol.symbol,name=symbol.name,kind=symbol.kind,start=self.cfg.start_date,end=self.cfg.end_date,adjustment_vintage=self.cfg.adjustment_vintage)
            receipt=BaoStockAdapter().convert(fake_response(job,days=('2026-01-01','2026-01-02','2026-01-03')),dataset_id=symbol.symbol,source_id='invented',policy=self.cfg.policy)
            entry=EntitySnapshot(symbol.symbol,1,'',(receipt,));fresh.append(replace(entry,price_digest=price_digest(entry,self.cfg)))
        self.generation=make_generation(1,1,fresh,health,self.cfg)
        store=self.store();self.begin(store);self.fill(store);updated=store.publish(1).publication
        self.assertEqual(updated.revision,2);self.assertEqual(updated.generation.generation_id,8)
        self.assertEqual(updated.generation.price_version,3)
        self.assertEqual([e.version for e in updated.generation.entities],[5,5])
        self.cfg=replace(self.cfg,max_rows=1)
        with self.assertRaises(ByodError):self.store().read()

    def test_nonretryable_codes_cannot_be_promoted_by_caller_flag(self):
        store=self.store();store.initialize()
        for sequence,reason in enumerate(('VALIDATION','PAYLOAD_LIMIT','SDK_ERROR','PAGE_LIMIT'),1):
            self.begin(store,sequence);token=store.open_session(sequence);r=store.reserve(sequence,token)
            self.assertEqual(store.fail(sequence,r.token,reason,retryable=True).state,'FAILED')
            with self.assertRaises(ByodError):store.open_session(sequence)

    def test_saved_session_allowance_and_attempt_truth_cannot_be_reset(self):
        store=self.store();store.initialize();self.begin(store);token=store.open_session(1);r=store.reserve(1,token)
        store.complete(1,r.token,self.receipts()[r.job_id])
        with closing(sqlite3.connect(store.path)) as con:original=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
        mutations=[lambda s:s['active']['session'].update(used=0),
                   lambda s:s['active']['attempts'][0].update(reason='CONNECT')]
        for mutation in mutations:
            raw=json.loads(json.dumps(original));mutation(raw)
            with closing(sqlite3.connect(store.path)) as con:
                con.execute('UPDATE provider_state SET payload=?',(json.dumps(raw),));con.commit()
            with self.assertRaises(ByodError):self.store().read()

    def test_final_validation_failure_is_not_misreported_as_payload_overflow(self):
        store=self.store();store.initialize();self.begin(store);self.fill(store)
        with patch('data.byod.provider_run_store.make_publication',side_effect=ByodError('PUBLICATION_INCOMPLETE')):
            result=store.publish(1)
        self.assertEqual(result.state,'FAILED');self.assertEqual(result.failure,'VALIDATION')
        self.assertIsNone(self.store().read().publication)

    def test_current_tighter_session_and_attempt_limits_never_raise_persisted_budget(self):
        store=self.store();store.initialize();self.begin(store);token=store.open_session(1);r=store.reserve(1,token)
        store.fail(1,r.token,'CONNECT',retryable=True)
        self.cfg=replace(self.cfg,max_attempts=1,max_sessions=1)
        with self.assertRaises(ByodError):self.store().reserve(1,token)
        self.now+=121;self.store().recover(1)
        token=self.store().open_session(1)
        self.assertIsNone(self.store().reserve(1,token))
        self.assertEqual(self.store().status(1).state,'FAILED')

    def test_complete_target_cannot_allocate_new_sequence_budget_or_duplicate_generation(self):
        store=self.store();store.initialize();self.begin(store);self.fill(store);store.publish(1)
        before=store.path.read_bytes()
        with self.assertRaises(ByodError):self.begin(store,2)
        self.assertEqual(store.path.read_bytes(),before)
        self.assertEqual(store.read().high_water,1)
