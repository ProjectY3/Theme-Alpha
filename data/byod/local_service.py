"""Opt-in loopback read transport. No auto-start, legacy app or writable cache calls."""
import argparse
from dataclasses import replace
import json
import re
import socketserver
from urllib.parse import urlsplit

from .adapters import CSVAdapter, SQLiteAdapter
from .local_view import Registry, encode_response, prepare_entry, prepare_registry, project
from .models import Limits
from .store import ByodStore
from .validation import ByodError, fail, guard_path, local_path, protected_set, source_receipt

JSON_LIMIT = 1024 * 1024


def _shape(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys):
        fail('REGISTRY_SCHEMA')


def _json_read(path, protected, receipts):
    limits = replace(Limits(), max_bytes=JSON_LIMIT)
    before = source_receipt(path, protected, limits)
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                fail('DUPLICATE_JSON_KEY')
            result[key] = value
        return result
    try:
        with local_path(path).open('rb') as stream:
            payload = stream.read(JSON_LIMIT + 1)
        if len(payload) > JSON_LIMIT:
            fail('SIZE_LIMIT')
        value = json.loads(payload.decode('utf-8'), object_pairs_hook=pairs,
                           parse_constant=lambda _: fail('NONFINITE_JSON'))
        # JSON exponent overflow also needs rejection (parse_constant only covers NaN/Inf tokens).
        json.dumps(value, allow_nan=False)
    except ByodError:
        raise
    except (ValueError, UnicodeError, OSError, RecursionError, OverflowError):
        fail('REGISTRY_JSON')
    if source_receipt(path, protected, limits) != before:
        fail('SOURCE_CHANGED')
    receipts.append((path, before, limits))
    return value


def load_registry(registry_path, *, protected_paths):
    """All private file input occurs here before binding; every handle is closed."""
    protected = protected_set(protected_paths)
    receipts = []
    raw = _json_read(registry_path, protected, receipts)
    _shape(raw, ('schema_version', 'datasets'))
    if raw['schema_version'] != 'byod-local-registry.v1' or not isinstance(raw['datasets'], list) or not 1 <= len(raw['datasets']) <= 4:
        fail('REGISTRY_SCHEMA')
    entries = []
    for item in raw['datasets']:
        _shape(item, ('id', 'input', 'metadata_path', 'theme_id', 'benchmark_id', 'comparison_codes'))
        source = item['input']
        if not isinstance(source, dict):
            fail('REGISTRY_SCHEMA')
        kind = source.get('kind')
        fields = {'CSV': ('kind', 'path', 'manifest'),
                  'SQLITE': ('kind', 'path', 'manifest', 'table', 'columns', 'static_snapshot'),
                  'CACHE': ('kind', 'path', 'local_root')}
        if not isinstance(kind, str) or kind not in fields:
            fail('REGISTRY_INPUT_KIND')
        _shape(source, fields[kind])
        before = source_receipt(source['path'], protected)
        if kind == 'CSV':
            dataset = CSVAdapter().read(source['path'], source['manifest'], protected_paths=protected)
        elif kind == 'SQLITE':
            dataset = SQLiteAdapter(source['table'], source['columns'], static_snapshot=source['static_snapshot']).read(
                source['path'], source['manifest'], protected_paths=protected)
        else:
            guard_path(local_path(source['local_root']), protected)
            dataset = ByodStore(source['local_root'], source['path'], protected_paths=protected).load()
            if dataset is None:
                fail('SOURCE_MISSING')
        if source_receipt(source['path'], protected) != before:
            fail('SOURCE_CHANGED')
        receipts.append((source['path'], before, Limits()))
        metadata = _json_read(item['metadata_path'], protected, receipts) if item['metadata_path'] is not None else None
        entries.append(prepare_entry(item['id'], dataset, metadata=metadata, theme_id=item['theme_id'],
                                     benchmark_id=item['benchmark_id'], comparison_codes=item['comparison_codes']))
    for path, before, limits in receipts:
        if source_receipt(path, protected, limits) != before:
            fail('SOURCE_CHANGED')
    return prepare_registry(tuple(entries))


def _origin(value):
    if not isinstance(value, str) or not re.fullmatch(r'http://(?:127\.0\.0\.1|localhost):[0-9]{1,5}', value):
        fail('INVALID_LOCAL_ORIGIN')
    try:
        port = urlsplit(value).port
    except ValueError:
        fail('INVALID_LOCAL_ORIGIN')
    if not port or not 1 <= port <= 65535:
        fail('INVALID_LOCAL_ORIGIN')
    return value


class _Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(2)
        self.cors = False
        try:
            self._read_request()
        except (TimeoutError, ConnectionError, OSError):
            return
        except ByodError:
            self._reply(400, {'error': 'INVALID_REQUEST'})
        except Exception:
            self._reply(500, {'error': 'LOCAL_READ_FAILED'})

    def _reply(self, status, value=None):
        body = encode_response(value) if value is not None else b''
        labels = {200: 'OK', 204: 'No Content', 400: 'Bad Request', 403: 'Forbidden',
                  404: 'Not Found', 405: 'Method Not Allowed', 431: 'Request Header Fields Too Large',
                  414: 'URI Too Long', 500: 'Internal Server Error'}
        headers = [f'HTTP/1.1 {status} {labels[status]}', 'Connection: close',
                   'Content-Type: application/json; charset=utf-8', f'Content-Length: {len(body)}',
                   'Cache-Control: no-store', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer']
        if self.cors:
            headers.extend([f'Access-Control-Allow-Origin: {self.server.allowed_origin}', 'Vary: Origin'])
        if status == 204:
            headers.append('Access-Control-Allow-Methods: GET')
        self.wfile.write(('\r\n'.join(headers) + '\r\n\r\n').encode('ascii') + body)

    def _read_request(self):
        line = self.rfile.readline(8193)
        if len(line) > 8192:
            self._reply(414, {'error': 'REQUEST_LIMIT'}); return
        if not line.endswith(b'\r\n'):
            fail('REQUEST_LINE')
        try:
            method, target, version = line[:-2].decode('ascii').split(' ')
        except (UnicodeError, ValueError):
            fail('REQUEST_LINE')
        if version != 'HTTP/1.1' or not re.fullmatch('[A-Z]+', method):
            fail('REQUEST_LINE')
        headers = {}
        total = count = 0
        while True:
            remaining = 16384 - total
            item = self.rfile.readline(remaining + 1)
            total += len(item)
            if total > 16384:
                self._reply(431, {'error': 'HEADER_LIMIT'}); return
            if item == b'\r\n':
                break
            count += 1
            if count > 32:
                self._reply(431, {'error': 'HEADER_LIMIT'}); return
            if not item.endswith(b'\r\n') or item[:1] in (b' ', b'\t') or b':' not in item:
                fail('REQUEST_HEADER')
            try:
                key, value = item[:-2].decode('ascii').split(':', 1)
            except UnicodeError:
                fail('REQUEST_HEADER')
            if not re.fullmatch(r'[A-Za-z0-9-]+', key) or any(ord(c) < 32 and c != '\t' for c in value):
                fail('REQUEST_HEADER')
            headers.setdefault(key.lower(), []).append(value.strip())
        port = self.server.server_address[1]
        if headers.get('host') not in ([f'127.0.0.1:{port}'], [f'localhost:{port}']):
            self._reply(403, {'error': 'LOCAL_HOST_REQUIRED'}); return
        origins = headers.get('origin', [])
        if origins and origins != [self.server.allowed_origin]:
            self._reply(403, {'error': 'LOCAL_ORIGIN_REQUIRED'}); return
        if 'transfer-encoding' in headers or headers.get('content-length', ['0']) != ['0']:
            fail('BODY_NOT_ALLOWED')
        if method not in ('GET', 'OPTIONS'):
            self._reply(405, {'error': 'GET_ONLY'}); return
        if method == 'OPTIONS':
            if origins != [self.server.allowed_origin] or headers.get('access-control-request-method') != ['GET'] or 'access-control-request-headers' in headers:
                self._reply(403, {'error': 'PREFLIGHT_DENIED'}); return
        # No decoded/normalized paths: strict ASCII wire form disallows encoded separators,
        # duplicate keys, fragments, credentials and ambiguous query encodings altogether.
        match = re.fullmatch(r'/byod/v1/datasets/([A-Za-z0-9][A-Za-z0-9_.-]{0,79})/stocks/([A-Za-z0-9][A-Za-z0-9_.-]{0,79})(?:\?as_of=(\d{4}-\d{2}-\d{2}))?', target)
        if not match:
            fail('INVALID_ROUTE')
        dataset_id, code, as_of = match.groups()
        entry = next((e for e in self.server.registry.entries if e.id == dataset_id), None)
        if entry is None:
            self._reply(404, {'error': 'UNKNOWN_LOCAL_DATASET'}); return
        self.cors = bool(origins)
        if method == 'OPTIONS':
            self._reply(204); return
        self._reply(200, project(entry, code, as_of))


class LocalReadServer(socketserver.TCPServer):
    """Sequential bounded connection handling, no thread-per-request growth."""
    allow_reuse_address = False
    request_queue_size = 8

    def handle_error(self, request, client_address):
        # Never emit tracebacks, request text or private runtime configuration.
        pass


def create_server(registry: Registry, *, allowed_origin: str, port: int):
    _origin(allowed_origin)
    if not isinstance(registry, Registry) or type(port) is not int or not 0 <= port <= 65535:
        fail('INVALID_SERVER_SETTINGS')
    registry = prepare_registry(registry.entries)
    server = LocalReadServer(('127.0.0.1', port), _Handler)
    server.registry = registry
    server.allowed_origin = allowed_origin
    return server


def main(argv=None):
    parser = argparse.ArgumentParser(description='Explicit local BYOD read service')
    parser.add_argument('--registry', required=True)
    parser.add_argument('--origin', required=True)
    parser.add_argument('--port', required=True, type=int)
    parser.add_argument('--protected-path', action='append', required=True)
    args = parser.parse_args(argv)
    try:
        registry = load_registry(args.registry, protected_paths=args.protected_path)
        with create_server(registry, allowed_origin=args.origin, port=args.port) as server:
            print(f'BYOD_LOCAL_READ_PORT={server.server_address[1]}', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        return 0
    except (ByodError, OSError):
        print('BYOD_LOCAL_START_FAILED', flush=True)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
