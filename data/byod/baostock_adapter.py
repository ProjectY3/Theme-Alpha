"""Official SDK response -> neutral records. Pure conversion; no automatic acquisition.

Receipts establish deterministic local lineage, not a cryptographic provider signature.
The future bounded collector supplies actual SDK response strings explicitly.
"""
from collections.abc import Mapping
from dataclasses import asdict, fields, replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
import re

from .models import (CONVERSION_VERSION, DataCapabilityState, Entity, Limits,
                     MarketBenchmarkPoint, NormalizedDataset, StockHistoryPoint)
from .provider_models import (ADAPTER_VERSION, PROVIDER_SCHEMA, ProviderManifest,
                              ProviderReceipt, ProviderResponse, ProviderRowReason, SourceUsePolicy)
from .validation import content_digest, fail, iso_date, number, safe_text, timestamp

FIELD_SET = frozenset(('date', 'code', 'open', 'high', 'low', 'close', 'preclose',
                       'volume', 'amount', 'adjustflag', 'turn', 'tradestatus', 'pctChg'))
REQUIRED = FIELD_SET - {'adjustflag', 'turn', 'tradestatus'}
UNITS = (('stock_price', 'CNY'), ('benchmark_level', 'INDEX_LEVEL'),
         ('volume', 'SHARES'), ('amount', 'CNY'), ('turn', 'PERCENT'), ('pctChg', 'PERCENT'))


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def policy_value(value):
    raw = asdict(value) if type(value) is SourceUsePolicy else value
    if not isinstance(raw, Mapping) or set(raw) != {'display_enabled', 'rights_status', 'restricted'}:
        fail('PROVIDER_POLICY')
    if type(raw['display_enabled']) is not bool or type(raw['restricted']) is not bool:
        fail('PROVIDER_POLICY')
    if raw['rights_status'] not in ('UNVERIFIED', 'RESTRICTED'):
        fail('PROVIDER_POLICY')
    if not raw['display_enabled'] or raw['restricted'] or raw['rights_status'] == 'RESTRICTED':
        fail('SOURCE_DISABLED')
    return SourceUsePolicy(**raw)


def response_value(value):
    raw = asdict(value) if type(value) is ProviderResponse else value
    if not isinstance(raw, Mapping) or set(raw) != {f.name for f in fields(ProviderResponse)}:
        fail('PROVIDER_SCHEMA')
    raw = dict(raw)
    if (raw['schema_version'] != 'baostock-response.v1' or raw['provider'] != 'BAOSTOCK'
            or raw['provider_version'] != '0.9.3' or raw['endpoint'] != 'public-api.baostock.com:10030'
            or raw['origin'] not in ('SYNTHETIC', 'OFFICIAL_SDK_REPLAY', 'OFFICIAL_SDK')
            or raw['single_page_complete'] is not True or raw['error_code'] != '0'):
        fail('PROVIDER_RESPONSE')
    entity = raw['entity']
    if not isinstance(entity, Mapping) or set(entity) != {'code', 'name', 'kind'}:
        fail('PROVIDER_IDENTITY')
    safe_text(entity['code'], identifier=True); safe_text(entity['name'])
    if entity['kind'] not in ('STOCK', 'MARKET_BENCHMARK'):
        fail('PROVIDER_IDENTITY')
    symbol = raw['requested_symbol']
    if not isinstance(symbol, str) or not re.fullmatch(r'(sz|sh)\.\d{6}', symbol):
        fail('PROVIDER_IDENTITY')
    if (symbol != raw['received_symbol'] or symbol[3:] != entity['code']
            or raw['received_name'] != entity['name'] or raw['received_kind'] != entity['kind']):
        fail('PROVIDER_IDENTITY')
    raw['entity'] = Entity(**entity)
    start, end = iso_date(raw['requested_start']), iso_date(raw['requested_end'])
    if start > end:
        fail('PROVIDER_WINDOW')
    for key in ('fetched_at', 'adjustment_vintage'):
        raw[key] = timestamp(raw[key])
    flag = {'RAW': '3', 'FORWARD': '2'}.get(raw['adjustment'])
    if flag is None or raw['response_adjustflag'] not in ('', None, flag):
        fail('PROVIDER_ADJUSTMENT')
    if entity['kind'] == 'MARKET_BENCHMARK' and raw['adjustment'] != 'RAW':
        fail('PROVIDER_ADJUSTMENT')
    names, rows = raw['fields'], raw['rows']
    if (not isinstance(names, (list, tuple)) or any(type(n) is not str for n in names)
            or len(names) != len(set(names)) or not REQUIRED <= set(names) <= FIELD_SET):
        fail('PROVIDER_FIELDS')
    if entity['kind'] == 'STOCK' and not {'adjustflag', 'tradestatus'} <= set(names):
        fail('PROVIDER_FIELDS')
    if not isinstance(rows, (list, tuple)) or not 0 < len(rows) < 2000:
        fail('PROVIDER_EMPTY_OR_PAGE')
    total = 0
    for row in rows:
        if not isinstance(row, (list, tuple)) or len(row) != len(names):
            fail('PROVIDER_ROW_WIDTH')
        for cell in row:
            if type(cell) is not str or len(cell) > Limits().max_cell_chars:
                fail('PROVIDER_CELL')
            total += len(cell.encode('utf8'))
            if total > Limits().max_bytes:
                fail('SIZE_LIMIT')
    raw['fields'] = tuple(names); raw['rows'] = tuple(tuple(row) for row in rows)
    return ProviderResponse(**raw)


class BaoStockAdapter:
    def convert(self, response, *, dataset_id, source_id, policy):
        response = response_value(response); policy = policy_value(policy)
        safe_text(dataset_id, identifier=True); safe_text(source_id, identifier=True)
        points, excluded, missing = [], [], []
        previous = None
        for ordinal, row in enumerate(response.rows, 1):
            raw = dict(zip(response.fields, row)); day = iso_date(raw['date'], ordinal)
            if (not response.requested_start <= day <= response.requested_end
                    or previous is not None and day <= previous):
                fail('PROVIDER_DATE_ORDER', ordinal)
            previous = day
            fetched_day = datetime.fromisoformat(response.fetched_at).astimezone(timezone(timedelta(hours=8))).date().isoformat()
            if day > fetched_day:
                fail('PROVIDER_FUTURE_OBSERVATION', ordinal)
            if raw['code'] != response.requested_symbol:
                fail('PROVIDER_IDENTITY', ordinal)
            if 'adjustflag' in raw and raw['adjustflag'] != ('2' if response.adjustment == 'FORWARD' else '3'):
                fail('PROVIDER_ADJUSTMENT', ordinal)
            status = raw.get('tradestatus', 'NOT_EXPOSED')
            if status not in ('0', '1', 'NOT_EXPOSED'):
                fail('PROVIDER_TRADE_STATUS', ordinal)
            values = {key: number(raw[key], ordinal, key) for key in ('open', 'high', 'low', 'close', 'preclose')}
            if not values['low'] <= min(values['open'], values['close']) <= max(values['open'], values['close']) <= values['high']:
                fail('OHLC_ORDER', ordinal)
            for key in ('volume', 'amount', 'turn'):
                value = raw.get(key)
                if value is None or value.strip() == '':
                    missing.append(ProviderRowReason(ordinal, day, key, 'NOT_EXPOSED' if value is None else 'EMPTY_PROVIDER_TOKEN'))
                    value = None
                values[key] = number(value, ordinal, key, optional=True)
            pct = raw.get('pctChg')
            if pct is None or pct.strip() == '':
                missing.append(ProviderRowReason(ordinal, day, 'pctChg', 'NOT_EXPOSED' if pct is None else 'EMPTY_PROVIDER_TOKEN'))
            else:
                try:
                    dec = Decimal(pct)
                    if not dec.is_finite() or not math.isfinite(float(dec)):
                        fail('PROVIDER_NUMBER', ordinal)
                except (InvalidOperation, OverflowError, ValueError):
                    fail('PROVIDER_NUMBER', ordinal)
            if status == '0':
                excluded.append(ProviderRowReason(ordinal, day, 'tradestatus', 'SUSPENDED'))
                continue
            locator = f'provider:{ordinal}'
            entity = response.entity
            if entity.kind == 'STOCK':
                points.append(StockHistoryPoint(entity.code, day, values['open'], values['high'], values['low'],
                              values['close'], values['volume'], values['amount'], values['turn'], source_id, response.adjustment, locator))
            else:
                points.append(MarketBenchmarkPoint(entity.code, day, values['close'], source_id, locator))
        synthetic = response.origin == 'SYNTHETIC'
        manifest = ProviderManifest(PROVIDER_SCHEMA, dataset_id, source_id, 'BaoStock',
                     'SYNTHETIC' if synthetic else 'PROVIDER_API', False, 'NOT_AUTHORIZED', previous,
                     response.fetched_at, None, response.adjustment,
                     response.fetched_at if response.adjustment == 'FORWARD' else response.adjustment_vintage,
                     'CNY', 'SHARES', 'CNY', 'PERCENT', (response.entity,), 'BAOSTOCK', '0.9.3',
                     policy.display_enabled, policy.rights_status, policy.restricted, response.origin)
        reasons = ['SYNTHETIC_EXAMPLE' if synthetic else 'PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION']
        state = 'PROTOTYPE' if synthetic else ('PARTIAL' if excluded or missing else 'REAL')
        if excluded: reasons.append('SUSPENDED_ROWS_EXCLUDED')
        if missing: reasons.append('PROVIDER_MISSING_VALUES')
        if not points: state = 'NOT_CONNECTED'; reasons.append('NO_ACTIVE_OBSERVATIONS')
        points = tuple(points)
        capability = DataCapabilityState(state, tuple(reasons), len(points), 1,
                         points[0].date if points else None, points[-1].date if points else None)
        receipt = ProviderReceipt('provider-receipt.v1', response, policy, dataset_id, source_id, previous,
                   UNITS, hashlib.sha256(canonical(asdict(response)).encode('utf8')).hexdigest(), tuple(excluded), tuple(missing))
        return NormalizedDataset(manifest, points, capability, content_digest(manifest, points),
                                 datetime.now(timezone.utc).isoformat(), ADAPTER_VERSION, CONVERSION_VERSION, receipt)


def decode_provider_receipt(raw):
    if not isinstance(raw, Mapping) or set(raw) != {f.name for f in fields(ProviderReceipt)}:
        fail('PROVIDER_RECEIPT')
    raw = dict(raw)
    try:
        raw['response'] = response_value(raw['response']); raw['policy'] = policy_value(raw['policy'])
        raw['declared_units'] = tuple(tuple(pair) for pair in raw['declared_units'])
        for key in ('exclusions', 'missing'):
            raw[key] = tuple(ProviderRowReason(**item) for item in raw[key])
        return ProviderReceipt(**raw)
    except (TypeError, KeyError, ValueError):
        fail('PROVIDER_RECEIPT')


def check_provider_dataset(dataset):
    if (type(dataset) is not NormalizedDataset or type(dataset.source_receipt) is not ProviderReceipt
            or type(dataset.manifest) is not ProviderManifest or type(dataset.points) is not tuple):
        fail('PROVIDER_RECEIPT')
    receipt = dataset.source_receipt
    expected = BaoStockAdapter().convert(receipt.response, dataset_id=receipt.dataset_id,
                                         source_id=receipt.source_id, policy=receipt.policy)
    imported_at = timestamp(dataset.imported_at)
    if datetime.fromisoformat(imported_at) < datetime.fromisoformat(receipt.response.fetched_at):
        fail('PROVIDER_IMPORT_TIME')
    expected = replace(expected, imported_at=imported_at)
    # Python equates True with 1; canonical encoding deliberately does not.
    if dataset != expected or canonical(asdict(dataset)) != canonical(asdict(expected)):
        fail('PROVIDER_DATASET_MISMATCH')
