"""Invented reference acquisition, shared budget and publication contracts."""
from dataclasses import replace
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from data.byod import ByodError
from data.byod.provider_collection import Collector, CollectionError
from data.byod.provider_config import parse_config
from test_byod_provider_collection import config_value, fake_response
from test_byod_r4_analytics import reference, POLICY


class R4ProviderTests(unittest.TestCase):
    def config(self,root,**kw):
        raw=config_value(root,references=[dict(reference_id='calendar',kind='CALENDAR',symbol='',name='',date=None)],**kw)
        try:return parse_config(raw)
        except ByodError as exc:self.fail('reference collection config missing: '+exc.reason)

    @staticmethod
    def transport(job):
        if job.get('reference_kind'):
            return reference(start=job['start'],end=job['end'])
        return fake_response(job)

    def test_reference_budget_is_shared_and_no_partial_complete(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg=self.config(Path(tmp),max_sessions=2);calls=[]
            c=Collector(cfg,transport=lambda j:(calls.append(j),self.transport(j))[1],sleep=lambda _:None)
            first=c.run('init')
            self.assertEqual(len(calls),2)
            self.assertEqual(len(first.entities),2)
            self.assertFalse(first.complete)
            self.assertEqual(first.reference_health[0].failure,'SESSION_BUDGET')
            c.config=replace(cfg,max_sessions=3);calls.clear()
            second=c.run('init')
            self.assertEqual(len(calls),1)
            self.assertTrue(second.complete)
            self.assertEqual(second.references[0].trading_dates,('2026-01-01','2026-01-02','2026-01-03'))
            self.assertEqual(c.store().read(),second)
            c.config=replace(c.config,policy=replace(c.config.policy,display_enabled=False))
            with self.assertRaises(ByodError):c.run('update')
            self.assertEqual(len(calls),1)

    def test_reference_timeout_retains_receipt_and_marks_incomplete(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg=self.config(Path(tmp));calls=[]
            c=Collector(cfg,transport=self.transport,sleep=lambda _:None);old=c.run('init')
            def failing(job):
                calls.append(job)
                if job.get('reference_kind'):raise CollectionError('WORKER_TIMEOUT',True)
                return fake_response(job)
            c.transport=failing;new=c.run('update')
            self.assertEqual(len(calls),4)
            self.assertEqual(new.references,old.references)
            self.assertFalse(new.complete)
            self.assertEqual(new.reference_health[0].failure,'WORKER_TIMEOUT')

    def test_forward_changed_early_price_full_replacement_and_one_failure_rollback(self):
        with tempfile.TemporaryDirectory() as tmp:
            try:cfg=parse_config(config_value(Path(tmp),adjustment='FORWARD',lookback_days=1))
            except ByodError as exc:self.fail('FORWARD config missing: '+exc.reason)
            calls=[];version=0
            def transport(job):
                calls.append(job)
                if version==2 and job['symbol']=='sz.000002':raise CollectionError('SDK_ERROR')
                raw=fake_response(job,days=('2026-01-01','2026-01-03'),fetched='2026-01-04T00:00:00+00:00')
                raw['adjustment']='FORWARD'
                for row in raw['rows']:row[9]='2'
                raw['rows'][0][5]=str(11+version)
                raw['rows'][0][3]=str(12+version)
                return raw
            c=Collector(cfg,transport=transport,sleep=lambda _:None);old=c.run('init')
            self.assertEqual(len(old.entities),2);self.assertEqual(len(calls),2)
            version=1;calls.clear();new=c.run('update')
            self.assertEqual(len(calls),2)
            self.assertEqual([j['start'] for j in calls],['2026-01-01']*2)
            self.assertEqual([e.points[0].close for e in new.entities],[12,12])
            self.assertEqual([len(e.segments) for e in new.entities],[1,1])
            self.assertGreater(new.price_version,old.price_version)
            before=c.store().path.read_bytes();version=2
            with self.assertRaises(ByodError):c.run('update')
            self.assertEqual(c.store().read(),new)
            self.assertEqual(c.store().path.read_bytes(),before)

    def test_reference_worker_uses_official_method_and_shared_resource_envelope(self):
        from data.byod.provider_worker import execute
        bs=types.ModuleType('baostock');common=types.ModuleType('baostock.common')
        context=types.ModuleType('baostock.common.context');constants=types.ModuleType('baostock.common.contants')
        bs.common=common;common.context=context;common.contants=constants
        constants.BAOSTOCK_SERVER_IP='public-api.baostock.com';constants.BAOSTOCK_SERVER_PORT=10030
        context.default_socket=None;calls=[]
        class Result:
            error_code='0'
            def __init__(self):
                self.fields=['calendar_date','is_trading_day'];self.data=[['2026-01-01','1']];self.i=-1
            def next(self):self.i+=1;return self.i<len(self.data)
            def get_row_data(self):return self.data[self.i]
        bs.login=lambda:Result();bs.logout=lambda:Result()
        bs.query_trade_dates=lambda **kw:(calls.append(kw),Result())[1]
        bs.query_stock_basic=lambda **kw:self.fail('Calendar must not acquire stock basics')
        stub={'baostock':bs,'baostock.common':common,'baostock.common.context':context,'baostock.common.contants':constants}
        job=self.budgeted_reference_job('CALENDAR')
        with patch.dict(sys.modules,stub),patch('importlib.metadata.version',return_value='0.9.3'),patch('socket.setdefaulttimeout') as timeout:
            result=execute(job)
        self.assertNotIn('failure',result)
        self.assertEqual(calls,[dict(start_date='2026-01-01',end_date='2026-01-01')])
        self.assertEqual(result['rows'],[['2026-01-01','1']])
        self.assertEqual(result['kind'],'CALENDAR')
        timeout.assert_called_once_with(8)
        for kind in ('CALENDAR','INDUSTRY'):
            for throws in (False,True):
                with self.subTest(kind=kind,throws=throws):
                    from unittest.mock import Mock
                    sock=Mock();context.default_socket=sock
                    bs.query_stock_industry=lambda **kw:Result()
                    def bad_logout():
                        if throws:raise OSError('invented failure')
                        result=Result();result.error_code='1';return result
                    bs.logout=bad_logout
                    with patch.dict(sys.modules,stub),patch('importlib.metadata.version',return_value='0.9.3'),patch('socket.setdefaulttimeout'):
                        result=execute(self.budgeted_reference_job(kind))
                    self.assertEqual(result.get('failure'),'SDK_ERROR')
                    sock.close.assert_called_once()

    def budgeted_reference_job(self,kind):
        # Each SDK-stub scenario owns an independent synthetic budget/baseline,
        # so logout/error scenarios cannot accidentally exhaust an earlier one.
        import re
        import time
        from data.byod.provider_update import execute as update
        from data.byod.provider_publication import canonical,digest,config_value as serialize,describe,required_jobs
        from data.byod.provider_budget import CallBudget
        from data.byod.provider_baseline import prepare,file_hash
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);root=Path(tmp.name)
        cfg=parse_config(config_value(root,end_date='2026-01-01'))
        update(lambda:cfg,'init',sequence=1,
               transport=lambda j:fake_response(j,days=('2026-01-01',)),sleep=lambda _:None)
        config_path=root/'invented-config.json';config_path.write_text(canonical(serialize(cfg)))
        events=root/'events';events.mkdir();backup=root/'backup';backup.mkdir()
        guide=Path(__file__).parents[1]/'docs/data-v1-recovery.md';api={}
        exec(re.findall(r'```python recovery-procedure\n(.*?)\n```',guide.read_text(encoding='utf8'),re.S)[0],api)
        manifest=api['checkpoint'](dict(config_file=config_path,task_files=(),event_roots=(events,),consumed_events=(),
            protected=cfg.protected_paths,source_id='SYNTHETIC-r4-reference-worker'),backup,now=time.time())
        ref=dict(reference_id='invented-reference',kind=kind,
                 symbol='sz.000001' if kind=='INDUSTRY' else '',
                 name='Invented test stock' if kind=='INDUSTRY' else '',
                 date='2026-01-01' if kind=='INDUSTRY' else None)
        cfg=parse_config(config_value(root,end_date='2026-01-01',references=[ref],
            budget=dict(goal_id='invented-r4',ledger_path=str(cfg.data_root/'calls.db'),cutoff=cfg.end_date)))
        budget=CallBudget(cfg.budget);budget.enroll()
        source=root/'invented-source.py';source.write_text('# synthetic\n')
        baseline=prepare(cfg,backup,digest(manifest),[source],'invented-reference-event')
        baseline_path=root/'baseline.json';baseline_path.write_text(canonical(baseline))
        binding=dict(path=str(baseline_path),sha256=file_hash(baseline_path))
        budget.register_event('invented-reference-event',digest(dict(sequence=2,target=describe(cfg).digest,baseline=binding)))
        job=dict(required_jobs(describe(cfg),cfg))['reference:invented-reference']
        job.update(budget=cfg.budget,budget_event='invented-reference-event',budget_sequence=2,
                   budget_config=serialize(cfg),baseline=binding)
        return job

    def test_reference_worker_without_budget_is_denied_before_sdk_import(self):
        from data.byod.provider_worker import execute
        with patch.dict(sys.modules,{'baostock':None}),patch('importlib.metadata.version') as version,patch('socket.setdefaulttimeout') as timeout:
            self.assertEqual(execute(dict(reference_kind='CALENDAR',start='2026-01-01',end='2026-01-01')),
                             {'failure':'BUDGET_REQUIRED'})
        version.assert_not_called();timeout.assert_not_called()

    def test_generation_composition_rechecks_current_policy_and_completeness(self):
        import data.byod.analytics_input as mod
        self.assertTrue(hasattr(mod,'compose_generation'),'explicit generation composition bridge required')
        with tempfile.TemporaryDirectory() as tmp:
            cfg=self.config(Path(tmp));c=Collector(cfg,transport=self.transport,sleep=lambda _:None)
            generation=c.run('init')
            bundle=mod.compose_generation(generation,policy=cfg.policy)
            self.assertEqual(len(bundle.series),2)
            with self.assertRaises(ByodError):mod.compose_generation(replace(generation,complete=False),policy=cfg.policy)
            with self.assertRaises(ByodError):mod.compose_generation(generation,policy=replace(cfg.policy,display_enabled=False))


if __name__=='__main__':unittest.main()
