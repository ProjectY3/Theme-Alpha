"""Provider store protection: invented data and private temporary files only."""
from dataclasses import replace
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from test_byod_provider_adapter import convert, response


class ProviderStoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.protected = self.root / 'deny'; self.protected.write_bytes(b'invented sentinel')
        from data.byod import ByodStore
        self.store = ByodStore(self.root, self.root / 'cache.db', protected_paths=(self.protected,))

    def test_separate_publication_roundtrip_and_units(self):
        data = convert(self)
        self.assertTrue(hasattr(self.store, 'replace_provider'), 'expected provider-specific receipt publication')
        self.assertEqual(self.store.replace_provider(data), 1)
        self.assertEqual(self.store.load(), data)
        self.assertEqual(self.store.replace_provider(convert(self)), 1)
        self.assertEqual(self.store.load().points[0].amount, 13574)

    def test_bad_or_empty_result_preserves_last_good(self):
        from data.byod import ByodError
        data = convert(self); self.store.replace_provider(data)
        before = self.store.destination.read_bytes()
        for raw in (response(rows=[]), response(error_code='error')):
            with self.assertRaises(ByodError): self.store.replace_provider(convert(self, raw))
        forged = replace(data, source_receipt=replace(data.source_receipt, content_sha256='0'*64))
        with self.assertRaises(ByodError): self.store.replace_provider(forged)
        self.assertEqual(self.store.destination.read_bytes(), before)
        self.assertEqual(self.store.load(), data)

    def test_forged_normalized_point_and_schema_rejected(self):
        from data.byod import ByodError
        from data.byod.store import decode_dataset, encode_dataset
        data = convert(self)
        for point in (replace(data.points[0], close=999), replace(data.points[0], volume='1234')):
            with self.assertRaises(ByodError): self.store.replace_provider(replace(data, points=(point,)))
        payload = json.loads(encode_dataset(data)); payload['source_receipt']['response']['extra'] = 1
        with self.assertRaises(ByodError): decode_dataset(json.dumps(payload))

    def test_unrelated_store_and_file_path_not_bypassed(self):
        from data.byod import ByodError
        data = convert(self)
        with closing(sqlite3.connect(self.store.destination)) as con:
            con.execute('CREATE TABLE unrelated(x)'); con.commit()
        before = self.store.destination.read_bytes()
        with self.assertRaises(ByodError): self.store.replace_provider(data)
        self.assertEqual(self.store.destination.read_bytes(), before)
        with self.assertRaises(ByodError): self.store.replace(data, source=self.protected)

    def test_provider_path_rejects_local_file_dataset(self):
        from data.byod import CSVAdapter, ByodError
        from test_byod_adapters import csv_file, manifest, row
        self.assertTrue(hasattr(self.store, 'replace_provider'), 'expected provider-specific publication')
        path = csv_file(self.root / 'input.csv', [row()])
        data = CSVAdapter().read(path, manifest(), protected_paths=(self.protected,))
        with self.assertRaises(ByodError): self.store.replace_provider(data)

    def test_numeric_boolean_cannot_forge_provider_point(self):
        from data.byod import ByodError
        raw = response(); raw['rows'][0][7] = '1'
        data = convert(self, raw)
        forged = replace(data, points=(replace(data.points[0], volume=True),))
        with self.assertRaises(ByodError): self.store.replace_provider(forged)

    def test_all_suspension_does_not_replace_good_dataset(self):
        data = convert(self); self.store.replace_provider(data)
        raw = response(); raw['rows'][0][2:7] = ['10']*5
        raw['rows'][0][7:9] = ['', '']; raw['rows'][0][10:13] = ['', '0', '']
        empty = convert(self, raw)
        self.assertEqual(empty.capability.state, 'NOT_CONNECTED')
        self.assertEqual(self.store.replace_provider(empty), 1)
        self.assertEqual(self.store.load(), data)

    def test_provider_write_failure_rolls_back(self):
        from unittest.mock import patch
        from data.byod import ByodError
        data = convert(self); self.store.replace_provider(data)
        raw = response(); raw['rows'][0][5] = '12'
        with patch('data.byod.store.encode_dataset', side_effect=ValueError('invented failure')):
            with self.assertRaises(ByodError): self.store.replace_provider(convert(self, raw))
        self.assertEqual(self.store.load(), data)
