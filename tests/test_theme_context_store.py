"""SQLite tests exclusively use invented metadata in TemporaryDirectory."""
import copy
import importlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from test_theme_context_events import REGISTRY, raw


class StoreTests(unittest.TestCase):
    def setUp(self):
        try:
            self.core = importlib.import_module('data.theme_context.events')
            self.Store = importlib.import_module('data.theme_context.store').EventStore
        except ModuleNotFoundError:
            self.fail('Theme Context immutable store behavior has not been implemented')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'events.sqlite'
        self.store = self.Store(self.path, source_registry=REGISTRY)

    def event(self, **changes):
        return self.core.normalize_event(raw(**changes), REGISTRY)

    def test_inert_explicit_initialize_and_readonly(self):
        self.assertFalse(self.path.exists())
        ro = self.Store(self.path, source_registry=REGISTRY, readonly=True)
        for action in (ro.read, ro.initialize, lambda: ro.ingest([]), self.store.read):
            with self.assertRaises(ValueError):
                action()
        self.assertFalse(self.path.exists())
        self.store.initialize()
        self.assertEqual([], ro.read())
        before = self.path.read_bytes()
        ro.read()
        self.assertEqual(before, self.path.read_bytes())

    def test_idempotence_and_conflict_atomicity(self):
        self.store.initialize()
        old = self.event()
        self.assertEqual(dict(inserted=1, duplicate=0, failed=0), self.store.ingest([old]))
        repeat = self.event(retrievedAt='2026-09-12T10:00:00Z')
        self.assertEqual(dict(inserted=0, duplicate=1, failed=0), self.store.ingest([repeat]))
        self.assertEqual([old], self.store.read())
        bad = copy.deepcopy(old)
        bad['originalTitle'] = 'Changed under same ID'
        new = self.event(eventKey='another')
        with self.assertRaises(ValueError):
            self.store.ingest([new, bad])
        self.assertEqual([old], self.store.read())

    def test_revision_history_retained(self):
        self.store.initialize()
        old = self.event()
        revision = self.event(publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00', supersedes=old['recordId'], originalTitle='Revised fact')
        self.store.ingest([revision, old])
        records = self.store.read()
        self.assertEqual(2, len(records))
        for day, expected in [('2026-09-01', old), ('2026-09-05', revision), ('2026-09-09', revision)]:
            self.assertEqual(expected, self.core.select_as_of(records, day, source_registry=REGISTRY)[0]['primary'])

    def test_invalid_chains_rollback(self):
        self.store.initialize()
        old = self.event()
        self.store.ingest([old])
        for changes in ({'supersedes': 'f'*64}, {'supersedes': old['recordId']}, {'supersedes': old['recordId'], 'eventKey': 'unrelated'}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.store.ingest([self.event(**changes)])
            self.assertEqual([old], self.store.read())
        first = self.event(supersedes=old['recordId'], publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00')
        branch = self.event(supersedes=old['recordId'], publishedAt='2026-09-06', knownAt='2026-09-06T23:59:59.999999+08:00')
        with self.assertRaises(ValueError):
            self.store.ingest([first, branch])
        self.assertEqual([old], self.store.read())

    def test_corruption_fails_closed(self):
        self.store.initialize()
        self.store.ingest([self.event()])
        with sqlite3.connect(self.path) as con:
            con.execute("UPDATE events SET payload=?", ('{}',))
        con.close()
        with self.assertRaises(ValueError):
            self.store.read()
        with self.assertRaises(ValueError):
            self.store.ingest([self.event(eventKey='new')])

    def test_policy_rechecked_on_read(self):
        self.store.initialize()
        self.store.ingest([self.event()])
        revoked = copy.deepcopy(REGISTRY)
        revoked['official']['rightsStatus'] = 'PROHIBITED'
        with self.assertRaises(ValueError):
            self.Store(self.path, source_registry=revoked, readonly=True).read()

    def test_cross_source_revision_and_forged_cycle_rejected(self):
        self.store.initialize()
        old = self.event()
        self.store.ingest([old])
        foreign = self.core.normalize_event(raw('press', supersedes=old['recordId'], publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00'), REGISTRY)
        with self.assertRaises(ValueError):
            self.store.ingest([foreign])
        cycle = copy.deepcopy(old)
        cycle['supersedes'] = old['recordId']
        with self.assertRaises(ValueError):
            self.store.ingest([cycle])
        self.assertEqual([old], self.store.read())

    def test_unlinked_same_time_revision_and_no_registry_rejected(self):
        self.store.initialize()
        old = self.event()
        self.store.ingest([old])
        with self.assertRaises(ValueError):
            self.store.ingest([self.event(originalTitle='Same time changed assertion')])
        with self.assertRaises(ValueError):
            self.Store(self.path, readonly=True).read()
        self.assertEqual([old], self.store.read())

    def test_capacity_full_batch_replay_preserves_original_retrieval(self):
        self.store.initialize()
        records = [self.event(eventKey=f'synthetic-{i}') for i in range(5001)]
        self.assertEqual(5001, self.store.ingest(records)['inserted'])
        repeated = copy.deepcopy(records)
        for record in repeated:
            record['retrievedAt'] = '2026-09-12T10:00:00+08:00'
        self.assertEqual(dict(inserted=0, duplicate=5001, failed=0), self.store.ingest(repeated))
        self.assertEqual(records, self.store.read())

    def test_capacity_single_duplicate_and_unique_overflow_atomicity(self):
        self.store.initialize()
        records = [self.event(eventKey=f'synthetic-{i}') for i in range(10000)]
        self.assertEqual(10000, self.store.ingest(records)['inserted'])
        self.assertEqual(dict(inserted=0, duplicate=1, failed=0), self.store.ingest([records[0]]))
        before = self.path.read_bytes()
        with self.assertRaises(ValueError):
            self.store.ingest([self.event(eventKey='synthetic-overflow')])
        self.assertEqual(before, self.path.read_bytes())
        self.assertEqual(records, self.store.read())
        with self.assertRaises(ValueError):
            self.store.ingest([records[0]] * 10001)
        self.assertEqual(before, self.path.read_bytes())


if __name__ == '__main__':
    unittest.main()
