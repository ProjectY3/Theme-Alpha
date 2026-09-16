"""B2 explicit SYNTHETIC transport into real private SQLite; never network."""
from dataclasses import replace
from pathlib import Path
import importlib
import tempfile
import unittest
from unittest.mock import patch
from datetime import date
from test_byod_provider_view import fixture
from test_byod_r4_analytics import forward_rows, reference
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_publication import describe
from data.byod import ByodError


def updater(test):
    test.assertTrue((Path(__file__).parents[1]/'data/byod/provider_update.py').exists(),'Missing bounded update entry')
    return importlib.import_module('data.byod.provider_update')


def synthetic(job):
    if 'reference_kind' in job:
        return reference(job['reference_kind'],start=job['start'],end=job['end'],symbol=job['symbol'],name=job['name'],requested_date=job['date'])
    n=(date.fromisoformat(job['end'])-date(2026,1,1)).days+1
    raw=forward_rows(job['symbol'][3:],n,mode=job['adjustment'])
    raw.update(entity=dict(code=job['symbol'][3:],name=job['name'],kind=job['kind']),received_name=job['name'],received_kind=job['kind'],adjustment_vintage=job['adjustment_vintage'])
    return raw


class UpdateTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,_=fixture(Path(self.tmp.name),n=25);self.calls=[];self.now=1782864000.0
        for target in ('data.byod.provider_worker.acquire','socket.create_connection','data.byod.provider_collection.Collector.run'):
            p=patch(target,side_effect=AssertionError('B2 forbids real transport'));p.start();self.addCleanup(p.stop)

    def transport(self,job):
        self.calls.append(job)
        return synthetic(job)

    def run_update(self,command='init',sequence=1,**kw):
        return updater(self).execute(lambda:self.cfg,command,sequence=sequence,transport=self.transport,sleep=lambda _:None,clock=lambda:self.now,**kw)

    def test_actual_init_publish_idempotence_and_wrong_sequence(self):
        result=self.run_update();self.assertEqual(result['state'],'PUBLISHED');self.assertEqual(len(self.calls),6)
        data=PublicationRunStore(self.cfg,clock=lambda:self.now).read();self.assertEqual(data.publication.revision,1)
        result=self.run_update();self.assertEqual(result['state'],'IDEMPOTENT');self.assertEqual(len(self.calls),6)
        for seq in (0,2,99):
            with self.assertRaises(ByodError):self.run_update(sequence=seq)

    def test_missing_status_update_and_import_never_initialize(self):
        mod=updater(self)
        self.assertEqual(mod.execute(lambda:self.cfg,'status')['state'],'NOT_CONNECTED')
        with self.assertRaises(ByodError):self.run_update('update')
        self.assertFalse((self.cfg.data_root/'provider-state.db').exists());self.assertFalse(self.calls)

    def test_policy_change_during_transport_consumes_without_publication(self):
        def revoked(job):
            self.calls.append(job);raw=synthetic(job)
            self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
            return raw
        with self.assertRaises(ByodError):
            updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=revoked,sleep=lambda _:None,clock=lambda:self.now)
        self.assertEqual(len(self.calls),1)
        self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=True))
        status=PublicationRunStore(self.cfg,clock=lambda:self.now).status(1)
        self.assertEqual(status.attempts,1);self.assertEqual(status.successes,0)

    def test_transport_has_no_sqlite_writer_lock_or_session_theft(self):
        from contextlib import closing
        import sqlite3
        def checked(job):
            with closing(sqlite3.connect(self.cfg.data_root/'provider-state.db',timeout=.05)) as con:
                con.execute('BEGIN IMMEDIATE');con.rollback()
            with self.assertRaises(ByodError):PublicationRunStore(self.cfg,clock=lambda:self.now).open_session(1)
            return self.transport(job)
        result=updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=checked,sleep=lambda _:None,clock=lambda:self.now)
        self.assertEqual(result['state'],'PUBLISHED')

    def test_twenty_one_jobs_one_session_then_explicit_resume(self):
        from data.byod.provider_config import Symbol
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols+tuple(Symbol(f'sz.{i:06d}',f'Invented {i:06d}','STOCK') for i in range(4,19)))
        first=self.run_update();self.assertEqual(first['state'],'PENDING_RESUME_REQUIRED')
        self.assertEqual(first['run']['successes'],16);self.assertEqual(first['invocation_attempts'],16)
        self.assertIsNone(PublicationRunStore(self.cfg,clock=lambda:self.now).read().publication)
        second=self.run_update('resume');self.assertEqual(second['state'],'PUBLISHED')
        self.assertEqual(second['invocation_attempts'],5);self.assertEqual(len(self.calls),21)
        self.assertEqual(len({(j.get('reference_kind'),j['symbol']) for j in self.calls}),21)

    def test_failure_does_not_implicitly_restart_or_erase_publication(self):
        from data.byod.provider_collection import CollectionError
        self.run_update();self.cfg,_=fixture(Path(self.tmp.name),n=26)
        def rejected(job):self.calls.append(job);raise CollectionError('CONNECT',retryable=True)
        result=updater(self).execute(lambda:self.cfg,'update',sequence=2,transport=rejected,sleep=lambda _:None,clock=lambda:self.now)
        self.assertEqual(result['state'],'FAILED');self.assertEqual(result['run']['attempts'],2)
        self.assertEqual(self.run_update('update',2)['state'],'FAILED')
        self.assertEqual(len(self.calls),8)
        old=PublicationRunStore(self.cfg,clock=lambda:self.now).read();self.assertEqual(old.publication.revision,1)
        self.assertTrue(old.stale);self.assertTrue(old.update_failed)
        self.assertEqual(self.run_update('update',3)['state'],'PUBLISHED')

    def test_lease_bound_paces_before_reservation_no_transport(self):
        result=self.run_update(deadline_seconds=1)
        self.assertEqual(result['state'],'PAUSED_LEASE');self.assertEqual(result['run']['attempts'],1)
        self.assertFalse(self.calls)
        self.now+=2
        self.assertEqual(self.run_update('resume')['state'],'EXPIRED')

    def test_interruption_keeps_spent_authority_and_requires_expired_recovery(self):
        def interrupted(job):self.calls.append(job);raise KeyboardInterrupt
        with self.assertRaises(KeyboardInterrupt):
            updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=interrupted,sleep=lambda _:None,clock=lambda:self.now)
        with self.assertRaises(ByodError):self.run_update('resume')
        self.now+=121
        result=self.run_update('resume');self.assertEqual(result['state'],'PUBLISHED')
        self.assertEqual(result['run']['attempts'],7);self.assertEqual(result['run']['successes'],6)

    def test_cli_real_parser_private_config_to_store_and_sanitized_errors(self):
        import io,json
        from contextlib import redirect_stdout
        from data.byod.provider_publication import config_value
        mod=updater(self);path=Path(self.tmp.name)/'synthetic-config.json';path.write_text(json.dumps(config_value(self.cfg)),encoding='utf8')
        real=mod.execute
        def execute(*a,**kw):return real(*a,**kw,transport=self.transport,sleep=lambda _:None,clock=lambda:self.now)
        output=io.StringIO()
        with patch.object(mod,'execute',side_effect=execute),redirect_stdout(output):
            self.assertEqual(mod.main(['--config',str(path),'init','--sequence','1']),0)
        value=json.loads(output.getvalue());self.assertEqual(value['state'],'PUBLISHED')
        self.assertNotIn(str(path),output.getvalue());self.assertNotIn('rows',output.getvalue())
        for args in (['--config',str(path),'init'],['--config','relative.json','status'],['--config',str(path),'--secret','private']):
            output=io.StringIO()
            with redirect_stdout(output):self.assertEqual(mod.main(args),2)
            self.assertEqual(json.loads(output.getvalue())['state'],'REJECTED');self.assertNotIn('private',output.getvalue())

    def test_scope_removal_status_metadata_and_coherent_replacement(self):
        self.run_update()
        removed=self.cfg.symbols[0].symbol
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols[1:],references=tuple(r for r in self.cfg.references if r.symbol!=removed))
        result=self.run_update('status');self.assertEqual(result['state'],'PUBLISHED')
        self.assertNotIn('publication',result);self.assertNotIn('symbols',result)
        with self.assertRaises(ByodError):PublicationRunStore(self.cfg,clock=lambda:self.now).read()
        self.assertEqual(self.run_update('update',2)['state'],'PUBLISHED')
        self.assertNotIn(removed,{e.symbol for e in PublicationRunStore(self.cfg,clock=lambda:self.now).read().publication.generation.entities})

    def test_unexpected_transport_exception_is_terminal_and_sanitized(self):
        def bad(job):self.calls.append(job);raise RuntimeError('private provider payload secret')
        try:result=updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=bad,sleep=lambda _:None,clock=lambda:self.now)
        except RuntimeError:self.fail('Unexpected provider exception escaped bounded management result')
        self.assertEqual(result['state'],'FAILED');self.assertEqual(result['run']['failure'],'WORKER_OUTPUT')
        self.assertNotIn('secret',str(result));self.assertEqual(len(self.calls),1)

    def test_pruned_sequence_cannot_be_hidden_by_matching_publication(self):
        self.run_update();original=self.cfg
        self.cfg,_=fixture(Path(self.tmp.name),n=26)
        store=PublicationRunStore(self.cfg,clock=lambda:self.now)
        for seq in range(2,19):
            store.begin_new(seq,describe(self.cfg).digest);store.cancel(seq)
        self.cfg=original
        for seq in (1,19,99):
            with self.assertRaises(ByodError):self.run_update('update',seq)
        self.assertEqual(len(self.calls),6)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).management_summary()['high_water'],18)

    def test_explicit_synthetic_migration_preserves_versions_and_old_bytes(self):
        import hashlib
        from data.byod.provider_store import ProviderGenerationStore,make_generation
        self.cfg,generation=fixture(Path(self.tmp.name),n=25)
        generation=make_generation(7,3,tuple(replace(e,version=5) for e in generation.entities),generation.health,self.cfg,generation.references,generation.reference_health)
        legacy=ProviderGenerationStore(self.cfg)
        with legacy.writer() as con:legacy.publish(con,generation)
        before=hashlib.sha256(legacy.path.read_bytes()).hexdigest()
        result=updater(self).execute(lambda:self.cfg,'migrate',old_config_supplier=lambda:self.cfg,clock=lambda:self.now)
        self.assertEqual(result['generation_id'],7);self.assertFalse(self.calls)
        self.assertEqual(before,hashlib.sha256(legacy.path.read_bytes()).hexdigest())
        self.cfg,_=fixture(Path(self.tmp.name),n=26)
        result=self.run_update('update');self.assertEqual(result['generation_id'],8)
        published=PublicationRunStore(self.cfg,clock=lambda:self.now).read().publication
        self.assertEqual(published.generation.price_version,4);self.assertEqual([e.version for e in published.generation.entities],[6,6,6])

    def test_policy_revocation_during_pacing_precedes_reservation(self):
        def sleep(_):self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
        with self.assertRaises(ByodError):
            updater(self).execute(lambda:self.cfg,'init',sequence=1,transport=self.transport,sleep=sleep,clock=lambda:self.now)
        self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=True))
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).status(1).attempts,0)
        self.assertFalse(self.calls)

    def test_older_published_sequence_is_not_current_target_idempotence(self):
        self.run_update();original=self.cfg
        self.cfg,_=fixture(Path(self.tmp.name),n=26);self.run_update('update',2)
        self.cfg=original
        with self.assertRaises(ByodError):self.run_update('init',1)
        self.assertEqual(len(self.calls),12)

    def test_worker_timeout_is_reduced_to_remaining_lease(self):
        self.cfg=replace(self.cfg,worker_timeout_seconds=120,socket_timeout_seconds=.1)
        self.run_update(deadline_seconds=5)
        self.assertEqual(len(self.calls),6)
        self.assertTrue(all(job['worker_timeout_seconds']==4 for job in self.calls))

    def test_import_in_fresh_process_never_loads_acquisition_owners(self):
        import subprocess,sys
        result=subprocess.run([sys.executable,'-B','-c',"import sys; import data.byod.provider_update; assert 'baostock' not in sys.modules; assert 'data.byod.provider_worker' not in sys.modules; assert 'data.byod.provider_collection' not in sys.modules"],capture_output=True,text=True,timeout=10)
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout,'')
