"""R3 synthetic-only collection; no provider installed or contacted."""
from dataclasses import replace
import importlib
from pathlib import Path
import tempfile
import unittest
import subprocess
import sys
import time
import threading
import types
from datetime import date,timedelta
from unittest.mock import patch
from test_byod_provider_adapter import response


def modules(test):
    base = Path(__file__).resolve().parents[1] / 'data/byod'
    for name in ('provider_config', 'provider_collection', 'provider_worker', 'provider_store', 'provider_cli'):
        test.assertTrue((base / (name+'.py')).is_file(), 'expected R3 '+name)
    return importlib.import_module('data.byod.provider_config'), importlib.import_module('data.byod.provider_collection')


def config_value(root, **changes):
    private = root / 'private'; private.mkdir(exist_ok=True)
    deny = root / 'protected'; deny.mkdir(exist_ok=True)
    value = dict(schema_version='provider-collection.v1', data_root=str(private), protected_paths=[str(deny)],
                 symbols=[dict(symbol='sz.000001', name='Invented test stock', kind='STOCK'),
                          dict(symbol='sz.000002', name='Invented second stock', kind='STOCK')],
                 start_date='2026-01-01', end_date='2026-01-03', adjustment='RAW',
                 adjustment_vintage='2026-01-04T00:00:00+00:00',
                 policy=dict(display_enabled=True, rights_status='UNVERIFIED', restricted=False),
                 socket_timeout_seconds=8, worker_timeout_seconds=50, max_attempts=2,
                 retry_backoff_seconds=2, min_interval_seconds=1, max_sessions=16,
                 max_rows=1000, max_bytes=8388608, max_generation_bytes=33554432,
                 lookback_days=7, lock_timeout_seconds=0.1, scheduling_enabled=False)
    value.update(changes)
    return value


def fake_response(job, *, days=('2026-01-02',), fetched='2026-01-04T00:00:00+00:00'):
    raw = response(entity=dict(code=job['symbol'][3:], name=job['name'], kind=job['kind']),
                   requested_symbol=job['symbol'], received_symbol=job['symbol'], received_name=job['name'],
                   received_kind=job['kind'], requested_start=job['start'], requested_end=job['end'],
                   adjustment_vintage=job['adjustment_vintage'], fetched_at=fetched)
    row = list(raw['rows'][0]); row[1] = job['symbol']
    raw['rows'] = [list(row) for _ in days]
    for values, day in zip(raw['rows'], days): values[0] = day
    return raw


class CollectionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def collector(self, transport, **changes):
        cfg, collect = modules(self)
        return collect.Collector(cfg.parse_config(config_value(self.root, **changes)), transport=transport, sleep=lambda _: None)

    def test_initialize_coherent_generation_and_no_read_acquisition(self):
        calls=[]
        c=self.collector(lambda job: (calls.append(job),fake_response(job))[1])
        snapshot=c.run('init'); count=len(calls)
        self.assertEqual(len(snapshot.entities),2)
        self.assertEqual(snapshot.state,'PROTOTYPE')
        self.assertTrue(snapshot.complete)
        self.assertEqual(c.status()['generation_id'],snapshot.generation_id)
        self.assertEqual(len(calls),count)

    def test_partial_init_resume_only_failed_and_current_failure_health(self):
        cfg, mod=modules(self); calls=[]
        def transport(job):
            calls.append(job['symbol'])
            if job['symbol']=='sz.000002': raise mod.CollectionError('CONNECT',retryable=True)
            return fake_response(job)
        c=self.collector(transport); first=c.run('init')
        self.assertFalse(first.complete); self.assertEqual(len(first.entities),1)
        self.assertEqual(calls.count('sz.000002'),2)
        calls.clear(); c.transport=lambda job:(calls.append(job['symbol']),fake_response(job))[1]
        second=c.run('init')
        self.assertEqual(calls,['sz.000002']); self.assertTrue(second.complete)

    def test_increment_same_prices_changes_receipt_not_price_version(self):
        c=self.collector(fake_response); first=c.run('init')
        c.transport=lambda job:fake_response(job,fetched='2026-01-05T00:00:00+00:00')
        second=c.run('update')
        self.assertGreater(second.generation_id,first.generation_id)
        self.assertEqual(second.price_version,first.price_version)
        self.assertEqual([e.version for e in second.entities],[e.version for e in first.entities])
        self.assertEqual(first.entities[0].segments[0].source_receipt.response.fetched_at,'2026-01-04T00:00:00+00:00')

    def test_lookback_replaces_missing_dates_and_suspension(self):
        c=self.collector(lambda j:fake_response(j,days=('2026-01-01','2026-01-02','2026-01-03')))
        first=c.run('init')
        def changed(job):
            r=fake_response(job,days=('2026-01-01','2026-01-03')); r['rows'][0][5]='12'
            r['rows'][1][2:7]=['11']*5; r['rows'][1][7:9]=['','']; r['rows'][1][10:13]=['','0','']
            return r
        c.transport=changed; new=c.run('update')
        self.assertEqual([p.date for p in new.entities[0].points],['2026-01-01'])
        self.assertEqual(new.entities[0].points[0].close,12)
        self.assertGreater(new.price_version,first.price_version)

    def test_invalid_empty_identity_page_failure_preserves_lastgood(self):
        c=self.collector(fake_response); first=c.run('init')
        for change in ({'rows':[]},{'received_symbol':'sz.999999'},{'single_page_complete':False}):
            c.transport=lambda j:dict(fake_response(j),**change)
            after=c.run('update')
            self.assertEqual(after.entities,first.entities)
            self.assertTrue(all(h.stale and h.failure for h in after.health))
            self.assertFalse(after.complete)

    def test_timeout_retries_finite_and_budget_not_spent_automatically(self):
        _,mod=modules(self); calls=[]
        def fail(job): calls.append(job); raise mod.CollectionError('WORKER_TIMEOUT',retryable=True)
        c=self.collector(fail,max_sessions=2); result=c.run('init')
        self.assertEqual(len(calls),2); self.assertFalse(result.complete)
        self.assertEqual(len(result.entities),0)

    def test_each_entity_own_cutoff_and_mixed_dates_not_complete(self):
        calls=[]
        def transport(j):
            calls.append(j); return fake_response(j,days=('2026-01-01',) if j['symbol']=='sz.000001' else ('2026-01-03',))
        c=self.collector(transport,lookback_days=1); first=c.run('init'); self.assertFalse(first.complete)
        calls.clear(); c.run('update')
        self.assertEqual([j['start'] for j in calls],['2026-01-01','2026-01-02'])

    def test_current_policy_kill_switch_and_config_limits(self):
        from data.byod import ByodError
        c=self.collector(fake_response); c.run('init')
        disabled=replace(c.config,policy=replace(c.config.policy,display_enabled=False))
        c.config=disabled
        self.assertEqual(c.status()['state'],'DISABLED')
        with self.assertRaises(ByodError): c.run('update')
        cfg,_=modules(self)
        for changes in ({'end_date':'2028-01-01'},{'max_attempts':3},{'scheduling_enabled':True},
                        {'provider_url':'https://example.invalid'},{'adjustment':'BACKWARD'}):
            with self.assertRaises(ByodError): cfg.parse_config(config_value(self.root,**changes))

    def test_changed_vintage_rebuild_is_whole_generation_or_old_complete_snapshot(self):
        from data.byod import ByodError
        c=self.collector(fake_response); old=c.run('init'); old_config=c.config
        c.config=replace(c.config,adjustment_vintage='2026-01-05T00:00:00+00:00')
        with self.assertRaises(ByodError): c.run('update')
        calls=[]
        def partial(j):
            calls.append(j['symbol'])
            if j['symbol']=='sz.000002': raise modules(self)[1].CollectionError('SDK_ERROR')
            return fake_response(j,fetched='2026-01-06T00:00:00+00:00')
        c.transport=partial
        with self.assertRaises(ByodError): c.run('init',rebuild=True)
        self.assertEqual(calls,['sz.000001','sz.000002'])
        saved=c.config; c.config=old_config
        self.assertEqual(c.store().read(),old)
        c.config=saved; c.transport=lambda j:fake_response(j,fetched='2026-01-06T00:00:00+00:00')
        try: new=c.run('init',rebuild=True)
        except ByodError as exc: self.fail('explicit rebuild must transition basis: '+str(exc))
        self.assertTrue(new.complete); self.assertGreater(new.generation_id,old.generation_id)
        self.assertTrue(all(len(e.segments)==1 and e.segments[0].source_receipt.response.adjustment_vintage==saved.adjustment_vintage for e in new.entities))
        self.assertEqual(c.store().read(),new)
        c.config=old_config
        with self.assertRaises(ByodError): c.store().read()

    def test_mixed_success_update_keeps_failed_entity_and_old_reader(self):
        _,mod=modules(self); c=self.collector(fake_response); old=c.run('init')
        def partial(j):
            if j['symbol']=='sz.000002': raise mod.CollectionError('SDK_ERROR')
            r=fake_response(j); r['rows'][0][5]='12'; return r
        c.transport=partial; new=c.run('update')
        self.assertEqual(new.entities[0].points[0].close,12)
        self.assertEqual(new.entities[1],old.entities[1])
        self.assertNotEqual(old.entities[0].points[0].close,12)
        self.assertFalse(new.complete); self.assertFalse(new.health[0].stale)
        self.assertTrue(new.health[1].stale); self.assertEqual(new.health[1].failure,'SDK_ERROR')
        self.assertEqual(c.store().read(),new)

    def test_retry_and_spacing_exact_and_nonretryable_once(self):
        _,mod=modules(self); calls=[]; sleeps=[]
        def acquire(j):
            calls.append(j['symbol'])
            if len(calls)==1: raise mod.CollectionError('CONNECT',True)
            return fake_response(j)
        c=self.collector(acquire); c.sleep=sleeps.append
        self.assertTrue(c.run('init').complete)
        self.assertEqual(calls,['sz.000001','sz.000001','sz.000002'])
        self.assertEqual(sleeps,[2,1,1])
        calls.clear(); sleeps.clear()
        def rejected(j): calls.append(j['symbol']); raise mod.CollectionError('SDK_ERROR')
        c.transport=rejected; c.run('update')
        self.assertEqual(calls,['sz.000001','sz.000002']); self.assertEqual(sleeps,[1])

    def test_window_preserves_earlier_dates_and_retains_revision_receipt(self):
        days=('2026-01-01','2026-01-07','2026-01-08','2026-01-09','2026-01-10')
        c=self.collector(lambda j:fake_response(j,days=days,fetched='2026-02-01T00:00:00+00:00'),end_date='2026-01-10',lookback_days=3)
        old=c.run('init')
        def revision(j):
            self.assertEqual(j['start'],'2026-01-07')
            r=fake_response(j,days=('2026-01-07','2026-01-10'),fetched='2026-02-01T00:00:00+00:00')
            r['rows'][0][5]='12'; r['rows'][1][2:7]=['11']*5
            r['rows'][1][7:9]=['','']; r['rows'][1][10:13]=['','0','']; return r
        c.transport=revision; new=c.run('update')
        self.assertEqual([p.date for p in new.entities[0].points],['2026-01-01','2026-01-07'])
        self.assertEqual(new.entities[0].points[0],old.entities[0].points[0])
        self.assertEqual(len(new.entities[0].segments),2)
        self.assertEqual(len(new.entities[0].segments[-1].source_receipt.exclusions),1)

    def test_disabled_and_restricted_read_and_collect_do_not_use_transport(self):
        from data.byod import ByodError
        c=self.collector(fake_response); c.run('init'); original=c.config
        for policy in (replace(original.policy,display_enabled=False),replace(original.policy,restricted=True),replace(original.policy,rights_status='RESTRICTED')):
            c.config=replace(original,policy=policy)
            c.transport=lambda _:self.fail('disabled collection reached transport')
            with self.assertRaises(ByodError): c.store().read()
            with self.assertRaises(ByodError): c.run('update')
            self.assertEqual(c.status()['state'],'DISABLED')

    def test_actual_worker_deadline_and_byte_budget_reap_owned_children(self):
        from data.byod.provider_worker import acquire
        from data.byod.provider_collection import CollectionError
        real_popen=subprocess.Popen
        for code,expected in (("import time; time.sleep(60)",'WORKER_TIMEOUT'),
                              ("import sys,time; sys.stdout.buffer.write(b'x'*2097152); sys.stdout.buffer.flush(); time.sleep(60)",'WORKER_OUTPUT')):
            children=[]
            def spawn(*args,**kwargs):
                p=real_popen([sys.executable,'-B','-c',code],**kwargs); children.append(p); return p
            began=time.monotonic()
            try:
                with patch('data.byod.provider_worker.subprocess.Popen',side_effect=spawn):
                    with self.assertRaises(CollectionError) as caught:
                        acquire({'worker_timeout_seconds':0.5,'max_bytes':1024})
                self.assertEqual(caught.exception.reason,expected)
                self.assertIsNotNone(children[0].poll()); self.assertLess(time.monotonic()-began,5)
            finally:
                for child in children:
                    if child.poll() is None: child.kill(); child.communicate(timeout=5)

    def test_worker_caller_interrupt_also_reaps_owned_process(self):
        from data.byod.provider_worker import acquire
        real_popen=subprocess.Popen; children=[]; real_wait=threading.Event.wait
        def spawn(*args,**kwargs):
            p=real_popen([sys.executable,'-B','-c','import time; time.sleep(60)'],**kwargs)
            children.append(p); return p
        def interrupt(event,timeout=None):
            # Thread.start itself uses Event.wait(None); interrupt the actual
            # finite caller wait, not thread initialization.
            if threading.current_thread() is threading.main_thread() and timeout is not None:
                raise KeyboardInterrupt()
            return real_wait(event,timeout)
        try:
            with patch('data.byod.provider_worker.subprocess.Popen',side_effect=spawn), patch('threading.Event.wait',new=interrupt):
                with self.assertRaises(KeyboardInterrupt): acquire({'worker_timeout_seconds':1,'max_bytes':1024})
            self.assertIsNotNone(children[0].poll())
        finally:
            for child in children:
                if child.poll() is None: child.kill(); child.communicate(timeout=5)

    def test_worker_unknown_sdk_identity_type_is_not_inferred_as_stock(self):
        from data.byod.provider_worker import execute
        from data.byod.provider_update import execute as update
        from data.byod.provider_config import parse_config
        from data.byod.provider_publication import canonical,digest,config_value as serialize,describe,required_jobs
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,file_hash
        import re
        cfg=parse_config(config_value(self.root))
        update(lambda:cfg,'init',sequence=1,transport=fake_response,sleep=lambda _:None)
        config_path=self.root/'invented-config.json';config_path.write_text(canonical(serialize(cfg)))
        events=self.root/'events';events.mkdir();backup=self.root/'backup';backup.mkdir()
        guide=Path(__file__).parents[1]/'docs/data-v1-recovery.md';api={}
        exec(re.findall(r'```python recovery-procedure\n(.*?)\n```',guide.read_text(encoding='utf8'),re.S)[0],api)
        manifest=api['checkpoint'](dict(config_file=config_path,task_files=(),event_roots=(events,),consumed_events=(),
            protected=cfg.protected_paths,source_id='SYNTHETIC-identity-test'),backup,now=time.time())
        cfg=replace(cfg,budget=dict(goal_id='invented',ledger_path=str(cfg.data_root/'calls.db'),cutoff=cfg.end_date))
        budget=CallBudget(cfg.budget);budget.enroll()
        source=self.root/'invented-source.py';source.write_text('# synthetic\n')
        baseline=prepare(cfg,backup,digest(manifest),[source],'one')
        baseline_path=self.root/'baseline.json';baseline_path.write_text(canonical(baseline))
        baseline_binding=dict(path=str(baseline_path),sha256=file_hash(baseline_path))
        budget.register_event('one',digest(dict(sequence=2,target=describe(cfg).digest,baseline=baseline_binding)))
        job=dict(required_jobs(describe(cfg),cfg))['price:sz.000001']
        job.update(budget=cfg.budget,budget_event='one',budget_sequence=2,budget_config=serialize(cfg),
            baseline=baseline_binding)
        bs=types.ModuleType('baostock'); common=types.ModuleType('baostock.common')
        context=types.ModuleType('baostock.common.context'); constants=types.ModuleType('baostock.common.contants')
        bs.common=common; common.context=context; common.contants=constants
        constants.BAOSTOCK_SERVER_IP='public-api.baostock.com'; constants.BAOSTOCK_SERVER_PORT=10030
        context.default_socket=None
        class Result:
            error_code='0'; fields=['code','code_name','type']; data=[['sz.000001','Invented test stock','3']]
            def __init__(self): self.index=0
            def next(self): self.index+=1; return self.index==1
            def get_row_data(self): return self.data[0]
        bs.login=Result; bs.logout=Result; bs.query_stock_basic=lambda **_:Result()
        bs.query_history_k_data_plus=lambda *a,**k:self.fail('unknown basic type must not reach history acquisition')
        modules_map={m.__name__:m for m in (bs,common,context,constants)}
        import socket
        prior_timeout=socket.getdefaulttimeout()
        try:
            with patch.dict(sys.modules,modules_map),patch('importlib.metadata.version',return_value='0.9.3'):
                self.assertEqual(execute(job),{'failure':'SDK_ERROR','retryable':False})
                self.assertEqual(budget.summary()['data_reserved'],1)
                self.assertEqual(budget.summary()['authentication_reserved'],2)
        finally: socket.setdefaulttimeout(prior_timeout)

    def test_same_basis_full_rebuild_recovers_64_segments_without_history_loss(self):
        from data.byod.baostock_adapter import BaoStockAdapter
        from data.byod.provider_store import EntitySnapshot,EntityHealth,make_generation,price_digest
        c=self.collector(fake_response,lookback_days=1,end_date='2026-03-06')
        c.config=replace(c.config,symbols=c.config.symbols[:1]); segments=[]
        first=date(2026,1,1)
        for i in range(64):
            window=[(first+timedelta(days=k)).isoformat() for k in range(max(0,i-2),i+1)]
            job=dict(symbol='sz.000001',name='Invented test stock',kind='STOCK',start=window[0],end=window[-1],adjustment_vintage=c.config.adjustment_vintage)
            segments.append(BaoStockAdapter().convert(fake_response(job,days=window,fetched='2026-04-01T00:00:00+00:00'),dataset_id='provider-sz.000001',source_id='baostock',policy=c.config.policy))
        entry=EntitySnapshot('sz.000001',64,'',tuple(segments)); entry=replace(entry,price_digest=price_digest(entry,c.config))
        health=EntityHealth(entry.symbol,'2026-04-01T00:00:00+00:00','2026-04-01T00:00:00+00:00','2026-03-05','2026-04-01T00:00:00+00:00',None,False)
        old=make_generation(64,64,(entry,),(health,),c.config)
        with c.store().writer() as con: c.store().publish(con,old)
        c.transport=lambda j:fake_response(j,days=('2026-03-04','2026-03-05','2026-03-06'),fetched='2026-04-01T00:00:00+00:00')
        blocked=c.run('update'); self.assertEqual(blocked.health[0].failure,'SEGMENT_LIMIT')
        self.assertEqual(blocked.entities,old.entities)
        all_days=[(first+timedelta(days=i)).isoformat() for i in range(65)]
        c.transport=lambda j:fake_response(j,days=all_days,fetched='2026-04-01T00:00:00+00:00')
        rebuilt=c.run('init',rebuild=True)
        self.assertTrue(rebuilt.complete); self.assertEqual(len(rebuilt.entities[0].segments),1)
        self.assertEqual([p.date for p in rebuilt.entities[0].points],all_days)
