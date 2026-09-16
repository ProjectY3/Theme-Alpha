"""R12 invented durable call authority; never imports or invokes a real SDK."""
import importlib
from pathlib import Path
import tempfile
import unittest


class BudgetTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.binding = dict(goal_id='synthetic-goal', ledger_path=str(Path(self.tmp.name)/'calls.db'), cutoff='2026-09-09')

    def owner(self):
        self.assertTrue((Path(__file__).parents[1]/'data/byod/provider_budget.py').exists(),
                        'Missing durable SDK-call budget owner')
        return importlib.import_module('data.byod.provider_budget').CallBudget(self.binding)

    def test_missing_never_initializes_and_explicit_enrollment_is_exclusive(self):
        from data.byod import ByodError
        owner = self.owner()
        with self.assertRaises(ByodError): owner.summary()
        self.assertFalse(Path(self.binding['ledger_path']).exists())
        owner.enroll()
        with self.assertRaises(ByodError): self.owner().enroll()
        self.assertEqual(self.owner().summary()['spent'], 0)

    def test_shared_events_and_natural_request_attempts_survive_restart(self):
        from data.byod import ByodError
        owner = self.owner(); owner.enroll()
        request = dict(method='query_trade_dates', start='2025-09-09', end='2026-09-09')
        for event in ('one', 'two', 'three'): owner.register_event(event, event)
        owner.register_event('one', 'one')
        with self.assertRaises(ByodError): owner.register_event('four', 'four')
        with self.assertRaises(ByodError): owner.register_event('one', 'changed')
        for event in ('one', 'two'):
            session = self.owner().open_session(event)
            token = self.owner().reserve(event, session, request)
            self.owner().invoked(token)
            self.owner().finish(token, 'RAISED')
        session = self.owner().open_session('three')
        with self.assertRaises(ByodError): self.owner().reserve('three', session, request)
        self.assertEqual(self.owner().summary()['data_reserved'], 2)

    def test_killed_reservation_spent_and_cleanup_reserved_at_session_start(self):
        owner = self.owner(); owner.enroll(); owner.register_event('one', 'one')
        session = owner.open_session('one')
        self.assertEqual(self.owner().summary()['spent'], 2)
        token = owner.reserve('one', session, dict(method='query_stock_basic', security='sz.000001'))
        self.assertEqual(self.owner().summary()['spent'], 3)
        self.assertEqual(self.owner().summary()['uncertain'], 3)
        owner.invoked(token); owner.finish(token, 'RETURNED')
        cleanup = owner.auth_token(session, 'logout')
        owner.invoked(cleanup); owner.finish(cleanup, 'RETURNED')
        self.assertEqual(self.owner().summary()['spent'], 3)

    def test_global_300_with_no_unaccounted_cleanup_and_session_auth_not_two_total(self):
        from data.byod import ByodError
        owner = self.owner(); owner.enroll(); owner.register_event('one', 'one')
        for _ in range(150): owner.open_session('one')
        summary = self.owner().summary()
        self.assertEqual(summary['spent'], 300)
        self.assertEqual(summary['authentication_reserved'], 300)
        with self.assertRaises(ByodError): self.owner().open_session('one')
        self.assertEqual(self.owner().summary()['spent'], 300)

    def test_drift_and_corruption_fail_closed(self):
        from data.byod import ByodError
        owner = self.owner(); owner.enroll()
        self.binding['cutoff'] = '2026-09-10'
        with self.assertRaises(ByodError): self.owner().summary()
        self.binding['cutoff'] = '2026-09-09'
        Path(self.binding['ledger_path']).write_bytes(b'invented corruption')
        with self.assertRaises(ByodError): self.owner().summary()

    def test_worker_without_binding_stops_before_sdk_import(self):
        from data.byod.provider_worker import execute
        from unittest.mock import patch
        with patch('importlib.metadata.version', side_effect=AssertionError('No SDK probe allowed')):
            self.assertEqual(execute(dict(socket_timeout_seconds=1)), {'failure':'BUDGET_REQUIRED'})

    def test_older_database_cannot_erase_spent_calls_or_reenroll(self):
        from data.byod import ByodError
        owner = self.owner(); owner.enroll()
        original = Path(self.binding['ledger_path']).read_bytes()
        owner.register_event('one', 'one'); owner.open_session('one')
        Path(self.binding['ledger_path']).write_bytes(original)
        with self.assertRaises(ByodError): self.owner().summary()
        Path(self.binding['ledger_path']).unlink()
        with self.assertRaises(ByodError): self.owner().enroll()

    def test_event_ceiling_keeps_recovery_reserve_in_same_owner(self):
        from data.byod import ByodError
        owner=self.owner();owner.enroll();owner.register_event('one','one',ceiling=2)
        session=owner.open_session('one')
        with self.assertRaises(ByodError):owner.reserve('one',session,dict(method='query_stock_basic',security='sz.000001'))
        with self.assertRaises(ByodError):owner.open_session('one')
        with self.assertRaises(ByodError):owner.register_event('one','one',ceiling=300)
        owner.register_event('recovery','recovery',ceiling=300);owner.open_session('recovery')
        self.assertEqual(owner.summary()['spent'],4)

    def test_admission_reports_same_ledger_remaining_without_reservation(self):
        owner=self.owner();owner.enroll();owner.register_event('one','one',ceiling=4)
        self.assertTrue(hasattr(owner,'event_status'), 'Pre-session admission status absent')
        self.assertEqual(owner.event_status('one')['remaining'],4)
        owner.open_session('one')
        self.assertEqual(owner.event_status('one')['remaining'],2)
        self.assertIsNone(owner.event_status('unknown'))

    def test_worker_request_matches_config_semantics_not_runtime_timeout(self):
        from test_byod_provider_view import fixture
        from data.byod.provider_publication import describe,required_jobs
        from data.byod import provider_worker,ByodError
        cfg,_=fixture(Path(self.tmp.name),n=3)
        job=dict(required_jobs(describe(cfg),cfg))[ 'price:sz.000001' ]
        self.assertTrue(hasattr(provider_worker,'validate_request'), 'Worker lacks exact configured request check')
        job['worker_timeout_seconds']=10;job['socket_timeout_seconds']=1
        provider_worker.validate_request(job,cfg)
        for key,value in (('symbol','sz.999999'),('end','2026-01-04'),('adjustment','RAW'),('name','Invented other')):
            with self.assertRaises(ByodError):provider_worker.validate_request({**job,key:value},cfg)

    def test_budget_stops_retain_closed_nonretryable_classification(self):
        from data.byod.provider_collection import CollectionError
        for reason in ('BUDGET_REQUIRED','BUDGET_EXHAUSTED','BUDGET_REQUEST_EXHAUSTED'):
            self.assertEqual(CollectionError(reason).reason,reason)
            self.assertFalse(CollectionError(reason).retryable)

    def test_process_exit_after_reservation_keeps_spent_authority(self):
        import json,subprocess,sys
        owner=self.owner();owner.enroll();owner.register_event('one','one')
        script="from data.byod.provider_budget import CallBudget; import os; b=CallBudget("+repr(self.binding)+"); s=b.open_session('one'); b.reserve('one',s,dict(method='query_stock_basic',security='sz.000001')); os._exit(23)"
        child=subprocess.run([sys.executable,'-B','-c',script],capture_output=True,text=True,timeout=20)
        self.assertEqual(child.returncode,23,child.stderr)
        self.assertEqual(self.owner().summary()['spent'],3)
        self.assertEqual(self.owner().summary()['uncertain'],3)

    def test_natural_identity_ignores_session_timeout_and_display_name(self):
        from data.byod import provider_worker as worker
        self.assertTrue(hasattr(worker,'request_identity'),'Canonical SDK natural request identity absent')
        job=dict(symbol='sz.000001',name='Invented',kind='STOCK',start='2025-09-09',end='2026-09-09',adjustment='FORWARD',adjustment_vintage='2026-09-09T00:00:00Z')
        key=worker.request_identity(job,'query_history_k_data_plus')
        self.assertEqual(key,worker.request_identity({**job,'name':'Updated display label','worker_timeout_seconds':5,'token':'different'},'query_history_k_data_plus'))
        self.assertNotEqual(key,worker.request_identity({**job,'adjustment':'RAW'},'query_history_k_data_plus'))

    def test_invocation_reserves_before_function_and_records_exception(self):
        owner = self.owner(); owner.enroll(); owner.register_event('one', 'one')
        session = owner.open_session('one')
        self.assertTrue(hasattr(owner, 'call'), 'SDK invocation boundary absent')
        def synthetic_call():
            self.assertEqual(self.owner().summary()['spent'], 3)
            raise RuntimeError('invented interruption')
        with self.assertRaises(RuntimeError):
            owner.call('one', session, dict(method='query_stock_basic', security='sz.000001'), synthetic_call)
        self.assertEqual(self.owner().summary()['uncertain'], 2)

    def test_worker_registered_event_identity_checked_before_import_and_reservation(self):
        import builtins
        from dataclasses import replace
        from unittest.mock import patch
        import test_byod_provider_recovery as recovery
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,file_hash
        from data.byod.provider_publication import canonical,digest,describe,required_jobs,config_value
        from data.byod.provider_worker import execute
        for mismatch in ('sequence','baseline','config','registered-identity'):
            with self.subTest(mismatch=mismatch):
                case=recovery.RecoveryTests();case.setUp();self.addCleanup(case.doCleanups)
                case.publication();manifest=case.checkpoint()
                cfg=replace(case.cfg,budget=dict(goal_id='invented',ledger_path=str(case.cfg.data_root/'calls.db'),cutoff=case.cfg.end_date))
                budget=CallBudget(cfg.budget);budget.enroll()
                source=case.root/'invented.py';source.write_text('# invented\n')
                def baseline_for(config,label):
                    value=prepare(config,case.backup,digest(manifest),[source],'one',clock=lambda:case.now)
                    path=case.root/(label+'.json');path.write_text(canonical(value))
                    return dict(path=str(path),sha256=file_hash(path))
                baseline=baseline_for(cfg,'original')
                supplied_cfg=replace(cfg,min_interval_seconds=cfg.min_interval_seconds+1) if mismatch=='config' else cfg
                supplied_baseline=baseline_for(supplied_cfg,'alternate') if mismatch in ('baseline','config') else baseline
                identity=digest(dict(sequence=2,target=describe(cfg).digest,baseline=baseline))
                budget.register_event('one','arbitrary' if mismatch=='registered-identity' else identity)
                job=dict(required_jobs(describe(supplied_cfg),supplied_cfg))['price:sz.000001']
                job.update(budget=cfg.budget,budget_event='one',budget_sequence=3 if mismatch=='sequence' else 2,
                    budget_config=config_value(supplied_cfg),baseline=supplied_baseline)
                before=Path(cfg.budget['ledger_path']).read_bytes();witness=Path(cfg.budget['ledger_path']+'.custody').read_bytes()
                imported=[];original_import=builtins.__import__
                def no_sdk(name,*args,**kwargs):
                    if name.startswith('baostock'):
                        imported.append(name);raise ImportError('Synthetic no-SDK boundary')
                    return original_import(name,*args,**kwargs)
                with patch('builtins.__import__',side_effect=no_sdk):result=execute(job)
                self.assertEqual(result,{'failure':'BUDGET_REQUIRED'})
                self.assertEqual(imported,[])
                self.assertEqual(Path(cfg.budget['ledger_path']).read_bytes(),before)
                self.assertEqual(Path(cfg.budget['ledger_path']+'.custody').read_bytes(),witness)

    def test_request_keys_use_only_effective_method_arguments(self):
        from data.byod.provider_worker import request_identity
        job=dict(symbol='sz.000001',kind='STOCK',start='2025-09-09',end='2026-09-09',date='2026-09-09',adjustment='FORWARD',adjustment_vintage='capture-one')
        cases=(('query_stock_basic',dict(start='2025-01-01',end='2026-01-01',adjustment='RAW',adjustment_vintage='other'),dict(symbol='sz.000002')),
            ('query_stock_industry',dict(start='2025-01-01',adjustment='RAW',adjustment_vintage='other'),dict(date='2026-09-08')),
            ('query_trade_dates',dict(symbol='sz.000002',date='2026-09-08',adjustment='RAW'),dict(start='2025-01-01')),
            ('query_history_k_data_plus',dict(adjustment_vintage='other',kind='MARKET_BENCHMARK',date='2026-09-08'),dict(adjustment='RAW')))
        for method,irrelevant,relevant in cases:
            with self.subTest(method=method):
                self.assertEqual(request_identity(job,method),request_identity({**job,**irrelevant},method))
                self.assertNotEqual(request_identity(job,method),request_identity({**job,**relevant},method))

    def test_basic_third_query_across_events_cannot_change_unused_window(self):
        from data.byod.provider_worker import request_identity
        from data.byod import ByodError
        owner=self.owner();owner.enroll()
        for event in ('one','two','three'):owner.register_event(event,event)
        for index,event in enumerate(('one','two','three')):
            session=owner.open_session(event)
            request=request_identity(dict(symbol='sz.000001',start=f'2025-09-0{index+1}',adjustment_vintage=event),'query_stock_basic')
            if index<2:owner.reserve(event,session,request)
            else:
                with self.assertRaises(ByodError):owner.reserve(event,session,request)
        self.assertEqual(owner.summary()['data_reserved'],2)
