"""Short-lived owned loopback listeners and disposable invented startup files only."""
import hashlib
import importlib
from dataclasses import replace
import json
import socket
import tempfile
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

from data.byod import ByodError
from test_byod_adapters import csv_file, row, manifest
from test_byod_relationship_metadata import pair_data, metadata, day


class LocalServiceTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.local_service')
            self.view = importlib.import_module('data.byod.local_view')
        except ModuleNotFoundError: self.fail('D6A loopback read service is missing')
        data = pair_data(80)
        entry = self.view.prepare_entry('example', data, metadata=metadata(data), theme_id='X',
                                        benchmark_id=None, comparison_codes=('000002',))
        self.registry = self.view.prepare_registry((entry,))
        self.server = self.module.create_server(self.registry, allowed_origin='http://127.0.0.1:3294', port=0)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': .01})
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        if hasattr(self, 'server'):
            self.server.shutdown(); self.server.server_close(); self.thread.join(2)
            self.assertFalse(self.thread.is_alive())

    def request(self, path='/byod/v1/datasets/example/stocks/000001?as_of=2026-03-21', *, method='GET', headers=None, raw=None):
        if raw is None:
            headers = headers if headers is not None else [('Host', f'127.0.0.1:{self.port}')]
            raw = (f'{method} {path} HTTP/1.1\r\n' + ''.join(f'{k}: {v}\r\n' for k, v in headers) + '\r\n').encode()
        with socket.create_connection(('127.0.0.1', self.port), timeout=3) as connection:
            connection.sendall(raw)
            chunks = []
            while chunk := connection.recv(65536): chunks.append(chunk)
        response = b''.join(chunks)
        head, body = response.split(b'\r\n\r\n', 1)
        return int(head.split(b' ')[1]), head, body

    def test_get_default_cutoff_preflight_and_headers(self):
        status, head, body = self.request()
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)['schema_version'], 'byod-workspace.v5')
        self.assertEqual(json.loads(body)['analytics']['requested_date'], json.loads(body)['as_of'])
        self.assertEqual(json.loads(body)['analytics']['price_date_facts'][-1]['observation_date'], json.loads(body)['history'][-1]['date'])
        self.assertIn(b'Cache-Control: no-store', head)
        self.assertIn(b'X-Content-Type-Options: nosniff', head)
        default = json.loads(self.request('/byod/v1/datasets/example/stocks/000001')[2])
        self.assertIsNone(default['requested_as_of'])
        self.assertEqual(default['as_of'], day(300))
        headers = [('Host', f'localhost:{self.port}'), ('Origin', 'http://127.0.0.1:3294'), ('Access-Control-Request-Method', 'GET')]
        self.assertEqual(self.request(method='OPTIONS', headers=headers)[0], 204)

    def test_host_origin_and_methods_denied_before_projection(self):
        for headers in [[('Host', 'evil.test')], [('Host', '127.0.0.1:1')],
                        [('Host', f'127.0.0.1:{self.port}'), ('Origin', 'http://evil.test')], [],
                        [('Host', f'127.0.0.1:{self.port}')] * 2]:
            with patch.object(self.module, 'project', side_effect=AssertionError('must reject first')):
                self.assertGreaterEqual(self.request(headers=headers)[0], 400)
        for method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            self.assertEqual(self.request(method=method)[0], 405)
        self.assertGreaterEqual(self.request(method='OPTIONS')[0], 400)
        for origin in ('http://example.com:3294', 'http://127.0.0.1:3294/path', 'http://user@localhost:3294', 'https://localhost:3294'):
            with self.assertRaises(ByodError): self.module.create_server(self.registry, allowed_origin=origin, port=0)

    def test_factory_rejects_unprepared_registry_before_bind(self):
        for registry in [self.view.Registry(()), self.view.Registry(self.registry.entries * 5)]:
            with patch('socketserver.TCPServer.server_bind', side_effect=AssertionError('must reject before bind')):
                with self.assertRaises(ByodError):
                    self.module.create_server(registry, allowed_origin='http://localhost:3294', port=0)

    def test_route_query_and_framing_are_strict(self):
        for path in ['/private/file', '/byod/v1/datasets/example/stocks/000001?as_of=2026-1-1',
                     '/byod/v1/datasets/example/stocks/000001?as_of=2026-01-01&as_of=2026-01-02',
                     '/byod/v1/datasets/example/stocks/000001?theme=X',
                     '/byod/v1/datasets/example/stocks/%30%30%30%30%30%31',
                     '/byod/v1/datasets/no/stocks/000001', '/byod/v1/datasets/example/stocks/X']:
            self.assertGreaterEqual(self.request(path)[0], 400)
        for extras in [[('Content-Length', '1')], [('Content-Length', '-1')], [('Content-Length', '00')],
                       [('Content-Length', '0'), ('Content-Length', '0')], [('Transfer-Encoding', 'chunked')],
                       [('Origin', 'http://127.0.0.1:3294')] * 2]:
            self.assertGreaterEqual(self.request(headers=[('Host', f'127.0.0.1:{self.port}')] + extras)[0], 400)
        self.assertEqual(self.request(headers=[('Host', f'127.0.0.1:{self.port}'), ('Content-Length', '0')])[0], 200)

    def test_request_limits_and_redacted_errors(self):
        self.assertGreaterEqual(self.request('/' + 'x' * 8192)[0], 400)
        self.assertGreaterEqual(self.request(headers=[('Host', f'127.0.0.1:{self.port}')] + [('X-Test', 'a')] * 32)[0], 400)
        self.assertGreaterEqual(self.request(headers=[('Host', f'127.0.0.1:{self.port}'), ('X-Test', 'a' * 16384)])[0], 400)
        with patch.object(self.module, 'project', side_effect=RuntimeError('PRIVATE_PATH_TOKEN')):
            status, _, body = self.request()
        self.assertEqual(status, 500)
        self.assertNotIn(b'PRIVATE_PATH_TOKEN', body)

    def test_explicit_csv_loader_unchanged_and_missing_not_created(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); sentinel = root / 'protected.db'; sentinel.write_bytes(b'protected synthetic sentinel')
            source = csv_file(root / 'invented.csv', [row()])
            config = dict(schema_version='byod-local-registry.v1', datasets=[dict(id='example',
                input=dict(kind='CSV', path=str(source), manifest=manifest()), metadata_path=None,
                theme_id='DEMO_THEME', benchmark_id=None, comparison_codes=['000001'])])
            path = root / 'registry.json'; path.write_text(json.dumps(config), encoding='utf8')
            before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in (source, sentinel, path)}
            with patch('data.byod.store.ByodStore.replace', side_effect=AssertionError('no writes')):
                registry = self.module.load_registry(path, protected_paths=[sentinel])
                self.assertEqual(len(registry.entries), 1)
            self.assertEqual(before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in before})
            with self.assertRaises(ByodError): self.module.load_registry(path, protected_paths=[path])
            missing = root / 'missing.json'
            with self.assertRaises(ByodError): self.module.load_registry(missing, protected_paths=[sentinel])
            self.assertFalse(missing.exists())
            for raw in ['{"schema_version":1,"schema_version":2}', '{"value":NaN}', 'x' * (1024 * 1024 + 1)]:
                path.write_text(raw, encoding='utf8')
                with self.assertRaises(ByodError): self.module.load_registry(path, protected_paths=[sentinel])

    def test_static_sqlite_cache_metadata_alias_and_change_guards(self):
        import os
        from data.byod import CSVAdapter, ByodStore
        from test_byod_adapters import sqlite_file, HEADERS
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); sentinel = root / 'protected.db'; sentinel.write_bytes(b'synthetic sentinel')
            source = csv_file(root / 'invented.csv', [row()])
            data = CSVAdapter().read(source, manifest(), protected_paths=[sentinel])
            cache = root / 'cache.sqlite'
            ByodStore(root, cache, protected_paths=[sentinel]).replace(data, source=source)
            sql = sqlite_file(root / 'input.sqlite', [row()])
            meta = metadata(data); meta['memberships'] = [dict(meta['memberships'][0], theme_id='DEMO_THEME')]
            meta_path = root / 'metadata.json'; meta_path.write_text(json.dumps(meta), encoding='utf8')
            path = root / 'registry.json'
            before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in (source, cache, sql, sentinel, meta_path)}
            for descriptor in [dict(kind='CACHE', path=str(cache), local_root=str(root)),
                               dict(kind='SQLITE', path=str(sql), manifest=manifest(), table='observations',
                                    columns={h: h for h in HEADERS}, static_snapshot=True)]:
                config = dict(schema_version='byod-local-registry.v1', datasets=[dict(id='example', input=descriptor,
                              metadata_path=str(meta_path), theme_id='DEMO_THEME', benchmark_id=None, comparison_codes=[])])
                path.write_text(json.dumps(config), encoding='utf8')
                with patch('data.byod.store.ByodStore.replace', side_effect=AssertionError('read only')):
                    self.assertEqual(len(self.module.load_registry(path, protected_paths=[sentinel]).entries), 1)
            self.assertEqual(before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in before})
            sidecar = Path(str(sql) + '-wal'); sidecar.write_bytes(b'')
            with self.assertRaises(ByodError): self.module.load_registry(path, protected_paths=[sentinel])
            sidecar.unlink()
            alias = root / 'alias.json'; os.link(path, alias)
            with self.assertRaises(ByodError): self.module.load_registry(alias, protected_paths=[path])
            original = self.module.source_receipt
            checks = []
            def changed(target, protected, *args):
                receipt = original(target, protected, *args)
                if Path(target) == meta_path:
                    checks.append(target)
                    if len(checks) > 1: return replace(receipt, sha256='f' * 64)
                return receipt
            with patch.object(self.module, 'source_receipt', side_effect=changed):
                with self.assertRaises(ByodError): self.module.load_registry(path, protected_paths=[sentinel])
            self.assertEqual(before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in before})

    def test_import_does_not_bind_or_bootstrap_app(self):
        import subprocess
        import sys
        script = "import socket; socket.socket=lambda *a,**k: (_ for _ in ()).throw(AssertionError('bind')); import data.byod.local_service; import sys; assert not any(x in sys.modules for x in ('api.app','database.db','config'))"
        result = subprocess.run([sys.executable, '-c', script], capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)
