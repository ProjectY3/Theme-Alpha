"""Execute the operator guide's exact snippet on invented private state only."""
from contextlib import closing
from dataclasses import replace
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from data.byod.provider_publication import config_value, describe
from data.byod.provider_run_store import PublicationRunStore
from data.byod.provider_update import execute
from data.byod.provider_update_task import run_task
from data.byod.validation import ByodError
from test_byod_provider_view import fixture
from test_byod_provider_update import synthetic


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        guide = Path(__file__).parents[1] / 'docs/data-v1-recovery.md'
        self.assertTrue(guide.exists(), 'Missing executable offline recovery guide')
        snippets = re.findall(r'```python recovery-procedure\n(.*?)\n```', guide.read_text(encoding='utf8'), re.S)
        self.assertEqual(len(snippets), 1)
        self.api = {}; exec(compile(snippets[0], str(guide), 'exec'), self.api)
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name); self.now = 1782864000.0
        self.cfg, self.generation = fixture(self.root, n=25)
        self.config = self.root/'collection.json'; self.events = self.root/'events'; self.events.mkdir()
        self.empty = self.root/'empty-events'; self.empty.mkdir(); self.tasks = []; self.calls = []
        self.write_config()
        for name in ('socket.create_connection', 'data.byod.provider_worker.acquire', 'data.byod.provider_collection.Collector.run'):
            sentinel = patch(name, side_effect=AssertionError('REAL TRANSPORT FORBIDDEN'))
            sentinel.start(); self.addCleanup(sentinel.stop)
        self.backup = self.root/'backup'; self.backup.mkdir()
        self.restored = self.root/'restored'; self.restored.mkdir()

    def write_config(self):
        self.config.write_text(json.dumps(config_value(self.cfg)), encoding='utf8')

    def transport(self, job):
        self.calls.append(job); return synthetic(job)

    def owner(self):
        return PublicationRunStore(self.cfg, clock=lambda: self.now)

    def publication(self):
        execute(lambda: self.cfg, 'init', sequence=1, transport=self.transport, sleep=lambda _: None, clock=lambda: self.now)

    def event(self, name, sequence, *, interrupted=False, failed=False):
        path = self.root/(name+'.json')
        raw = dict(schema_version='provider-update-task.v1', enabled=True, event_id=name,
                   collection_config=str(self.config), target_digest=describe(self.cfg).digest,
                   command='update', sequence=sequence, not_before='2026-06-30T23:59:00Z',
                   expires_at='2026-07-01T00:10:00Z', state_directory=str(self.events), protected_paths=[])
        path.write_text(json.dumps(raw), encoding='utf8'); self.tasks.append(path)
        def call(job):
            if interrupted: raise KeyboardInterrupt
            if failed:
                from data.byod.provider_collection import CollectionError
                raise CollectionError('SDK_ERROR')
            return self.transport(job)
        if interrupted:
            with self.assertRaises(KeyboardInterrupt): run_task(path, clock=lambda: self.now, transport=call, sleep=lambda _: None)
        else: run_task(path, clock=lambda: self.now, transport=call, sleep=lambda _: None)
        return path

    def inputs(self):
        return dict(config_file=self.config, task_files=tuple(self.tasks), event_roots=(self.events, self.empty),
                    consumed_events=tuple(self.events/(json.loads(p.read_text())['event_id']+'.json') for p in self.tasks),
                    protected=self.cfg.protected_paths, source_id='SYNTHETIC-approved-source/build')

    def capture(self):
        return self.api['inspect_installation'](**self.inputs(), now=self.now)

    def checkpoint(self):
        return self.api['checkpoint'](self.inputs(), self.backup, now=self.now)

    def restore(self, manifest):
        return self.api['restore_checkpoint'](self.backup, self.restored, manifest, now=self.now, protected=self.cfg.protected_paths)

    def test_whole_publication_and_terminal_counters_round_trip(self):
        self.publication()
        self.cfg, self.generation = fixture(self.root, n=26); self.write_config()
        self.event('SYNTHETIC-published', 2)
        before = self.owner().path.read_bytes(); manifest = self.checkpoint(); restored = self.restore(manifest)
        self.assertEqual((restored.data_root/'provider-state.db').read_bytes(), before)
        self.assertEqual(PublicationRunStore(restored, clock=lambda: self.now).read(), self.owner().read())
        self.assertEqual(manifest['state']['high_water'], 2)
        self.assertEqual(manifest['state']['publication_revision'], 2)
        self.assertGreater(manifest['state']['price_version'], 1)
        self.assertEqual(len(manifest['event_roots']), 2)
        for relative, item in manifest['files'].items():
            for root in (self.backup, self.restored):
                data = (root/relative).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
                self.assertEqual(len(data), item['bytes'])

    def test_chinese_task_marker_uses_actual_owner_digest_without_rewriting(self):
        self.cfg=replace(self.cfg,symbols=tuple(replace(s,name='合成股票'+str(i)) for i,s in enumerate(self.cfg.symbols)))
        names={s.symbol:s.name for s in self.cfg.symbols}
        self.cfg=replace(self.cfg,references=tuple(replace(r,name=names[r.symbol]) if r.symbol in names else r for r in self.cfg.references))
        self.write_config();self.publication();self.event('SYNTHETIC-chinese',1)
        marker=self.events/'SYNTHETIC-chinese.json'
        original=marker.read_bytes();config_bytes=self.config.read_bytes()
        actual=hashlib.sha256(json.dumps(config_value(self.cfg),sort_keys=True,separators=(',',':')).encode()).hexdigest()
        alternate=hashlib.sha256(json.dumps(config_value(self.cfg),ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        self.assertNotEqual(actual,alternate)
        self.assertEqual(json.loads(original)['collection_digest'],actual)
        manifest=self.checkpoint();restored=self.restore(manifest)
        self.assertEqual(marker.read_bytes(),original);self.assertEqual(self.config.read_bytes(),config_bytes)
        self.assertEqual((self.restored/'events/e000/SYNTHETIC-chinese.json').read_bytes(),original)
        self.assertEqual(PublicationRunStore(restored,clock=lambda:self.now).read(),self.owner().read())
        tampered=json.loads(original);tampered['collection_digest']=alternate
        marker.write_text(json.dumps(tampered),encoding='utf8')
        with self.assertRaises(ValueError):self.capture()
        self.assertEqual(self.config.read_bytes(),config_bytes)

    def test_live_lease_rejected_then_expired_active_bytes_and_budget_preserved(self):
        self.publication(); self.cfg, self.generation = fixture(self.root, n=26); self.write_config()
        store = self.owner(); store.begin_new(2, describe(self.cfg).digest)
        token = store.open_session(2); saved = store.reserve(2, token)
        store.complete(2, saved.token, self.generation.entities[0].segments[0])
        reserved = store.reserve(2, token)
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.assertFalse(list(self.backup.iterdir()))
        self.now += 121; before = store.path.read_bytes(); manifest = self.checkpoint(); restored = self.restore(manifest)
        self.assertEqual((restored.data_root/'provider-state.db').read_bytes(), before)
        recovered = PublicationRunStore(restored, clock=lambda: self.now)
        with self.assertRaises(ByodError): recovered.complete(2, reserved.token, self.generation.entities[1].segments[0])
        recovered.recover(2)  # Separate explicit SYNTHETIC owner action, NOT restoration.
        self.assertEqual(recovered.status(2).attempts, 2)
        self.assertEqual(recovered.status(2).successes, 1)
        session = recovered.open_session(2); retry = recovered.reserve(2, session)
        self.assertEqual(retry.job_id, reserved.job_id)
        self.assertEqual(recovered.status(2).attempts, 3)
        self.assertEqual(store.path.read_bytes(), before)

    def test_consumed_success_failure_interruption_and_rebased_identity_never_replay(self):
        self.publication(); published = self.event('SYNTHETIC-success', 1)
        self.cfg, self.generation = fixture(self.root, n=26); self.write_config()
        # Historical definitions preserve their exact original collection identity.
        old_cfg, _ = fixture(self.root, n=25)
        # Existing marker identity cannot be edited: keep original config bytes until archived.
        # Use future task definitions with separate current collection files instead.
        self.cfg = old_cfg; self.write_config()
        failed_cfg, _ = fixture(self.root, n=26); next_config = self.root/'next-collection.json'
        self.cfg = failed_cfg; self.config = next_config; self.write_config()
        self.event('SYNTHETIC-failed', 2, failed=True)
        interrupted = self.event('SYNTHETIC-interrupted', 3, interrupted=True)
        self.now += 121; manifest = self.checkpoint(); restored = self.restore(manifest)
        count = len(self.calls)
        for task in self.tasks:
            self.assertEqual(run_task(task, clock=lambda: self.now, transport=self.transport, sleep=lambda _: None)['state'], 'ALREADY_DISPATCHED')
        raw = json.loads(interrupted.read_text()); raw['state_directory'] = str(self.restored/'events/e000')
        rebased = self.root/'rebased.json'; rebased.write_text(json.dumps(raw), encoding='utf8')
        with self.assertRaises(ByodError): run_task(rebased, clock=lambda: self.now, transport=self.transport, sleep=lambda _: None)
        self.assertEqual(len(self.calls), count)
        self.assertEqual(len(manifest['tasks']), 3)

    def test_marker_directory_and_definition_omissions_rejected(self):
        self.publication(); self.event('SYNTHETIC-used', 1)
        for content in ('{', '{}'):
            extra = self.events/'unmatched.json'; extra.write_text(content)
            with self.assertRaises((ValueError, ByodError)): self.checkpoint()
            extra.unlink()
        self.tasks.clear()
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.assertFalse(list(self.backup.iterdir()))

    def test_missing_consumed_source_marker_rejected_against_declared_baseline(self):
        self.publication(); self.event('SYNTHETIC-used', 1)
        marker = self.events/'SYNTHETIC-used.json'; marker.unlink()
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.assertFalse(list(self.backup.iterdir()))

    def test_bundle_missing_added_corrupt_entries_and_directory_inventory_rejected(self):
        self.publication(); self.event('SYNTHETIC-used', 1); manifest = self.checkpoint()
        marker = self.backup/'events/e000/SYNTHETIC-used.json'; original = marker.read_bytes()
        for mutation in ('missing', 'corrupt', 'added', 'directory'):
            with self.subTest(mutation=mutation):
                if mutation == 'missing': marker.unlink()
                elif mutation == 'corrupt': marker.write_bytes(b'{')
                elif mutation == 'added': (self.backup/'extra').write_bytes(b'unknown')
                else: (self.backup/'events/e001').rmdir()
                with self.assertRaises((ValueError, ByodError)): self.restore(manifest)
                self.assertFalse(list(self.restored.iterdir()))
                if mutation in ('missing', 'corrupt'): marker.write_bytes(original)
                elif mutation == 'added': (self.backup/'extra').unlink()
                else: (self.backup/'events/e001').mkdir()

    def test_db_schema_corruption_descriptor_clock_and_sidecars_reject(self):
        self.publication(); db = self.owner().path; original = db.read_bytes()
        for sql in ('PRAGMA application_id=0', 'CREATE TABLE unrelated (x)', "UPDATE provider_state SET payload='{}'"):
            with closing(sqlite3.connect(db)) as con: con.execute(sql); con.commit()
            bad = db.read_bytes()
            with self.assertRaises((ValueError, ByodError, sqlite3.Error)): self.checkpoint()
            self.assertEqual(db.read_bytes(), bad); db.write_bytes(original)
        self.now -= 1
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.now += 1
        self.cfg = replace(self.cfg, end_date='2026-01-26'); self.write_config()
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.cfg = replace(self.cfg, end_date='2026-01-25'); self.write_config()
        for suffix in ('-journal', '-wal', '-shm'):
            sidecar = db.with_name(db.name+suffix); sidecar.write_bytes(b'SYNTHETIC')
            with self.assertRaises((ValueError, ByodError)): self.checkpoint()
            self.assertEqual(sidecar.read_bytes(), b'SYNTHETIC'); sidecar.unlink()

    def test_nonempty_nested_alias_and_hardlink_targets_reject(self):
        self.publication(); (self.backup/'occupied').write_bytes(b'keep')
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        self.assertEqual((self.backup/'occupied').read_bytes(), b'keep')
        nested = self.cfg.data_root/'nested'; nested.mkdir()
        with self.assertRaises((ValueError, ByodError)): self.api['checkpoint'](self.inputs(), nested, now=self.now)
        alias = self.root/'alias'; os.symlink(self.events, alias, target_is_directory=True)
        inputs = self.inputs(); inputs['event_roots'] = (alias, self.empty)
        with self.assertRaises((ValueError, ByodError)): self.api['inspect_installation'](**inputs, now=self.now)
        link = self.root/'hardlink'; os.link(self.owner().path, link)
        with self.assertRaises((ValueError, ByodError)): self.capture()

    def test_source_drift_partial_copy_and_no_automatic_cleanup(self):
        self.publication(); original = self.api['copy_file']; calls = []
        def fail_after_one(*args):
            if calls: raise OSError('SYNTHETIC interruption')
            calls.append(True); return original(*args)
        self.api['copy_file'] = fail_after_one
        with self.assertRaises(OSError): self.checkpoint()
        self.assertTrue(list(self.backup.iterdir())); self.assertFalse((self.backup/'manifest.json').exists())
        self.api['copy_file'] = original
        with self.assertRaises((ValueError, ByodError)): self.checkpoint()
        drift_target = self.root/'drift-target'; drift_target.mkdir(); calls.clear()
        def drift_after_one(*args):
            result = original(*args)
            if not calls:
                self.config.write_bytes(self.config.read_bytes()+b' '); calls.append(True)
            return result
        self.api['copy_file'] = drift_after_one
        with self.assertRaises((ValueError, ByodError)):
            self.api['checkpoint'](self.inputs(), drift_target, now=self.now)
        self.assertTrue(list(drift_target.iterdir()))
        self.assertFalse((drift_target/'manifest.json').exists())

    def test_known_newer_db_marker_only_unknown_and_omitted_directory_block_cutover(self):
        self.publication(); baseline, _ = self.capture(); gate = self.api['require_cutover']
        with self.assertRaises(ValueError): gate(baseline, None, custody_confirmed=False)
        gate(baseline, baseline, custody_confirmed=True)  # Operator attestation, not global machine proof.
        inputs = self.inputs(); inputs['event_roots'] = (self.events,)
        omitted, _ = self.api['inspect_installation'](**inputs, now=self.now)
        with self.assertRaises(ValueError): gate(baseline, omitted, custody_confirmed=True)
        self.event('SYNTHETIC-marker-only', 1); newer, _ = self.capture()
        self.assertEqual(baseline['files']['store/provider-state.db'], newer['files']['store/provider-state.db'])
        with self.assertRaises(ValueError): gate(baseline, newer, custody_confirmed=True)
        self.cfg, _ = fixture(self.root, n=26); self.config = self.root/'new-current.json'
        self.write_config(); self.owner().begin_new(2, describe(self.cfg).digest)
        newer_db, _ = self.capture()
        with self.assertRaises(ValueError): gate(newer, newer_db, custody_confirmed=True)
