"""Shared validation and filesystem protection; errors never include input payloads."""
from dataclasses import asdict, fields
from datetime import date, datetime, timezone
from decimal import Decimal, DecimalException
import hashlib
import json
import math
import os
from pathlib import Path
import re
from collections.abc import Mapping

from .models import (CONVERSION_VERSION, SCHEMA_VERSION, DataCapabilityState, Entity,
                     Limits, Manifest, MarketBenchmarkPoint, NormalizedDataset,
                     SourceReceipt, StockHistoryPoint, ThemeHistoryPoint)

HEADERS = ('kind', 'entity_id', 'date', 'open', 'high', 'low', 'close',
           'volume', 'amount', 'turnover_rate', 'level', 'adjustment')
KINDS = ('STOCK', 'RESEARCH_THEME', 'MARKET_BENCHMARK')


class ByodError(ValueError):
    """Bounded typed reason, physical row ordinal and safe schema column only."""
    def __init__(self, reason: str, row: int | None = None, column: str | None = None):
        self.reason = reason if re.fullmatch(r'[A-Z_]{1,40}', reason) else 'INVALID_INPUT'
        self.row = row if type(row) is int and 0 <= row <= 100_001 else None
        safe_columns = set(HEADERS) | {f.name for f in fields(Manifest)}
        self.column = column if column in safe_columns else None
        super().__init__(f'{self.reason}; row={self.row}; column={self.column}')


def fail(reason, row=None, column=None):
    raise ByodError(reason, row, column) from None


def iso_date(value, row=None, column='date'):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        fail('INVALID_DATE', row, column)
    try:
        date.fromisoformat(value)
    except ValueError:
        fail('INVALID_DATE', row, column)
    return value


def timestamp(value, nullable=False):
    if value is None and nullable:
        return None
    if not isinstance(value, str) or len(value) > 64 or 'T' not in value:
        fail('INVALID_TIMESTAMP')
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if parsed.tzinfo is None or parsed.utcoffset() is None:
            fail('INVALID_TIMESTAMP')
        return parsed.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError):
        fail('INVALID_TIMESTAMP')


def safe_text(value, identifier=False):
    if not isinstance(value, str) or not value or len(value) > 160:
        fail('INVALID_METADATA')
    if identifier:
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,79}', value) or '..' in value:
            fail('INVALID_METADATA')
    elif any(ord(c) < 32 for c in value) or any(c in value for c in ('/', '\\', ':', '@')):
        fail('INVALID_METADATA')
    return value


def parse_manifest(raw):
    if isinstance(raw, Manifest):
        raw = asdict(raw)
    from .provider_models import PROVIDER_SCHEMA, ProviderManifest
    provider = isinstance(raw, Mapping) and raw.get('schema_version') == PROVIDER_SCHEMA
    cls = ProviderManifest if provider else Manifest
    if not isinstance(raw, Mapping) or set(raw) != {f.name for f in fields(cls)}:
        fail('MANIFEST_SCHEMA')
    raw = dict(raw)
    allowed = dict(schema_version=(SCHEMA_VERSION,), source_kind=('SYNTHETIC', 'LOCAL_BYOD'),
                   redistribution=('NOT_AUTHORIZED',), adjustment=('RAW', 'FORWARD', 'BACKWARD'),
                   price_currency=('CNY',), volume_unit=('SHARES', 'LOT_100'),
                   amount_unit=('CNY', 'CNY_10K'), turnover_unit=('PERCENT', 'FRACTION'))
    if provider:
        allowed.update(schema_version=(PROVIDER_SCHEMA,), source_kind=('SYNTHETIC', 'PROVIDER_API'),
                       volume_unit=('SHARES',), amount_unit=('CNY',), turnover_unit=('PERCENT',), adjustment=('RAW','FORWARD'))
        from .baostock_adapter import policy_value
        policy_value({key: raw[key] for key in ('display_enabled', 'rights_status', 'restricted')})
        if (raw['provider'] != 'BAOSTOCK' or raw['provider_version'] != '0.9.3'
                or raw['evidence_origin'] not in ('SYNTHETIC', 'OFFICIAL_SDK_REPLAY', 'OFFICIAL_SDK')
                or raw['local_use_attested'] is not False
                or (raw['source_kind'] == 'SYNTHETIC') != (raw['evidence_origin'] == 'SYNTHETIC')):
            fail('PROVIDER_MANIFEST')
    for key, choices in allowed.items():
        if type(raw[key]) is not str or raw[key] not in choices:
            fail('MANIFEST_VALUE', column=key)
    if type(raw['local_use_attested']) is not bool:
        fail('ATTESTATION_REQUIRED')
    if raw['source_kind'] == 'LOCAL_BYOD' and raw['local_use_attested'] is not True:
        fail('ATTESTATION_REQUIRED')
    for key in ('dataset_id', 'source_id'):
        safe_text(raw[key], identifier=True)
    safe_text(raw['source_name'])
    iso_date(raw['as_of'], column='as_of')
    for key in ('updated_at', 'adjustment_vintage', 'source_updated_at'):
        raw[key] = timestamp(raw[key], nullable=key == 'source_updated_at')
    if not isinstance(raw['entities'], (list, tuple)) or len(raw['entities']) > 100_000:
        fail('INVALID_ENTITIES')
    entities, seen = [], set()
    for item in raw['entities']:
        if not isinstance(item, Mapping) or set(item) != {'kind', 'code', 'name'}:
            fail('INVALID_ENTITIES')
        code, name, kind = item['code'], item['name'], item['kind']
        safe_text(code, identifier=True)
        safe_text(name)
        if kind not in KINDS or (kind, code) in seen:
            fail('INVALID_ENTITIES')
        seen.add((kind, code))
        entities.append(Entity(code, name, kind))
    raw['entities'] = tuple(sorted(entities, key=lambda e: (e.kind, e.code)))
    return cls(**raw)


def validate_limits(limits):
    if not isinstance(limits, Limits):
        fail('LIMITS')
    defaults = Limits()
    for key in asdict(defaults):
        value = getattr(limits, key)
        if type(value) is not int or not 0 < value <= getattr(defaults, key):
            fail('LIMITS')
    return limits


def number(value, row, column, *, optional=False, factor=1):
    if value is None or value == '':
        if optional:
            return None
        fail('MISSING_NUMBER', row, column)
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        fail('INVALID_NUMBER', row, column)
    if isinstance(value, str) and not re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?', value):
        fail('INVALID_NUMBER', row, column)
    try:
        converted = float(Decimal(str(value)) * factor)
    except (DecimalException, ValueError, OverflowError):
        fail('INVALID_NUMBER', row, column)
    if not math.isfinite(converted) or converted < 0 or (not optional and converted <= 0):
        fail('INVALID_NUMBER', row, column)
    return converted


def content_digest(manifest, points):
    records = []
    for point in points:
        data = asdict(point)
        data.pop('row_locator')
        records.append(data)
    payload = json.dumps({'manifest': asdict(manifest), 'points': records,
                          'conversion_version': CONVERSION_VERSION}, sort_keys=True,
                         separators=(',', ':'), ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def normalize_rows(rows, manifest, adapter_version, receipt, limits=Limits()):
    manifest = parse_manifest(manifest)
    if manifest.schema_version != SCHEMA_VERSION:
        fail('PROVIDER_ENTRY_REQUIRED')
    validate_limits(limits)
    entities = {(e.kind, e.code) for e in manifest.entities}
    points, seen = [], set()
    for ordinal, raw in enumerate(rows, 1):
        if ordinal > limits.max_rows:
            fail('ROW_LIMIT')
        if len(raw) > limits.max_columns:
            fail('COLUMN_LIMIT', ordinal)
        if set(raw) != set(HEADERS):
            fail('ROW_SCHEMA', ordinal)
        for key, value in raw.items():
            if isinstance(value, (bytes, bytearray)) or len(str(value)) > limits.max_cell_chars:
                fail('CELL_LIMIT', ordinal, key)
        kind, entity_id = raw['kind'], raw['entity_id']
        if not isinstance(kind, str) or not isinstance(entity_id, str) or (kind, entity_id) not in entities:
            fail('UNKNOWN_ENTITY', ordinal)
        day = iso_date(raw['date'], ordinal)
        if day > manifest.as_of:
            fail('FUTURE_DATE', ordinal, 'date')
        identity = (kind, entity_id, day)
        if identity in seen:
            fail('DUPLICATE', ordinal)
        seen.add(identity)
        locator = f'csv:{ordinal + 1}' if adapter_version == 'csv.v1' else f'sqlite:{ordinal}'
        if kind == 'STOCK':
            if raw['adjustment'] != manifest.adjustment or raw['level'] not in ('', None):
                fail('SERIES_BASIS', ordinal)
            values = {k: number(raw[k], ordinal, k) for k in ('open', 'high', 'low', 'close')}
            if not values['low'] <= min(values['open'], values['close']) <= max(values['open'], values['close']) <= values['high']:
                fail('OHLC_ORDER', ordinal)
            for key, unit, large in [('volume', manifest.volume_unit, 'LOT_100'),
                                     ('amount', manifest.amount_unit, 'CNY_10K'),
                                     ('turnover_rate', manifest.turnover_unit, 'FRACTION')]:
                factor = (10000 if key == 'amount' else 100) if unit == large else 1
                values[key] = number(raw[key], ordinal, key, optional=True, factor=factor)
            points.append(StockHistoryPoint(entity_id, day, **values, source_id=manifest.source_id,
                                            adjustment=manifest.adjustment, row_locator=locator))
        else:
            if any(raw[k] not in ('', None) for k in ('open', 'high', 'low', 'close', 'volume', 'amount', 'turnover_rate', 'adjustment')):
                fail('ROW_SCHEMA', ordinal)
            cls = ThemeHistoryPoint if kind == 'RESEARCH_THEME' else MarketBenchmarkPoint
            points.append(cls(entity_id, day, number(raw['level'], ordinal, 'level'), manifest.source_id, locator))
    points = tuple(sorted(points, key=lambda p: (p.date, p.kind, p.entity_id)))
    reasons = ('SYNTHETIC_EXAMPLE',) if manifest.source_kind == 'SYNTHETIC' else ('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',)
    state = 'PROTOTYPE' if manifest.source_kind == 'SYNTHETIC' else 'REAL'
    if not points:
        state, reasons = 'NOT_CONNECTED', reasons + ('EMPTY_INPUT',)
    capability = DataCapabilityState(state, reasons, len(points), 1,
                                     points[0].date if points else None, points[-1].date if points else None)
    return NormalizedDataset(manifest, points, capability, content_digest(manifest, points),
                             datetime.now(timezone.utc).isoformat(), adapter_version, CONVERSION_VERSION, receipt)


def local_path(value):
    if not isinstance(value, (str, os.PathLike)):
        fail('INVALID_PATH')
    text = os.fspath(value)
    if not isinstance(text, str) or not text or text.startswith(('\\\\', '//')) or '://' in text or text.startswith('file:'):
        fail('INVALID_PATH')
    path = Path(text)
    if '..' in path.parts:
        fail('PATH_TRAVERSAL')
    try:
        return path.resolve()
    except (OSError, RuntimeError, ValueError):
        fail('INVALID_PATH')


def protected_set(values):
    if not isinstance(values, (tuple, list)) or not values:
        fail('PROTECTED_PATHS_REQUIRED')
    return tuple(local_path(v) for v in values)


def same_path(a, b):
    if a == b:
        return True
    try:
        return a.exists() and b.exists() and a.samefile(b)
    except OSError:
        fail('PATH_UNAVAILABLE')


def guard_path(path, protected):
    for target in protected:
        if same_path(path, target) or (target.is_dir() and path.is_relative_to(target)):
            fail('PROTECTED_PATH')


def reject_sidecars(path):
    if any(os.path.lexists(str(path) + suffix) for suffix in ('-wal', '-shm', '-journal')):
        fail('SOURCE_SIDECAR')


def source_receipt(source, protected, limits=Limits()):
    validate_limits(limits)
    path = local_path(source)
    guard_path(path, protected)
    reject_sidecars(path)
    try:
        if not path.is_file():
            fail('SOURCE_MISSING')
        before = path.stat()
        if before.st_size > limits.max_bytes:
            fail('SIZE_LIMIT')
        digest = hashlib.sha256()
        total = 0
        with path.open('rb') as stream:
            opened = os.fstat(stream.fileno())
            while block := stream.read(64 * 1024):
                total += len(block)
                if total > limits.max_bytes:
                    fail('SIZE_LIMIT')
                digest.update(block)
            after = os.fstat(stream.fileno())
        current = path.stat()
        identity = lambda s: (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns)
        if not identity(before) == identity(opened) == identity(after) == identity(current):
            fail('SOURCE_CHANGED')
        reject_sidecars(path)
        return SourceReceipt(*identity(current), digest.hexdigest())
    except OSError:
        fail('SOURCE_UNAVAILABLE')
