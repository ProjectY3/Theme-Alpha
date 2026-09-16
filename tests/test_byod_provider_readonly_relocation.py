"""Explicit serving-only relocation on invented complete bounded state."""
from contextlib import ExitStack, closing
from dataclasses import replace
import json
from pathlib import Path, PurePosixPath
import shutil
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from data.byod.provider_config import parse_config
from data.byod.provider_publication import config_value,describe
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_service import ProviderService
from data.byod.validation import ByodError
from test_byod_provider_view import fixture

class HistoricalBindingLexicalTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,_=fixture(Path(self.tmp.name),n=25)
        self.raw=dict(config_value(self.cfg),serving_only=True)

    def binding(self,path):
        return dict(goal_id='SYNTHETIC-history',ledger_path=path,cutoff=self.cfg.end_date)

    def test_both_absolute_syntaxes_are_host_independent_and_identity_is_exact(self):
        from data.byod.provider_config import HistoricalBudget
        from data.byod.provider_publication import config_for,_stored_config
        from data.byod.provider_budget import CallBudget
        for path in ('C:/SYNTHETIC_HISTORY/账本.db',r'D:\SYNTHETIC_HISTORY\Ledger.db','/SYNTHETIC_HISTORY/Ledger.db'):
            with self.subTest(path=path),patch('data.byod.provider_update_task.Path',PurePosixPath):
                cfg=parse_config(dict(self.raw,budget=self.binding(path)))
                for derived in (cfg,config_for(describe(cfg),cfg),_stored_config(describe(cfg).to_dict(),cfg)):
                    self.assertIsInstance(derived.budget,HistoricalBudget)
                    self.assertEqual(config_value(derived)['budget'],self.binding(path))
                    with self.assertRaises(ByodError):CallBudget(derived.budget)

    def test_historical_ledger_never_uses_filesystem_probes(self):
        with ExitStack() as stack:
            for name in ('stat','lstat','exists','is_dir','is_file','is_symlink','resolve','open'):
                method=getattr(Path,name)
                def guarded(path,*args,_method=method,**kwargs):
                    if 'SYNTHETIC_HISTORY' in str(path):raise AssertionError('HISTORICAL PATH PROBE')
                    return _method(path,*args,**kwargs)
                stack.enter_context(patch.object(Path,name,guarded))
            for path in ('C:/SYNTHETIC_HISTORY/ledger.db','/SYNTHETIC_HISTORY/ledger.db'):
                self.assertEqual(parse_config(dict(self.raw,budget=self.binding(path))).budget.ledger_path,path)

    def test_rejects_roots_relative_alias_traversal_streams_and_unsafe_components(self):
        invalid=(None,1,[],{},'', 'x'*2049,'ledger.db','C:ledger.db',r'\ledger.db',
                 '/', 'C:/','C:\\', '//server/share/ledger.db',r'\\server\share\ledger.db',
                 r'\\?\C:\ledger.db',r'\\.\C:\ledger.db','C:/a/../ledger.db','/a/../ledger.db',
                 'C:/a/./ledger.db','/a/./ledger.db','C:/a/ledger.db:stream','/a/ledger.db:stream',
                 'C:/a/NUL.db','/a/CON','C:/a/trailing.','/a/trailing ',
                 'C:/a/ledger\x00.db','/a/ledger\x00.db','C:/a/led?ger.db')
        for path in invalid:
            with self.subTest(path=path),self.assertRaises(ByodError):
                parse_config(dict(self.raw,budget=self.binding(path)))

    def test_closed_binding_goal_and_cutoff_checks_are_retained(self):
        good=self.binding('C:/SYNTHETIC_HISTORY/ledger.db')
        invalid=([],{},dict(good,extra=True),{k:v for k,v in good.items() if k!='goal_id'},
                 dict(good,goal_id=''),dict(good,goal_id='x'*65),dict(good,goal_id=1),
                 dict(good,cutoff='bad'),dict(good,cutoff='2026-01-01'))
        for binding in invalid:
            with self.subTest(binding=binding),self.assertRaises(ByodError):parse_config(dict(self.raw,budget=binding))

class ReadonlyRelocationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.cfg,self.generation=fixture(self.root,n=25)
        self.cfg=replace(self.cfg,budget=dict(goal_id='invented',ledger_path=str(self.cfg.data_root/'calls.db'),cutoff=self.cfg.end_date))
        self.owner=PublicationRunStore(self.cfg);self.owner.initialize();self.owner.begin_new(1,describe(self.cfg).digest)
        session=self.owner.open_session(1)
        receipts={**{'price:'+e.symbol:e.segments[0] for e in self.generation.entities},**{'reference:'+r.source_id:r for r in self.generation.references}}
        for _ in range(6):
            r=self.owner.reserve(1,session);self.owner.complete(1,r.token,receipts[r.job_id])
        self.owner.publish(1)
        self.destination=self.root/'serving';self.destination.mkdir()
        shutil.copyfile(self.owner.path,self.destination/'provider-state.db')

    def serving_raw(self):
        self.assertIn('serving_only',self.cfg.__dataclass_fields__,'Explicit serving-only configuration boundary missing')
        return dict(config_value(self.cfg),data_root=str(self.destination),serving_only=True)

    def test_relocated_bounded_snapshot_never_probes_original_root(self):
        before=self.owner.read();status,page=ProviderService(lambda:self.cfg,store='publication').request('GET','/api/provider/stocks/000001')
        self.assertEqual(status,200);original=self.cfg.data_root
        raw=self.serving_raw();original_bytes=self.owner.path.read_bytes()
        saved=original.with_name('retired');original.rename(saved)
        with ExitStack() as stack:
            for name in ('stat','lstat','exists','is_dir','is_file','is_symlink','resolve','open'):
                method=getattr(Path,name)
                def guarded(path,*args,_method=method,**kwargs):
                    if path==original or original in path.parents:raise AssertionError('ORIGINAL ROOT ACCESS FORBIDDEN')
                    return _method(path,*args,**kwargs)
                stack.enter_context(patch.object(Path,name,guarded))
            config=parse_config(raw)
            self.assertEqual(PublicationRunStore(config).read(),before)
            self.assertEqual(ProviderService(lambda:config,store='publication').request('GET','/api/provider/stocks/000001'),(status,page))
        self.assertEqual((self.destination/'provider-state.db').read_bytes(),original_bytes)
        self.assertEqual((saved/'provider-state.db').read_bytes(),original_bytes)
        self.assertFalse(original.exists())

    def test_all_write_management_and_admission_entries_reject_without_effects(self):
        from data.byod.provider_store import ProviderGenerationStore
        from data.byod.provider_update import execute
        from data.byod.provider_collection import Collector
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,validate
        cfg=parse_config(self.serving_raw());store=PublicationRunStore(cfg);legacy=ProviderGenerationStore(cfg)
        before={p.name:p.read_bytes() for p in self.destination.iterdir()}
        actions={
            'initialize':store.initialize,'status':lambda:store.status(1),'management':store.management_summary,
            'begin':lambda:store.begin_new(2,describe(cfg).digest),'recover':lambda:store.recover(1),
            'session':lambda:store.open_session(1),'reserve':lambda:store.reserve(1,'token'),
            'complete':lambda:store.complete(1,'token',None),'fail':lambda:store.fail(1,'token','SDK_ERROR'),
            'publish':lambda:store.publish(1),'cancel':lambda:store.cancel(1),'migrate':lambda:store.migrate(cfg),
            'legacy_init':legacy.ensure_owned,'legacy_publish':lambda:legacy.publish(None,self.generation),
            'legacy_read':legacy.read,'legacy_connection':lambda:legacy.from_connection(None),
            'collector':lambda:Collector(cfg).run('init'),'collector_status':lambda:Collector(cfg).status(),
            'updater':lambda:execute(lambda:cfg,'update',sequence=2),'resume':lambda:execute(lambda:cfg,'resume',sequence=1),
            'update_status':lambda:execute(lambda:cfg,'status'),'budget_enrollment':lambda:CallBudget(cfg.budget).enroll(),
            'baseline_prepare':lambda:prepare(cfg,self.destination,'0'*64,[],'synthetic'),
            'baseline_validate':lambda:validate(cfg,{},'synthetic'),
        }
        for name,action in actions.items():
            with self.subTest(entry=name):
                with self.assertRaises(ByodError):action()
                self.assertEqual({p.name:p.read_bytes() for p in self.destination.iterdir()},before)
        (self.destination/'provider-state.db').unlink()
        with self.assertRaises(ByodError):store.management_summary()
        self.assertEqual(list(self.destination.iterdir()),[])

    def test_serving_worker_denied_before_process_and_task_before_marker(self):
        from data.byod.provider_publication import required_jobs
        from data.byod.provider_worker import acquire,execute
        from data.byod.provider_collection import CollectionError
        from data.byod.provider_update_task import run_task
        cfg=parse_config(self.serving_raw());job=dict(required_jobs(describe(cfg),cfg)[0][1])
        with patch('subprocess.Popen',side_effect=AssertionError('PROCESS MUST NOT START')):
            with self.assertRaises(CollectionError):acquire(job)
        self.assertEqual(execute(job),{'failure':'BUDGET_REQUIRED'})
        config=self.root/'serving.json';config.write_text(json.dumps(config_value(cfg)))
        events=self.root/'events';events.mkdir();task=self.root/'task.json'
        task.write_text(json.dumps(dict(schema_version='provider-update-task.v1',enabled=True,event_id='SYNTHETIC-readonly',collection_config=str(config),target_digest=describe(cfg).digest,command='update',sequence=2,not_before='2026-06-30T00:00:00Z',expires_at='2026-07-01T00:00:00Z',state_directory=str(events),protected_paths=[],baseline=dict(path=str(self.root/'baseline.json'),sha256='0'*64),call_ceiling=12)))
        for action in ('run-once','resume-consumed'):
            with self.subTest(task_action=action):
                with self.assertRaises(ByodError):run_task(task,action,clock=lambda:1782820800.0)
                self.assertEqual(list(events.iterdir()),[])
        # Existing marker-only status never loads collection config or grants authority.
        config.unlink()
        self.assertEqual(run_task(task,'status')['state'],'NOT_DISPATCHED')
        self.assertEqual(list(events.iterdir()),[])

    def test_mode_is_strict_and_derived_configs_keep_inert_binding(self):
        from data.byod.provider_config import HistoricalBudget
        from data.byod.provider_publication import config_for,_stored_config
        from data.byod.provider_budget import CallBudget
        raw=self.serving_raw()
        for value in (1,0,'true',None,[],{}):
            with self.subTest(value=value),self.assertRaises(ByodError):parse_config(dict(raw,serving_only=value))
        cfg=parse_config(raw)
        for derived in (cfg,config_for(describe(cfg),cfg),_stored_config(describe(cfg).to_dict(),cfg)):
            self.assertIs(derived.serving_only,True);self.assertIsInstance(derived.budget,HistoricalBudget)
            self.assertEqual(config_value(derived)['budget'],config_value(self.cfg)['budget'])
            with self.assertRaises(ByodError):CallBudget(derived.budget)
        self.assertNotIn('serving_only',config_value(self.cfg))
        with self.assertRaises(ByodError):parse_config(dict(raw,serving_only=False))

    def test_missing_corrupt_unrelated_scope_and_binding_fail_closed_without_fallback(self):
        cfg=parse_config(self.serving_raw());path=self.destination/'provider-state.db';original=path.read_bytes()
        service=ProviderService(lambda:cfg,store='publication')
        self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],200)
        path.unlink()
        self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],503)
        self.assertFalse(path.exists());path.write_bytes(original)
        for sql in ('PRAGMA application_id=0','CREATE TABLE unrelated (x)',"UPDATE provider_state SET payload='{}'"):
            with self.subTest(sql=sql):
                with closing(sqlite3.connect(path)) as con:con.execute(sql);con.commit()
                corrupted=path.read_bytes()
                self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],503)
                self.assertEqual(path.read_bytes(),corrupted);path.write_bytes(original)
        raw=config_value(cfg)
        for changes in (dict(symbols=[s for s in raw['symbols'] if s['symbol']!='sz.000002'],
                             references=[r for r in raw['references'] if r['symbol']!='sz.000002']),
                        dict(budget=dict(config_value(cfg)['budget'],goal_id='different'))):
            with self.subTest(changes=changes):
                changed=parse_config(dict(config_value(cfg),**changes))
                self.assertEqual(ProviderService(lambda:changed,store='publication').request('GET','/api/provider/stocks/000001')[0],503)
                self.assertEqual(path.read_bytes(),original)

    def test_partial_then_failed_health_retained_identically(self):
        from data.byod.provider_config import ReferenceRequest
        extra=ReferenceRequest('industry-sz.000001-2026-01-24','INDUSTRY','sz.000001',self.cfg.symbols[0].name,'2026-01-24')
        self.cfg=replace(self.cfg,references=(*self.cfg.references,extra),max_attempts=1)
        owner=PublicationRunStore(self.cfg);owner.begin_new(2,describe(self.cfg).digest)
        token=owner.open_session(2);job=owner.reserve(2,token)
        self.assertEqual(job.job_id,'reference:'+extra.reference_id)
        owner.fail(2,job.token,'SDK_ERROR');owner.publish(2)
        for expected in ('PARTIAL','CANCELLED'):
            if expected=='CANCELLED':
                owner.begin_new(3,describe(self.cfg).digest);owner.cancel(3)
            before=owner.read();self.assertEqual(before.run.state,expected)
            self.assertTrue(before.stale);self.assertTrue(before.update_failed)
            shutil.copyfile(owner.path,self.destination/'provider-state.db')
            cfg=parse_config(self.serving_raw())
            self.assertEqual(PublicationRunStore(cfg).read(),before)
            self.assertEqual(ProviderService(lambda:cfg,store='publication').request('GET','/api/provider/stocks/000001'),
                             ProviderService(lambda:self.cfg,store='publication').request('GET','/api/provider/stocks/000001'))

    def test_portable_historical_spelling_must_match_publication_binding_exactly(self):
        # Invented snapshot only: seed each historical binding without any ledger.
        path=self.destination/'provider-state.db'
        with closing(sqlite3.connect(path)) as con:
            state=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
        for ledger,changed in (('C:/SYNTHETIC_HISTORY/Ledger.db',r'C:\SYNTHETIC_HISTORY\Ledger.db'),
                               ('/SYNTHETIC_HISTORY/Ledger.db','/SYNTHETIC_HISTORY/ledger.db')):
            with self.subTest(ledger=ledger):
                binding=dict(goal_id='invented',ledger_path=ledger,cutoff=self.cfg.end_date)
                state['bounded']['binding']=binding
                with closing(sqlite3.connect(path)) as con:
                    con.execute('UPDATE provider_state SET payload=?',(json.dumps(state,sort_keys=True,separators=(',',':')),));con.commit()
                before=path.read_bytes();raw=dict(self.serving_raw(),budget=binding)
                cfg=parse_config(raw)
                self.assertIsNotNone(PublicationRunStore(cfg).read().publication)
                mismatch=parse_config(dict(raw,budget=dict(binding,ledger_path=changed)))
                with self.assertRaisesRegex(ByodError,'BUDGET_BINDING'):PublicationRunStore(mismatch).read()
                self.assertEqual(path.read_bytes(),before)

    def test_custom_reader_and_within_request_mode_drift_not_reused(self):
        cfg=parse_config(self.serving_raw());snapshot=PublicationRunStore(cfg).read();seen=[]
        def reader(config):seen.append(config);return snapshot
        result=ProviderService(lambda:cfg,publication_reader=reader,store='publication').request('GET','/api/provider/stocks/000001')
        self.assertEqual(result[0],200);self.assertEqual(seen,[cfg])
        current=[cfg]
        def drifting(config):
            current[0]=replace(config,serving_only=False)
            return snapshot
        service=ProviderService(lambda:current[0],publication_reader=drifting,store='publication')
        self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],503)
        with patch('data.byod.provider_service.project_stock',side_effect=AssertionError('NO LEGACY BYPASS')):
            self.assertEqual(ProviderService(lambda:cfg,reader=reader).request('GET','/api/provider/stocks/000001')[0],403)

    def test_runtime_loads_explicit_serving_config_and_never_initializes(self):
        from data.byod.provider_runtime import main
        from unittest.mock import Mock
        cfg=parse_config(self.serving_raw());path=self.root/'serving.json';path.write_text(json.dumps(config_value(cfg)))
        before=(self.destination/'provider-state.db').read_bytes();server=Mock()
        server.server_address=('127.0.0.1',8225)
        def create(service,**kwargs):
            self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],200)
            return server
        with patch('data.byod.provider_runtime.create_server',side_effect=create) as factory:
            self.assertEqual(main(['--config',str(path),'--store','publication']),0)
            factory.assert_called_once();server.server_close.assert_called_once()
        with patch('data.byod.provider_runtime.create_server',side_effect=AssertionError('NO LEGACY BIND')):
            self.assertEqual(main(['--config',str(path)]),2)
        self.assertEqual((self.destination/'provider-state.db').read_bytes(),before)

if __name__=='__main__':unittest.main()
