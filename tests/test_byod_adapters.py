"""D1 contracts: all inputs are invented and live only in temporary directories."""
import csv
from contextlib import closing
import hashlib
import importlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest


HEADERS = ('kind', 'entity_id', 'date', 'open', 'high', 'low', 'close',
           'volume', 'amount', 'turnover_rate', 'level', 'adjustment')


def manifest(**changes):
    result = dict(schema_version='byod.v1', dataset_id='synthetic-test',
                  source_id='invented', source_name='Synthetic schema test',
                  source_kind='SYNTHETIC', local_use_attested=False,
                  redistribution='NOT_AUTHORIZED', as_of='2026-01-03',
                  updated_at='2026-01-03T12:00:00+00:00', source_updated_at=None,
                  adjustment='RAW', adjustment_vintage='2026-01-03T12:00:00+00:00',
                  price_currency='CNY', volume_unit='LOT_100', amount_unit='CNY_10K',
                  turnover_unit='FRACTION', entities=[
                      dict(code='000001', name='Invented stock', kind='STOCK'),
                      dict(code='DEMO_THEME', name='Invented research index', kind='RESEARCH_THEME'),
                      dict(code='DEMO_MARKET', name='Invented benchmark', kind='MARKET_BENCHMARK')])
    result.update(changes)
    return result


def row(**changes):
    result = dict(zip(HEADERS, ('STOCK', '000001', '2026-01-02', '10', '12', '9', '11',
                               '2', '3', '0.02', '', 'RAW')))
    result.update(changes)
    return result


def csv_file(path, rows):
    with path.open('w', newline='', encoding='utf-8') as stream:
        writer = csv.DictWriter(stream, fieldnames=HEADERS)
        writer.writeheader()
        writer.writerows(rows)
    return path


def sqlite_file(path, rows):
    with closing(sqlite3.connect(path)) as con:
        con.execute('CREATE TABLE observations (' + ','.join(h + ' TEXT' for h in HEADERS) + ')')
        con.executemany('INSERT INTO observations VALUES (' + ','.join('?' for _ in HEADERS) + ')',
                        [tuple(r[h] for h in HEADERS) for r in rows])
        con.commit()
    return path


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.protected = self.root / 'protected-sentinel.db'
        self.protected.write_bytes(b'untouchable synthetic sentinel')
        self.before = self.protected.read_bytes()
        try:
            self.api = importlib.import_module('data.byod')
        except ModuleNotFoundError:
            self.fail('D1 adapter functionality is missing: data.byod')

    def read(self, rows=None, metadata=None, **kwargs):
        path = csv_file(self.root / 'sample.csv', [row()] if rows is None else rows)
        return self.api.CSVAdapter().read(path, metadata or manifest(),
                                          protected_paths=(self.protected,), **kwargs)

    def rejects(self, rows=None, metadata=None, reason=None, **kwargs):
        with self.assertRaises(self.api.ByodError) as error:
            self.read(rows, metadata, **kwargs)
        if reason:
            self.assertEqual(error.exception.reason, reason)
        self.assertLess(len(str(error.exception)), 180)
        self.assertNotIn(str(self.root), str(error.exception))

    def test_csv_sqlite_equivalence_and_leading_zero(self):
        rows = [row(date='2026-01-03'), row()]
        a = self.read(rows)
        path = sqlite_file(self.root / 'snapshot #% encoded.db', rows)
        before = path.read_bytes()
        b = self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
            path, manifest(), protected_paths=(self.protected,))
        self.assertEqual(a.content_digest, b.content_digest)
        self.assertEqual(a.points[0].code, '000001')
        self.assertEqual([p.date for p in a.points], ['2026-01-02', '2026-01-03'])
        self.assertEqual(path.read_bytes(), before)
        self.assertFalse(any(Path(str(path) + s).exists() for s in ('-wal', '-shm', '-journal')))

    def test_units_nulls_zero_and_immutable(self):
        data = self.read([row(), row(date='2026-01-03', volume='', amount='0', turnover_rate='')])
        first, second = data.points
        self.assertEqual((first.volume, first.amount, first.turnover_rate), (200, 30000, 2))
        self.assertEqual((second.volume, second.amount, second.turnover_rate), (None, 0, None))
        with self.assertRaises((AttributeError, TypeError)):
            first.close = 20
        self.assertEqual(data.capability.state, 'PROTOTYPE')
        self.assertIsNone(data.manifest.source_updated_at)
        self.assertTrue(data.imported_at.endswith('+00:00'))
        self.assertEqual(data.adapter_version, 'csv.v1')
        self.assertEqual(first.row_locator, 'csv:2')

    def test_theme_and_market_are_levels_not_strength(self):
        rows = [row(kind=k, entity_id=i, open='', high='', low='', close='', volume='',
                    amount='', turnover_rate='', adjustment='', level='100')
                for k, i in [('RESEARCH_THEME', 'DEMO_THEME'), ('MARKET_BENCHMARK', 'DEMO_MARKET')]]
        data = self.read(rows)
        self.assertEqual([p.level for p in data.points], [100, 100])
        self.rejects([dict(rows[0], close='10')])

    def test_strict_dates_duplicates_future_entities(self):
        for change in ({'date': '2026-1-02'}, {'date': '2026-02-30'}, {'date': '2026-01-04'},
                       {'entity_id': 'UNKNOWN'}, {'adjustment': 'FORWARD'}):
            with self.subTest(change=change):
                self.rejects([row(**change)])
        self.rejects([row(), row()], reason='DUPLICATE')

    def test_invalid_numeric_and_ohlc(self):
        for field, value in [('close', 'NaN'), ('open', 'inf'), ('low', '0'), ('volume', '-1'),
                             ('amount', '1e309'), ('high', '8'), ('close', 'true'),
                             ('turnover_rate', '-0.1'), ('volume', '1e308')]:
            with self.subTest(field=field, value=value):
                self.rejects([row(**{field: value})])

    def test_attestation_manifest_units_and_dates(self):
        for changes in ({'source_kind': 'LOCAL_BYOD'}, {'local_use_attested': 1},
                        {'price_currency': 'USD'}, {'volume_unit': 'UNKNOWN'},
                        {'adjustment': 'UNKNOWN'}, {'redistribution': 'AUTHORIZED'},
                        {'updated_at': '2026-01-03T12:00:00'}, {'as_of': '20260103'},
                        {'source_updated_at': 'not-a-timestamp'}):
            with self.subTest(changes=changes):
                self.rejects(metadata=manifest(**changes))
        data = self.read(metadata=manifest(source_kind='LOCAL_BYOD', local_use_attested=True))
        self.assertEqual(data.capability.state, 'REAL')
        self.assertIn('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION', data.capability.reasons)

    def test_empty_is_not_connected(self):
        data = self.read([])
        self.assertEqual(data.capability.state, 'NOT_CONNECTED')
        self.assertEqual(data.capability.observed_count, 0)
        self.assertIsNone(data.capability.start_date)

    def test_public_example_is_explicitly_synthetic(self):
        example = Path('tests/fixtures/byod/synthetic-schema-example.csv')
        metadata = json.loads(example.with_suffix('.manifest.json').read_text())
        data = self.api.CSVAdapter().read(example, metadata, protected_paths=(self.protected,))
        self.assertEqual(data.capability.state, 'PROTOTYPE')
        self.assertEqual(len(data.points), 3)
        self.assertTrue(all(p.entity_id.startswith('DEMO_') for p in data.points))

    def test_missing_file_not_created_and_protected_input(self):
        missing = self.root / 'absent.db'
        with self.assertRaises(self.api.ByodError):
            self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
                missing, manifest(), protected_paths=(self.protected,))
        self.assertFalse(missing.exists())
        with self.assertRaises(self.api.ByodError):
            self.api.CSVAdapter().read(self.protected, manifest(), protected_paths=(self.protected,))
        self.assertEqual(self.protected.read_bytes(), self.before)

    def test_hardlink_protected_input(self):
        alias = self.root / 'hard'
        os.link(self.protected, alias)
        with self.assertRaises(self.api.ByodError):
            self.api.CSVAdapter().read(alias, manifest(), protected_paths=(self.protected,))

    def test_symlink_protected_input(self):
        alias = self.root / 'sym'
        try:
            os.symlink(self.protected, alias)
        except OSError as error:
            if getattr(error, 'winerror', None) == 1314:
                self.skipTest('Windows symlink privilege is unavailable (1314)')
            raise
        with self.assertRaises(self.api.ByodError):
            self.api.CSVAdapter().read(alias, manifest(), protected_paths=(self.protected,))

    def test_sql_identifiers_views_and_sidecars(self):
        path = sqlite_file(self.root / 'source.db', [row()])
        with closing(sqlite3.connect(path)) as con:
            con.execute('CREATE VIEW disguised AS SELECT * FROM observations')
            con.commit()
        for table in ['observations; DROP TABLE observations', 'disguised']:
            with self.assertRaises(self.api.ByodError):
                self.api.SQLiteAdapter(table, dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
                    path, manifest(), protected_paths=(self.protected,))
        for suffix in ('-wal', '-shm', '-journal'):
            sidecar = Path(str(path) + suffix)
            sidecar.touch()
            with self.assertRaises(self.api.ByodError):
                self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
                    path, manifest(), protected_paths=(self.protected,))
            sidecar.unlink()

    def test_wal_header_closed_snapshot_creates_no_sidecars(self):
        path = sqlite_file(self.root / 'wal.db', [row()])
        con = sqlite3.connect(path)
        con.execute('PRAGMA journal_mode=WAL')
        con.close()
        before = path.read_bytes()
        self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
            path, manifest(), protected_paths=(self.protected,))
        self.assertEqual(path.read_bytes(), before)
        self.assertFalse(any(Path(str(path) + s).exists() for s in ('-wal', '-shm', '-journal')))

    def test_shared_resource_limits(self):
        for limits, rows in [(self.api.Limits(max_rows=1), [row(), row(date='2026-01-03')]),
                             (self.api.Limits(max_bytes=10), [row()]),
                             (self.api.Limits(max_cell_chars=5), [row()]),
                             (self.api.Limits(max_columns=10), [row()])]:
            with self.subTest(limits=limits):
                self.rejects(rows, limits=limits)

    def test_source_change_during_read_rejected(self):
        from unittest.mock import patch
        path = csv_file(self.root / 'mutating.csv', [row()])
        original = self.api.adapters.normalize_rows
        def mutate(*args, **kwargs):
            result = original(*args, **kwargs)
            path.write_bytes(path.read_bytes() + b'\n')
            return result
        with patch.object(self.api.adapters, 'normalize_rows', side_effect=mutate):
            with self.assertRaises(self.api.ByodError) as error:
                self.api.CSVAdapter().read(path, manifest(), protected_paths=(self.protected,))
        self.assertEqual(error.exception.reason, 'SOURCE_CHANGED')

    def test_boolean_numbers_are_not_coerced_by_shared_validation(self):
        data = self.read()
        with self.assertRaises(self.api.ByodError):
            self.api.adapters.normalize_rows([row(close=True)], manifest(), 'sqlite.v1', data.source_receipt)

    def test_extreme_decimal_exponent_is_bounded_rejection(self):
        self.rejects([row(volume='1e999999999')], reason='INVALID_NUMBER')

    def test_sqlite_shared_limits_and_invalid_values_leave_source_unchanged(self):
        for index, (limits, rows) in enumerate([
                (self.api.Limits(max_rows=1), [row(), row(date='2026-01-03')]),
                (self.api.Limits(max_bytes=10), [row()]),
                (self.api.Limits(max_cell_chars=5), [row()]),
                (self.api.Limits(max_columns=10), [row()]),
                (self.api.Limits(), [row(close='NaN')])]):
            path = sqlite_file(self.root / f'limits-{index}.db', rows)
            before = path.read_bytes()
            with self.assertRaises(self.api.ByodError):
                self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
                    path, manifest(), protected_paths=(self.protected,), limits=limits)
            self.assertEqual(path.read_bytes(), before)
            path.unlink()  # Windows proves error-path connection/cursor closure.

    def test_sqlite_column_injection_virtual_table_and_live_optout_rejected(self):
        mapping = dict(zip(HEADERS, HEADERS))
        mapping['close'] = 'close); ATTACH DATABASE other'
        with self.assertRaises(self.api.ByodError):
            self.api.SQLiteAdapter('observations', mapping, static_snapshot=True)
        with self.assertRaises(self.api.ByodError):
            self.api.SQLiteAdapter('observations', dict(zip(HEADERS, HEADERS)), static_snapshot=False)
        path = sqlite_file(self.root / 'virtual.db', [row()])
        with closing(sqlite3.connect(path)) as con:
            con.execute('CREATE VIRTUAL TABLE search USING fts5(content)')
            con.commit()
        with self.assertRaises(self.api.ByodError):
            self.api.SQLiteAdapter('search', dict(zip(HEADERS, HEADERS)), static_snapshot=True).read(
                path, manifest(), protected_paths=(self.protected,))

    def test_receipt_and_manifest_have_no_private_path(self):
        from dataclasses import asdict
        payload = json.dumps(asdict(self.read()))
        self.assertNotIn(str(self.root), payload)
        self.assertNotIn('sample.csv', payload)

    def test_protected_policy_required_and_remote_paths_rejected(self):
        for path in ['https://example.invalid/private.csv', '//remote/share/input.csv']:
            with self.assertRaises(self.api.ByodError):
                self.api.CSVAdapter().read(path, manifest(), protected_paths=(self.protected,))
        with self.assertRaises(self.api.ByodError):
            self.api.CSVAdapter().read(self.root / 'x.csv', manifest(), protected_paths=())

    def test_import_is_candidate_and_has_no_app_network_database_side_effects(self):
        script = """import sys, socket, sqlite3
socket.create_connection=lambda *a,**k: (_ for _ in ()).throw(AssertionError('network'))
sqlite3.connect=lambda *a,**k: (_ for _ in ()).throw(AssertionError('database'))
import data.byod
assert not any(x in sys.modules for x in ('database.db','config','data.fetcher','api.app'))
print(data.byod.__file__)
"""
        output = subprocess.check_output([sys.executable, '-c', script], text=True)
        self.assertEqual(Path(output.strip()).resolve(), Path(self.api.__file__).resolve())
        self.assertTrue(Path(self.api.__file__).resolve().is_relative_to(Path.cwd().resolve()))
