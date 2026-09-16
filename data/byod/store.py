"""Explicit local cache. No discovery, app config, default database or network."""
from contextlib import closing
from dataclasses import asdict, replace
import json
import os
from pathlib import Path
import re
import sqlite3
from ._read_validation import reuse, content_key

from .models import (CONVERSION_VERSION, DataCapabilityState, MarketBenchmarkPoint,
                     NormalizedDataset, SourceReceipt, StockHistoryPoint, ThemeHistoryPoint)
from .validation import (HEADERS, ByodError, content_digest, fail, guard_path,
                         local_path, normalize_rows, parse_manifest, protected_set,
                         reject_sidecars, same_path, source_receipt, timestamp)

APPLICATION_ID = 0x42594F44
STORE_SCHEMA = 'CREATE TABLE byod_cache (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, digest TEXT NOT NULL, payload TEXT NOT NULL)'


@reuse(content_key)
def check_dataset(dataset):
    if not isinstance(dataset, NormalizedDataset) or not isinstance(dataset.points, tuple):
        fail('INVALID_DATASET')
    from .provider_models import ProviderManifest, ProviderReceipt
    if isinstance(dataset.manifest, ProviderManifest) or isinstance(dataset.source_receipt, ProviderReceipt):
        from .baostock_adapter import check_provider_dataset
        check_provider_dataset(dataset)
        return
    metadata = parse_manifest(dataset.manifest)
    if metadata != dataset.manifest or dataset.conversion_version != CONVERSION_VERSION:
        fail('INVALID_DATASET')
    if dataset.adapter_version not in ('csv.v1', 'sqlite.v1'):
        fail('INVALID_DATASET')
    timestamp(dataset.imported_at)
    if not isinstance(dataset.source_receipt, SourceReceipt):
        fail('INVALID_DATASET')
    raw = []
    for point in dataset.points:
        if not isinstance(point, (StockHistoryPoint, ThemeHistoryPoint, MarketBenchmarkPoint)):
            fail('INVALID_DATASET')
        if point.source_id != metadata.source_id or not isinstance(point.row_locator, str) or not re.fullmatch(r'(?:csv|sqlite):\d{1,6}', point.row_locator):
            fail('INVALID_DATASET')
        numeric_fields = ('open', 'high', 'low', 'close', 'volume', 'amount', 'turnover_rate') if isinstance(point, StockHistoryPoint) else ('level',)
        for key in numeric_fields:
            value = getattr(point, key)
            if value is not None and type(value) not in (int, float):
                fail('INVALID_DATASET')
        values = {h: None for h in HEADERS}
        values.update({k: v for k, v in asdict(point).items() if k in values})
        raw.append(values)
    # Validate already-normalized numbers without applying original units twice.
    normalized_units = replace(metadata, volume_unit='SHARES', amount_unit='CNY', turnover_unit='PERCENT')
    probe = normalize_rows(raw, normalized_units, dataset.adapter_version, dataset.source_receipt)
    if dataset.capability != probe.capability:
        fail('INVALID_DATASET')
    if tuple((p.date, p.kind, p.entity_id) for p in dataset.points) != tuple((p.date, p.kind, p.entity_id) for p in probe.points):
        fail('INVALID_DATASET')
    if dataset.content_digest != content_digest(metadata, dataset.points):
        fail('CONTENT_DIGEST')


@reuse(content_key)
def encode_dataset(dataset):
    check_dataset(dataset)
    return json.dumps(asdict(dataset), ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False)


@reuse(lambda payload:payload)
def decode_dataset(payload):
    try:
        raw = json.loads(payload)
        if set(raw) != set(NormalizedDataset.__dataclass_fields__):
            fail('STORE_CORRUPT')
        metadata = parse_manifest(raw['manifest'])
        classes = {'STOCK': StockHistoryPoint, 'RESEARCH_THEME': ThemeHistoryPoint,
                   'MARKET_BENCHMARK': MarketBenchmarkPoint}
        points = []
        for item in raw['points']:
            item = dict(item)
            cls = classes[item.pop('kind')]
            points.append(cls(**item))
        capability = dict(raw['capability'])
        capability['reasons'] = tuple(capability['reasons'])
        from .provider_models import ProviderManifest
        if isinstance(metadata, ProviderManifest):
            from .baostock_adapter import decode_provider_receipt
            receipt = decode_provider_receipt(raw['source_receipt'])
        else:
            receipt = SourceReceipt(**raw['source_receipt'])
        dataset = NormalizedDataset(metadata, tuple(points), DataCapabilityState(**capability),
                                    raw['content_digest'], raw['imported_at'], raw['adapter_version'],
                                    raw['conversion_version'], receipt)
        check_dataset(dataset)
        return dataset
    except ByodError:
        raise
    except (KeyError, TypeError, ValueError, OverflowError):
        fail('STORE_CORRUPT')


def read_owned(connection):
    with closing(connection.execute('SELECT name,type,sql FROM sqlite_schema ORDER BY name')) as cursor:
        schema = cursor.fetchall()
    with closing(connection.execute('PRAGMA application_id')) as cursor:
        owner = cursor.fetchone()[0]
    with closing(connection.execute('PRAGMA user_version')) as cursor:
        schema_version = cursor.fetchone()[0]
    if schema != [('byod_cache', 'table', STORE_SCHEMA)] or owner != APPLICATION_ID or schema_version != 1:
        fail('UNRELATED_STORE')
    with closing(connection.execute('SELECT version,digest,payload FROM byod_cache WHERE id=?', (1,))) as cursor:
        current = cursor.fetchone()
    if current is None or type(current[0]) is not int or current[0] < 1:
        fail('STORE_CORRUPT')
    dataset = decode_dataset(current[2])
    if current[1] != dataset.content_digest:
        fail('STORE_CORRUPT')
    return current[0], dataset


class ByodStore:
    def __init__(self, local_root, destination, *, protected_paths):
        self.protected = protected_set(protected_paths)
        self.root = local_path(local_root)
        self.destination = local_path(destination)
        if not self.root.is_dir() or not self.destination.is_relative_to(self.root) or self.destination == self.root:
            fail('STORE_OUTSIDE_ROOT')
        guard_path(self.destination, self.protected)
        # Caller creates its private directory explicitly, not this library.
        if not self.destination.parent.is_dir():
            fail('STORE_DIRECTORY_REQUIRED')

    def _guard(self, source=None):
        current = local_path(self.destination)
        if current != self.destination or not current.is_relative_to(self.root):
            fail('STORE_OUTSIDE_ROOT')
        guard_path(current, self.protected)
        if source is not None and same_path(current, local_path(source)):
            fail('SOURCE_DESTINATION_ALIAS')
        if current.exists() and (not current.is_file() or current.stat().st_nlink > 1):
            fail('STORE_ALIAS')
        reject_sidecars(current)

    def load(self):
        self._guard()
        if not self.destination.is_file():
            return None
        try:
            with closing(sqlite3.connect(self.destination.as_uri() + '?mode=ro&immutable=1', uri=True)) as connection:
                connection.execute('PRAGMA query_only=ON').close()
                return read_owned(connection)[1]
        except ByodError:
            raise
        except (sqlite3.Error, OSError, ValueError):
            fail('STORE_READ')

    def replace(self, dataset, *, source):
        self._guard(source)
        check_dataset(dataset)
        if type(dataset.source_receipt) is not SourceReceipt:
            fail('PROVIDER_ENTRY_REQUIRED')
        def recheck():
            if source_receipt(source, self.protected) != dataset.source_receipt:
                fail('SOURCE_CHANGED')
        recheck()
        return self._publish(dataset, source, recheck)

    def replace_provider(self, dataset):
        from .baostock_adapter import check_provider_dataset
        self._guard()
        check_provider_dataset(dataset)
        return self._publish(dataset, None, lambda: check_provider_dataset(dataset))

    def _publish(self, dataset, source, recheck):
        # Read-only preflight: never initialize/migrate an unrelated existing DB.
        existing = self.load()
        if not dataset.points:
            if existing is None:
                return 0
            with closing(sqlite3.connect(self.destination.as_uri() + '?mode=ro&immutable=1', uri=True)) as con:
                return read_owned(con)[0]
        created = False
        created_identity = None
        try:
            if not self.destination.exists():
                fd = os.open(self.destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                created_identity = os.fstat(fd)
                os.close(fd)
                created = True
            self._guard(source)
            with closing(sqlite3.connect(self.destination.as_uri() + '?mode=rw', uri=True)) as connection:
                try:
                    connection.execute('BEGIN IMMEDIATE').close()
                    if created:
                        connection.execute(STORE_SCHEMA).close()
                        connection.execute(f'PRAGMA application_id={APPLICATION_ID}').close()
                        connection.execute('PRAGMA user_version=1').close()
                        version, previous = 0, None
                    else:
                        version, previous = read_owned(connection)
                    if previous is not None and previous.content_digest == dataset.content_digest:
                        connection.rollback()
                        return version
                    payload = encode_dataset(dataset)
                    connection.execute('INSERT OR REPLACE INTO byod_cache VALUES (?,?,?,?)',
                                       (1, version + 1, dataset.content_digest, payload)).close()
                    recheck()
                    connection.commit()
                    return version + 1
                except BaseException:
                    connection.rollback()
                    raise
        except ByodError:
            raise
        except (sqlite3.Error, OSError, ValueError, TypeError):
            fail('STORE_WRITE')
        finally:
            # Only our newly created, still-empty failed store may be removed.
            if created and self.destination.exists() and self.destination.stat().st_size == 0:
                current = self.destination.stat()
                if (current.st_dev, current.st_ino) == (created_identity.st_dev, created_identity.st_ino):
                    self.destination.unlink()
