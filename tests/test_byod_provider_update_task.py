"""R8A SYNTHETIC-only dispatcher tests; no real transport is allowed."""
from dataclasses import replace
from datetime import datetime, timezone
import importlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from data.byod import ByodError
from data.byod.provider_publication import config_value, describe
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_update import execute
from test_byod_provider_view import fixture
from test_byod_provider_update import synthetic


class TaskTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.cfg,_=fixture(self.root,n=25)
        self.now=1782864000.;self.calls=[]
        self.collection=self.root/'collection.json';self.task=self.root/'task.json'
        self.state=self.root/'events';self.state.mkdir()
        self.raw=dict(schema_version='provider-update-task.v1',enabled=False,event_id='SYNTHETIC-event-1',
            collection_config=str(self.collection),target_digest=describe(self.cfg).digest,
            command='update',sequence=1,not_before='2026-06-30T23:59:00Z',
            expires_at='2026-07-01T00:10:00Z',state_directory=str(self.state),protected_paths=[])
        self.write()
        for name in ('socket.create_connection','data.byod.provider_worker.acquire','data.byod.provider_collection.Collector.run'):
            p=patch(name,side_effect=AssertionError('REAL NETWORK FORBIDDEN'));p.start();self.addCleanup(p.stop)

    def module(self):
        self.assertTrue((Path(__file__).parents[1]/'data/byod/provider_update_task.py').exists(),'Missing default-disabled task entry')
        return importlib.import_module('data.byod.provider_update_task')

    def write(self):
        self.collection.write_text(json.dumps(config_value(self.cfg)),encoding='utf8')
        self.task.write_text(json.dumps(self.raw),encoding='utf8')

    def transport(self,job):
        self.calls.append(job);return synthetic(job)

    def run_task(self,command='run-once'):
        return self.module().run_task(self.task,command,clock=lambda:self.now,transport=self.transport,sleep=lambda _:None)

    def publish(self):
        execute(lambda:self.cfg,'init',sequence=1,transport=self.transport,clock=lambda:self.now,sleep=lambda _:None)
        self.calls.clear()

    def enable_update(self):
        self.publish();self.cfg,_=fixture(self.root,n=26)
        self.raw.update(enabled=True,sequence=2,target_digest=describe(self.cfg).digest);self.write()

    def test_disabled_does_not_resolve_missing_collection_or_create_marker_store(self):
        self.collection.unlink()
        self.assertEqual(self.run_task()['state'],'DISABLED')
        self.assertFalse(list(self.state.iterdir()));self.assertFalse(self.calls)
        self.assertFalse((self.cfg.data_root/'provider-state.db').exists())

    def test_not_due_and_expired_have_no_side_effect(self):
        self.raw['enabled']=True;self.write();self.collection.unlink()
        for now,state in ((self.now-120,'NOT_DUE'),(self.now+601,'EXPIRED')):
            self.now=now;self.assertEqual(self.run_task()['state'],state)
        self.assertFalse(list(self.state.iterdir()));self.assertFalse(self.calls)

    def test_due_real_synthetic_store_then_durable_duplicate(self):
        self.enable_update();result=self.run_task()
        self.assertEqual(result['state'],'DISPATCHED');self.assertEqual(result['run_state'],'PUBLISHED')
        self.assertEqual(result['attempts'],6);self.assertEqual(len(self.calls),6)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).read().publication.revision,2)
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED');self.assertEqual(len(self.calls),6)
        self.assertEqual(self.run_task('status')['state'],'CONSUMED_OUTCOME_UNKNOWN')

    def test_strict_schema_and_time_validation(self):
        for key,value in [('enabled',1),('sequence',True),('sequence',0),('sequence',2**63),('command','init'),
                          ('event_id','../secret'),('target_digest','A'*64),('not_before','2026-07-01T00:00:00'),
                          ('expires_at','2026-07-03T00:00:00Z'),('extra','secret')]:
            with self.subTest(key=key,value=value):
                raw=dict(self.raw);raw[key]=value;self.task.write_text(json.dumps(raw),encoding='utf8')
                with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls)

    def test_duplicate_keys_oversize_and_task_alias_rejected(self):
        for text in ('{"enabled":false,"enabled":true}', ' '*17000):
            self.task.write_text(text,encoding='utf8')
            with self.assertRaises(ByodError):self.run_task()
        self.write()
        import os
        alias=self.root/'alias.json';os.link(self.task,alias)
        with self.assertRaises(ByodError):self.run_task()

    def test_wrong_target_and_sequence_zero_transport(self):
        self.enable_update();self.raw['target_digest']='0'*64;self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(list(self.state.iterdir()))
        self.raw.update(target_digest=describe(self.cfg).digest,sequence=99);self.write()
        before=PublicationRunStore(self.cfg,clock=lambda:self.now).management_summary()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls)
        self.assertEqual(before,PublicationRunStore(self.cfg,clock=lambda:self.now).management_summary())
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED')

    def test_missing_store_no_init_and_consumed_event(self):
        self.raw['enabled']=True;self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse((self.cfg.data_root/'provider-state.db').exists())
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED')

    def test_corrupt_and_conflicting_marker_never_retry(self):
        self.enable_update();self.run_task();marker=next(self.state.iterdir())
        self.raw['sequence']=3;self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.raw['sequence']=2;self.write();marker.write_text('{',encoding='utf8')
        with self.assertRaises(ByodError):self.run_task()
        self.assertEqual(len(self.calls),6)

    def test_failure_preserves_publication_and_consumes_event(self):
        self.enable_update()
        from data.byod.provider_collection import CollectionError
        def failed(job):self.calls.append(job);raise CollectionError('CONNECT',retryable=True)
        result=self.module().run_task(self.task,transport=failed,clock=lambda:self.now,sleep=lambda _:None)
        self.assertEqual(result['run_state'],'FAILED');self.assertEqual(result['attempts'],2)
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED');self.assertEqual(len(self.calls),2)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).read().publication.revision,1)

    def test_interruption_retains_consumed_unknown(self):
        self.enable_update()
        def stop(job):self.calls.append(job);raise KeyboardInterrupt
        with self.assertRaises(KeyboardInterrupt):self.module().run_task(self.task,transport=stop,clock=lambda:self.now,sleep=lambda _:None)
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED');self.assertEqual(len(self.calls),1)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).status(2).attempts,1)

    def test_revoked_policy_prevents_marker_and_transport(self):
        self.enable_update();self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False));self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls);self.assertFalse(list(self.state.iterdir()))

    def test_protected_state_and_collection_paths_rejected(self):
        self.raw.update(enabled=True,protected_paths=[str(self.state)]);self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.raw['protected_paths']=[str(self.collection)];self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls)

    def test_cli_disabled_and_errors_are_bounded_private(self):
        import io
        from contextlib import redirect_stdout
        for args,code in ((['--task',str(self.task),'run-once'],0),(['--task','private-secret','run-once'],2)):
            out=io.StringIO()
            with redirect_stdout(out):self.assertEqual(self.module().main(args),code)
            self.assertLess(len(out.getvalue()),1024);self.assertNotIn(str(self.root),out.getvalue());self.assertNotIn('secret',out.getvalue())

    def test_import_is_inert_in_fresh_process(self):
        import subprocess,sys
        self.module()
        p=subprocess.run([sys.executable,'-B','-c',"import sys; import data.byod.provider_update_task; assert 'data.byod.provider_worker' not in sys.modules; assert 'baostock' not in sys.modules; assert 'data.byod.provider_run_store' not in sys.modules"],capture_output=True,text=True,timeout=10)
        self.assertEqual(p.returncode,0,p.stderr)

    def test_marker_full_acknowledgment_is_fsynced_before_first_transport(self):
        self.enable_update();mod=self.module();original=mod.os.fsync;flushed=[]
        def sync(fd):
            original(fd);flushed.append(True)
        def checked(job):
            self.assertTrue(flushed)
            value=json.loads(next(self.state.iterdir()).read_text())
            for key in ('event_id','target_digest','command','sequence'):
                self.assertEqual(value[key],self.raw[key])
            return self.transport(job)
        with patch.object(mod.os,'fsync',side_effect=sync):
            result=mod.run_task(self.task,transport=checked,clock=lambda:self.now,sleep=lambda _:None)
        self.assertEqual(result['run_state'],'PUBLISHED')

    def test_post_claim_expiry_or_drift_consumes_without_owner(self):
        self.enable_update();mod=self.module();original=mod.os.fsync
        def expire(fd):original(fd);self.now+=1000
        with patch.object(mod.os,'fsync',side_effect=expire):
            with self.assertRaises(ByodError):self.run_task()
        self.assertEqual(len(list(self.state.iterdir())),1);self.assertFalse(self.calls)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).management_summary()['high_water'],1)

    def test_post_claim_config_revocation_and_fsync_failure_fail_closed(self):
        self.enable_update();mod=self.module();original=mod.os.fsync
        def revoke(fd):
            original(fd);self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False));self.write()
        with patch.object(mod.os,'fsync',side_effect=revoke):
            with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls);self.assertEqual(len(list(self.state.iterdir())),1)
        self.cfg=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=True));self.write()
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED')
        self.raw['event_id']='SYNTHETIC-fsync-failed';self.write()
        with patch.object(mod.os,'fsync',side_effect=OSError('private-secret')):
            with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls);self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED')

    def test_concurrent_event_dispatch_is_at_most_once(self):
        from concurrent.futures import ThreadPoolExecutor
        import threading
        self.enable_update();barrier=threading.Barrier(2);mod=self.module()
        def run():
            barrier.wait(timeout=5)
            try:return self.run_task()['state']
            except ByodError:return 'REJECTED_PARTIAL'
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:run(),range(2)))
        self.assertEqual(results.count('DISPATCHED'),1)
        self.assertEqual(len(self.calls),6)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).status(2).attempts,6)

    def test_explicit_resume_preserves_pending_successes(self):
        from data.byod.provider_config import Symbol
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols+tuple(Symbol(f'sz.{i:06d}',f'Invented {i:06d}','STOCK') for i in range(4,19)))
        first=execute(lambda:self.cfg,'init',sequence=1,transport=self.transport,clock=lambda:self.now,sleep=lambda _:None)
        self.assertEqual(first['state'],'PENDING_RESUME_REQUIRED');self.assertEqual(len(self.calls),16)
        self.raw.update(enabled=True,command='resume',target_digest=describe(self.cfg).digest);self.write()
        result=self.run_task();self.assertEqual(result['run_state'],'PUBLISHED');self.assertEqual(result['attempts'],5)
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).status(1).successes,21)
        self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED');self.assertEqual(len(self.calls),21)

    def test_protected_source_directory_is_allowed_as_denied_root(self):
        self.enable_update();denied=self.root/'synthetic-source';denied.mkdir();(denied/'.git').mkdir()
        self.raw['protected_paths']=[str(denied)];self.write()
        self.assertEqual(self.run_task()['run_state'],'PUBLISHED')

    def test_status_never_opens_collection_and_task_drift_consumes_marker(self):
        self.enable_update();mod=self.module();original=mod.os.fsync
        def changed(fd):
            original(fd);self.task.write_text(json.dumps(self.raw)+' ',encoding='utf8')
        with patch.object(mod.os,'fsync',side_effect=changed):
            with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls);self.write();self.collection.unlink()
        self.assertEqual(self.run_task('status')['state'],'CONSUMED_OUTCOME_UNKNOWN')

    def test_pending_is_not_success_or_repeated_session(self):
        self.enable_update();self.cfg=replace(self.cfg,max_sessions=1)
        self.raw['target_digest']=describe(self.cfg).digest;self.write()
        result=self.run_task();self.assertEqual(result['run_state'],'PENDING_RESUME_REQUIRED')
        self.assertEqual(result['attempts'],1);self.assertEqual(self.run_task()['state'],'ALREADY_DISPATCHED')
        self.assertEqual(PublicationRunStore(self.cfg,clock=lambda:self.now).status(2).attempts,1)

    def test_symlink_ancestor_and_webroot_rejected_without_transport(self):
        self.raw['enabled']=True;self.write();public=self.root/'public';public.mkdir()
        self.raw['state_directory']=str(public);self.write()
        with self.assertRaises(ByodError):self.run_task()
        import os
        alias=self.root/'linked-events';os.symlink(self.state,alias,target_is_directory=True)
        self.raw['state_directory']=str(alias);self.write()
        with self.assertRaises(ByodError):self.run_task()
        self.assertFalse(self.calls);self.assertFalse(list(self.state.iterdir()))

    def test_device_alias_event_is_rejected_before_dispatch(self):
        for event in ('CON','nul','COM1','LPT9'):
            self.raw['event_id']=event;self.write()
            with self.assertRaises(ByodError):self.run_task()
