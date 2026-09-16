"""R12 settled bounded expansion with invented normalized receipt constructors."""
from dataclasses import replace
from pathlib import Path
import tempfile
import unittest
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_publication import describe
from test_byod_provider_view import fixture


class BoundedRunTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=25)
        self.now=1782864000.0

    def bounded(self):
        self.assertIn('budget', self.cfg.__dataclass_fields__, 'Explicit bounded-goal config binding absent')
        binding=dict(goal_id='synthetic',ledger_path=str(self.cfg.data_root/'calls.db'),cutoff=self.cfg.end_date)
        self.cfg=replace(self.cfg,budget=binding)
        return PublicationRunStore(self.cfg,clock=lambda:self.now)

    def receipts(self):
        return {**{'price:'+e.symbol:e.segments[0] for e in self.generation.entities},
                **{'reference:'+r.source_id:r for r in self.generation.references}}

    def fill(self, store, sequence):
        token=store.open_session(sequence)
        for _ in range(16):
            r=store.reserve(sequence,token)
            if r is None: break
            store.complete(sequence,r.token,self.receipts()[r.job_id])

    def test_valid_published_receipts_reused_without_fake_attempts(self):
        store=PublicationRunStore(self.cfg,clock=lambda:self.now)
        store.initialize();store.begin_new(1,describe(self.cfg).digest);self.fill(store,1);store.publish(1)
        store=self.bounded()
        self.cfg=replace(self.cfg,references=self.cfg.references[:1]);store=self.bounded()
        value=store.begin_new(2,describe(self.cfg).digest)
        self.assertEqual(value.successes,4)
        self.assertEqual(value.attempts,0)
        result=store.publish(2)
        self.assertEqual(result.publication.revision,2)
        self.assertEqual(store.management_summary(2)['outcomes']['reused'],4)

    def test_permanent_failure_does_not_discard_independent_jobs_or_plan(self):
        store=self.bounded();store.initialize();store.begin_new(1,describe(self.cfg).digest)
        token=store.open_session(1);r=store.reserve(1,token)
        value=store.fail(1,r.token,'SDK_ERROR')
        self.assertNotEqual(value.state,'FAILED')
        for _ in range(5):
            r=store.reserve(1,token);self.assertIsNotNone(r)
            store.complete(1,r.token,self.receipts()[r.job_id])
        result=store.publish(1)
        self.assertTrue(hasattr(result,'publication'),'Stale entity poisoned entire publication')
        self.assertEqual(result.run.state,'PARTIAL')
        self.assertEqual(result.run.jobs,6)
        self.assertTrue(result.publication.generation.complete)
        self.assertEqual({e.symbol for e in result.publication.generation.entities},{'sz.000002','sz.000003'})
        self.assertTrue(result.update_failed)
        outcome=store.management_summary(1)['outcomes']
        self.assertEqual(outcome['planned'],6)
        self.assertEqual(outcome['failed'],1)
        self.assertEqual(len(outcome['jobs']),6)
        from data.byod.provider_service import ProviderService
        service=ProviderService(lambda:self.cfg,store='publication',publication_reader=lambda _:store.read())
        status,page=service.request('GET','/api/provider/stocks/000002')
        self.assertEqual(status,200);self.assertTrue(page['freshness']['update_failed'])
        self.assertEqual(page['rights']['rights_status'],'UNVERIFIED')
        self.assertEqual(service.request('GET','/api/provider/stocks/000001')[0],503)

    def test_corrupted_full_plan_denominator_is_rejected(self):
        import json,sqlite3
        from contextlib import closing
        from data.byod import ByodError
        store=self.bounded();store.initialize();store.begin_new(1,describe(self.cfg).digest)
        self.fill(store,1);store.publish(1)
        with closing(sqlite3.connect(store.path)) as con:
            value=json.loads(con.execute('SELECT payload FROM provider_state').fetchone()[0])
            value['bounded']['plans'][0]['outcomes']['planned']=1
            con.execute('UPDATE provider_state SET payload=?',(json.dumps(value),));con.commit()
        with self.assertRaises(ByodError):store.read()

    def test_invalid_one_receipt_settles_failure_and_keeps_other_jobs(self):
        store=self.bounded();store.initialize();store.begin_new(1,describe(self.cfg).digest)
        token=store.open_session(1);r=store.reserve(1,token)
        result=store.complete(1,r.token,self.generation.entities[1].segments[0])
        self.assertNotEqual(result.state,'FAILED')
        self.assertIsNotNone(store.reserve(1,token))

    def test_new_stale_cutoff_retains_receipt_without_poisoning_partial_publication(self):
        from test_byod_provider_update import synthetic
        from data.byod.baostock_adapter import BaoStockAdapter
        store=self.bounded();store.initialize();store.begin_new(1,describe(self.cfg).digest)
        token=store.open_session(1);r=store.reserve(1,token)
        raw=synthetic(r.request);raw['rows']=raw['rows'][:-1]
        receipt=BaoStockAdapter().convert(raw,dataset_id='invented-stale',source_id='baostock',policy=self.cfg.policy)
        store.complete(1,r.token,receipt)
        for _ in range(5):
            r=store.reserve(1,token);store.complete(1,r.token,self.receipts()[r.job_id])
        result=store.publish(1)
        self.assertTrue(hasattr(result,'publication'),'Stale entity poisoned entire publication')
        self.assertEqual(result.run.state,'PARTIAL')
        outcome=store.management_summary(1)['outcomes']
        self.assertEqual(outcome['short'],1);self.assertEqual(outcome['failed'],0)
        self.assertEqual(outcome['jobs'][0]['actual_cutoff'],'2026-01-24')
        self.assertEqual(outcome['jobs'][0]['state'],'SHORT')
        self.assertTrue(result.publication.generation.complete)
        self.assertEqual(len(result.publication.generation.entities),2)

    def test_incomplete_transaction_preserves_prior_publication(self):
        store=PublicationRunStore(self.cfg,clock=lambda:self.now)
        store.initialize();store.begin_new(1,describe(self.cfg).digest);self.fill(store,1);store.publish(1)
        prior=store.read().publication
        store=self.bounded()
        from data.byod.provider_config import Symbol
        self.cfg=replace(self.cfg,symbols=self.cfg.symbols+(Symbol('sz.000004','Invented 000004','STOCK'),))
        store=self.bounded();store.begin_new(2,describe(self.cfg).digest)
        from data.byod import ByodError
        with self.assertRaises(ByodError):store.publish(2)
        self.assertEqual(store.read().publication,prior)

    def test_deferred_partial_recovery_keeps_success_receipt_and_original_attempts(self):
        store=self.bounded();store.initialize();store.begin_new(1,describe(self.cfg).digest)
        token=store.open_session(1);r=store.reserve(1,token)
        store.complete(1,r.token,self.receipts()[r.job_id])
        self.assertTrue(hasattr(store,'defer_remaining'), 'Budget-deferred jobs cannot yet settle or recover')
        store.defer_remaining(1);first=store.publish(1)
        self.assertEqual(first.run.state,'PARTIAL')
        self.assertEqual(store.management_summary(1)['outcomes']['deferred'],5)
        store.reopen_partial(1)
        self.fill(store,1);second=store.publish(1)
        self.assertEqual(second.run.state,'PUBLISHED')
        self.assertEqual(second.run.attempts,6)
        self.assertEqual(second.publication.generation.entities[0].segments,first.publication.generation.entities[0].segments)

    def test_partial_resume_without_allowance_does_not_republish(self):
        import test_byod_provider_recovery as recovery
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,file_hash
        from data.byod.provider_publication import canonical,digest
        from data.byod.provider_config import Symbol
        from data.byod.provider_update import execute
        case=recovery.RecoveryTests();case.setUp();self.addCleanup(case.doCleanups)
        case.publication();manifest=case.checkpoint()
        cfg=replace(case.cfg,symbols=case.cfg.symbols+(Symbol('sz.000004','Invented 4','STOCK'),),
            budget=dict(goal_id='synthetic',ledger_path=str(case.cfg.data_root/'calls.db'),cutoff=case.cfg.end_date))
        CallBudget(cfg.budget).enroll()
        source=case.root/'synthetic.py';source.write_text('# invented\n')
        baseline=prepare(cfg,case.backup,digest(manifest),[source],'one',clock=lambda:case.now)
        path=case.root/'baseline.json';path.write_text(canonical(baseline))
        options=dict(sequence=2,budget_event='one',baseline=dict(path=str(path),sha256=file_hash(path)),
            call_ceiling=1,clock=lambda:case.now,sleep=lambda _:None,
            transport=lambda _:self.fail('No allowance must not enter transport'))
        first=execute(lambda:cfg,'update',**options)
        self.assertEqual(first['state'],'PARTIAL')
        store=PublicationRunStore(cfg,clock=lambda:case.now);before=store.path.read_bytes()
        second=execute(lambda:cfg,'resume',**options)
        self.assertEqual(second['state'],'PARTIAL');self.assertEqual(second['invocation_attempts'],0)
        self.assertEqual(store.path.read_bytes(),before,'No-allowance resume republished unchanged subset')

    def test_same_consumed_task_resumes_twenty_jobs_without_recollecting_successes(self):
        import json
        import test_byod_provider_recovery as recovery
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,file_hash
        from data.byod.provider_publication import config_value,canonical,digest
        from data.byod.provider_config import Symbol
        from data.byod.provider_update_task import run_task
        from test_byod_provider_update import synthetic
        case=recovery.RecoveryTests();case.setUp();self.addCleanup(case.doCleanups)
        case.publication();manifest=case.checkpoint()
        self.cfg=replace(case.cfg,symbols=case.cfg.symbols+tuple(Symbol(f'sz.{i:06d}',f'Invented {i:06d}','STOCK') for i in range(4,24)),
            budget=dict(goal_id='synthetic',ledger_path=str(case.cfg.data_root/'calls.db'),cutoff=case.cfg.end_date))
        CallBudget(self.cfg.budget).enroll()
        source=case.root/'synthetic.py';source.write_text('# invented\n')
        baseline=prepare(self.cfg,case.backup,digest(manifest),[source],'bounded-one',clock=lambda:case.now)
        baseline_path=case.root/'baseline.json';baseline_path.write_text(canonical(baseline))
        config=case.root/'expanded.json';config.write_text(canonical(config_value(self.cfg)))
        task=case.root/'bounded-task.json'
        task.write_text(canonical(dict(schema_version='provider-update-task.v1',enabled=True,event_id='bounded-one',
            collection_config=str(config),target_digest=describe(self.cfg).digest,command='update',sequence=2,
            not_before='2026-06-30T23:59:00Z',expires_at='2026-07-01T00:10:00Z',state_directory=str(case.events),protected_paths=[],
            baseline=dict(path=str(baseline_path),sha256=file_hash(baseline_path)),call_ceiling=268)))
        calls=[]
        def transport(job):
            self.assertEqual(job['budget_sequence'],2)
            registered=CallBudget(self.cfg.budget).event_status(job['budget_event'])
            self.assertEqual(registered['identity'],digest(dict(sequence=job['budget_sequence'],
                target=describe(self.cfg).digest,baseline=job['baseline'])))
            calls.append(job['symbol']);return synthetic(job)
        from data.byod import ByodError
        try:first=run_task(task,clock=lambda:case.now,transport=transport,sleep=lambda _:None)
        except ByodError as exc:self.fail('Bounded task envelope not accepted: '+exc.reason)
        self.assertEqual(first['run_state'],'PENDING_RESUME_REQUIRED')
        self.assertEqual(len(calls),16)
        replay=run_task(task,clock=lambda:case.now,transport=transport,sleep=lambda _:None)
        self.assertEqual(replay['state'],'ALREADY_DISPATCHED')
        second=run_task(task,'resume-consumed',clock=lambda:case.now,transport=transport,sleep=lambda _:None)
        self.assertEqual(second['run_state'],'PUBLISHED')
        self.assertEqual(len(calls),20);self.assertEqual(len(set(calls)),20)
        self.assertEqual(CallBudget(self.cfg.budget).summary()['events'],1)
