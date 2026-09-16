"""Isolated cache contracts; no default application database imports."""
import importlib
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from test_byod_adapters import csv_file, manifest, row


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.protected = self.root / 'protected.db'
        self.protected.write_bytes(b'protected synthetic sentinel')
        self.source = csv_file(self.root / 'input.csv', [row()])
        self.local = self.root / 'local'
        self.local.mkdir()
        self.dest = self.local / 'cache.db'
        try:
            self.api = importlib.import_module('data.byod')
        except ModuleNotFoundError:
            self.fail('D1 isolated store functionality is missing: data.byod')

    def dataset(self):
        return self.api.CSVAdapter().read(self.source, manifest(), protected_paths=(self.protected,))

    def store(self, destination=None):
        return self.api.ByodStore(self.local, destination or self.dest, protected_paths=(self.protected,))

    def test_roundtrip_and_idempotence(self):
        data = self.dataset()
        store = self.store()
        self.assertEqual(store.replace(data, source=self.source), 1)
        self.assertEqual(store.load(), data)
        self.assertEqual(store.replace(self.dataset(), source=self.source), 1)
        self.assertEqual(store.load().imported_at, data.imported_at)
        csv_file(self.source, [row(close='12')])
        self.assertEqual(store.replace(self.dataset(), source=self.source), 2)

    def test_failed_second_import_and_empty_preserve_old_dataset(self):
        store = self.store()
        old = self.dataset()
        store.replace(old, source=self.source)
        csv_file(self.source, [row(close='NaN')])
        with self.assertRaises(self.api.ByodError):
            store.replace(self.dataset(), source=self.source)
        self.assertEqual(store.load(), old)
        csv_file(self.source, [])
        self.assertEqual(store.replace(self.dataset(), source=self.source), 1)
        self.assertEqual(store.load(), old)

    def test_transaction_failure_rolls_back(self):
        from unittest.mock import patch
        store = self.store()
        old = self.dataset()
        store.replace(old, source=self.source)
        csv_file(self.source, [row(close='12')])
        changed = self.dataset()
        with patch.object(self.api.store, 'encode_dataset', side_effect=ValueError('forced failure')):
            with self.assertRaises(self.api.ByodError):
                store.replace(changed, source=self.source)
        self.assertEqual(store.load(), old)

    def test_source_identity_rechecked_before_publish(self):
        data = self.dataset()
        self.source.write_text('changed private input', encoding='utf-8')
        with self.assertRaises(self.api.ByodError):
            self.store().replace(data, source=self.source)
        self.assertFalse(self.dest.exists())

    def test_failure_after_insert_rolls_back_dataset_and_version(self):
        from unittest.mock import patch
        store = self.store()
        old = self.dataset()
        store.replace(old, source=self.source)
        csv_file(self.source, [row(close='12')])
        data = self.dataset()
        original = self.api.store.source_receipt
        calls = 0
        def changed_after_write(*args, **kwargs):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise self.api.ByodError('SOURCE_CHANGED')
            return original(*args, **kwargs)
        with patch.object(self.api.store, 'source_receipt', side_effect=changed_after_write):
            with self.assertRaises(self.api.ByodError):
                store.replace(data, source=self.source)
        self.assertEqual(calls, 2)
        self.assertEqual(store.load(), old)
        self.assertEqual(store.replace(data, source=self.source), 2)

    def test_forged_dataset_and_invalid_owned_schema_rejected(self):
        from dataclasses import replace
        data = self.dataset()
        with self.assertRaises(self.api.ByodError):
            self.store().replace(replace(data, points=(replace(data.points[0], close=-1),)), source=self.source)
        self.store().replace(data, source=self.source)
        with closing(sqlite3.connect(self.dest)) as con:
            con.execute('CREATE TABLE extra (id INTEGER)')
            con.commit()
        before = self.dest.read_bytes()
        with self.assertRaises(self.api.ByodError):
            self.store().replace(data, source=self.source)
        self.assertEqual(before, self.dest.read_bytes())

    def test_normalized_scalars_cannot_be_numeric_strings_even_with_matching_digest(self):
        from dataclasses import replace
        from data.byod.validation import content_digest
        data = self.dataset()
        points = (replace(data.points[0], open='10'),)
        forged = replace(data, points=points, content_digest=content_digest(data.manifest, points))
        with self.assertRaises(self.api.ByodError):
            self.store().replace(forged, source=self.source)

    def test_sqlite_like_prefix_extra_table_is_not_internal(self):
        store = self.store()
        store.replace(self.dataset(), source=self.source)
        with closing(sqlite3.connect(self.dest)) as con:
            con.execute('CREATE TABLE sqliteXextra(value INTEGER)')
            con.commit()
        before = self.dest.read_bytes()
        with self.assertRaises(self.api.ByodError):
            store.load()
        with self.assertRaises(self.api.ByodError):
            store.replace(self.dataset(), source=self.source)
        self.assertEqual(self.dest.read_bytes(), before)

    def test_sqlite_like_prefix_trigger_is_not_internal(self):
        store = self.store()
        store.replace(self.dataset(), source=self.source)
        with closing(sqlite3.connect(self.dest)) as con:
            con.execute('CREATE TRIGGER sqliteXtrigger AFTER UPDATE ON byod_cache BEGIN SELECT 1; END')
            con.commit()
        before = self.dest.read_bytes()
        with self.assertRaises(self.api.ByodError):
            store.load()
        with self.assertRaises(self.api.ByodError):
            store.replace(self.dataset(), source=self.source)
        self.assertEqual(self.dest.read_bytes(), before)

    def test_source_destination_and_protected_denied(self):
        data = self.dataset()
        for destination in (self.source, self.protected):
            with self.assertRaises(self.api.ByodError):
                self.api.ByodStore(self.root, destination, protected_paths=(self.protected,)).replace(data, source=self.source)
        self.assertEqual(self.protected.read_bytes(), b'protected synthetic sentinel')

    def test_outside_root_traversal_and_unrelated_database(self):
        for destination in (self.root / 'outside.db', self.local / '..' / 'escape.db'):
            with self.assertRaises(self.api.ByodError):
                self.store(destination).replace(self.dataset(), source=self.source)
        with closing(sqlite3.connect(self.dest)) as con:
            con.execute('CREATE TABLE unrelated (id INTEGER)')
            con.commit()
        before = self.dest.read_bytes()
        with self.assertRaises(self.api.ByodError):
            self.store().replace(self.dataset(), source=self.source)
        self.assertEqual(self.dest.read_bytes(), before)

    def test_destination_hardlinks(self):
        alias = self.local / 'alias.db'
        os.link(self.protected, alias)
        with self.assertRaises(self.api.ByodError):
            self.store(alias).replace(self.dataset(), source=self.source)

    def test_destination_symlink_escape(self):
        link = self.local / 'escape'
        try:
            link.symlink_to(self.root, target_is_directory=True)
        except OSError as error:
            if getattr(error, 'winerror', None) == 1314:
                self.skipTest('Windows symlink privilege is unavailable (1314)')
            raise
        with self.assertRaises(self.api.ByodError):
            self.store(link / 'out.db').replace(self.dataset(), source=self.source)

    def test_protected_paths_and_local_root_are_required(self):
        with self.assertRaises((TypeError, self.api.ByodError)):
            self.api.ByodStore(self.local, self.dest)
        with self.assertRaises(self.api.ByodError):
            self.api.ByodStore(self.local, self.dest, protected_paths=())
