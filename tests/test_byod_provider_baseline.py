"""R12 baseline runs the accepted offline checkpoint on invented data only."""
import importlib
import json
from pathlib import Path
from dataclasses import replace
import unittest
import test_byod_provider_recovery as recovery
from data.byod.provider_publication import canonical, digest


class BaselineTests(unittest.TestCase):
    def setup_case(self):
        case=recovery.RecoveryTests();case.setUp();self.addCleanup(case.doCleanups)
        case.publication();case.checkpoint()
        return case

    def api(self):
        self.assertTrue((Path(__file__).parents[1]/'data/byod/provider_baseline.py').exists(), 'Mandatory snapshot/baseline gate absent')
        return importlib.import_module('data.byod.provider_baseline')

    def test_sorted_fingerprints_distinguish_values_from_provenance_and_duplicates(self):
        api=self.api();case=self.setup_case()
        first=api.records(case.generation)
        self.assertEqual(len(first['prices']),75)
        self.assertEqual(first.get('count'),75,'Persisted normalized record count required')
        self.assertEqual(api.compare(first,first),dict(added=0,modified=0,deleted=0,unchanged=75))
        second=json.loads(canonical(first));key=next(iter(second['prices']))
        second['prices'][key]='changed-observed-value'
        self.assertEqual(api.compare(first,second)['modified'],1)
        duplicate=replace(case.generation,entities=case.generation.entities+(case.generation.entities[0],))
        from data.byod import ByodError
        with self.assertRaises(ByodError):api.records(duplicate)

    def test_snapshot_source_and_current_store_identity_required(self):
        api=self.api();case=self.setup_case()
        manifest=json.loads((case.backup/'manifest.json').read_text())
        source=case.root/'synthetic-source.py';source.write_text('# invented source\n')
        from data.byod.provider_budget import CallBudget
        cfg=replace(case.cfg,budget=dict(goal_id='invented',ledger_path=str(case.cfg.data_root/'calls.db'),cutoff=case.cfg.end_date))
        CallBudget(cfg.budget).enroll()
        record=api.prepare(cfg,case.backup,digest(manifest),[source],'one',clock=lambda:case.now)
        path=case.root/'baseline.json';path.write_text(canonical(record))
        binding=dict(path=str(path),sha256=api.file_hash(path))
        self.assertEqual(api.validate(cfg,binding,'one',pre_event=True,clock=lambda:case.now)['records']['prices'],record['records']['prices'])
        source.write_text('# changed source\n')
        from data.byod import ByodError
        with self.assertRaises(ByodError):api.validate(cfg,binding,'one',pre_event=True,clock=lambda:case.now)
