"""Entirely invented records; never fetch market data or require the SDK."""
from dataclasses import asdict, replace
import importlib
from pathlib import Path
import sys
import unittest


FIELDS = ('date', 'code', 'open', 'high', 'low', 'close', 'preclose', 'volume',
          'amount', 'adjustflag', 'turn', 'tradestatus', 'pctChg')


def response(**changes):
    value = dict(schema_version='baostock-response.v1', provider='BAOSTOCK', provider_version='0.9.3',
                 endpoint='public-api.baostock.com:10030',
                 entity=dict(code='000001', name='Invented test stock', kind='STOCK'),
                 requested_symbol='sz.000001', received_symbol='sz.000001',
                 received_name='Invented test stock', received_kind='STOCK',
                 requested_start='2026-01-01', requested_end='2026-01-03',
                 fetched_at='2026-01-04T00:00:00+00:00', adjustment='RAW',
                 adjustment_vintage='2026-01-04T00:00:00+00:00',
                 response_adjustflag='', error_code='0', origin='SYNTHETIC',
                 single_page_complete=True, fields=list(FIELDS),
                 rows=[['2026-01-02', 'sz.000001', '10', '12', '9', '11', '10',
                        '1234', '13574', '3', '1.5', '1', '10']])
    value.update(changes)
    return value


def owner(test):
    path = Path(__file__).resolve().parents[1] / 'data/byod/baostock_adapter.py'
    test.assertTrue(path.is_file(), 'expected explicit provider adapter')
    return importlib.import_module('data.byod.baostock_adapter')


def convert(test, raw=None, **policy):
    module = owner(test)
    return module.BaoStockAdapter().convert(response() if raw is None else raw,
        dataset_id='invented-provider-test', source_id='baostock-test',
        policy=dict(display_enabled=True, rights_status='UNVERIFIED', restricted=False, **policy))


class ProviderAdapterTests(unittest.TestCase):
    def test_explicit_api_receipt_and_synthetic_quality(self):
        data = convert(self)
        self.assertEqual(data.manifest.schema_version, 'byod.provider.v1')
        self.assertFalse(data.manifest.local_use_attested)
        self.assertNotEqual(data.manifest.source_kind, 'LOCAL_BYOD')
        self.assertEqual(data.capability.state, 'PROTOTYPE')
        self.assertTrue(data.source_receipt.policy.display_enabled)
        self.assertEqual(data.source_receipt.policy.rights_status, 'UNVERIFIED')
        self.assertFalse(hasattr(data.source_receipt, 'inode'))
        self.assertTrue(data.points[0].row_locator.startswith('provider:'))
        self.assertNotIn('baostock', sys.modules)

    def test_field_order_and_units_once(self):
        raw = response(); raw['fields'].reverse(); raw['rows'][0].reverse()
        point = convert(self, raw).points[0]
        self.assertEqual((point.volume, point.amount, point.turnover_rate), (1234, 13574, 1.5))

    def test_response_identity_and_metadata_contradictions(self):
        from data.byod import ByodError
        for changes in ({'received_symbol': 'sz.000002'}, {'received_name': 'Other'},
                        {'response_adjustflag': '2'}, {'adjustment': 'FORWARD'}, {'received_kind': 'MARKET_BENCHMARK'}):
            with self.subTest(changes=changes), self.assertRaises(ByodError):
                convert(self, response(**changes))

    def test_row_validation_no_drops(self):
        from data.byod import ByodError
        for field, value in [('code','sz.000002'), ('date','2026-01-04'), ('close','NaN'),
                             ('open','Infinity'), ('low','-1'), ('high','9'),
                             ('volume','-1'), ('amount','-1'), ('turn','-1'), ('adjustflag','2')]:
            raw = response(); raw['rows'][0][FIELDS.index(field)] = value
            with self.subTest(field=field), self.assertRaises(ByodError):
                convert(self, raw)

    def test_duplicates_order_and_width(self):
        from data.byod import ByodError
        for mode in ('duplicate', 'order', 'width', 'duplicate_field'):
            raw = response()
            if mode == 'duplicate': raw['rows'] *= 2
            if mode == 'order':
                raw['rows'].append(list(raw['rows'][0])); raw['rows'][1][0] = '2026-01-01'
            if mode == 'width': raw['rows'][0].pop()
            if mode == 'duplicate_field': raw['fields'][-1] = 'date'
            with self.subTest(mode=mode), self.assertRaises(ByodError): convert(self, raw)

    def test_empty_error_incomplete_rejected(self):
        from data.byod import ByodError
        for changes in ({'rows': []}, {'error_code': '10002007'}, {'single_page_complete': False}):
            with self.subTest(changes=changes), self.assertRaises(ByodError): convert(self, response(**changes))

    def test_suspension_empty_and_zero_do_not_make_observations(self):
        for activity in ('', '0'):
            raw = response(); suspended = list(raw['rows'][0]); suspended[0] = '2026-01-03'
            suspended[2:7] = ['11'] * 5; suspended[7:9] = [activity, activity]
            suspended[10:13] = ['', '0', '']; raw['rows'].append(suspended)
            data = convert(self, raw)
            self.assertEqual(len(data.points), 1)
            excluded = data.source_receipt.exclusions[0]
            self.assertEqual((excluded.date, excluded.reason), ('2026-01-03','SUSPENDED'))
            self.assertEqual(data.source_receipt.response.rows[1][7], activity)

    def test_optional_missing_remains_null_real_zero_remains_zero(self):
        raw = response(); raw['rows'][0][7:9] = ['', '0']; raw['rows'][0][10] = ''
        data = convert(self, raw)
        self.assertIsNone(data.points[0].volume); self.assertEqual(data.points[0].amount, 0)
        self.assertIsNone(data.points[0].turnover_rate)
        self.assertEqual(len(data.source_receipt.missing), 2)

    def test_benchmark_is_not_theme_and_optional_fields_not_invented(self):
        raw = response(entity=dict(code='000300', name='Invented benchmark', kind='MARKET_BENCHMARK'),
                       requested_symbol='sh.000300', received_symbol='sh.000300',
                       received_name='Invented benchmark', received_kind='MARKET_BENCHMARK')
        raw['rows'][0][1] = 'sh.000300'
        for field in ('turn', 'tradestatus', 'adjustflag'):
            index = raw['fields'].index(field); raw['fields'].pop(index); raw['rows'][0].pop(index)
        data = convert(self, raw)
        self.assertEqual(data.points[0].kind, 'MARKET_BENCHMARK')
        self.assertEqual(data.points[0].level, 11)
        self.assertFalse(any(e.kind == 'RESEARCH_THEME' for e in data.manifest.entities))

    def test_disallowed_policy_and_schema_fail_closed(self):
        from data.byod import ByodError
        module = owner(self)
        for policy in (dict(display_enabled=False, rights_status='UNVERIFIED', restricted=False),
                       dict(display_enabled=True, rights_status='RESTRICTED', restricted=False),
                       dict(display_enabled=True, rights_status='UNVERIFIED', restricted=True)):
            with self.assertRaises(ByodError):
                module.BaoStockAdapter().convert(response(), dataset_id='test', source_id='test', policy=policy)
        for changes in ({'origin':'LOCAL_BYOD'}, {'provider_version':'unknown'}, {'extra':'bad'}):
            with self.assertRaises(ByodError): convert(self, response(**changes))

    def test_deterministic_receipt_and_digest(self):
        first, second = convert(self), convert(self)
        self.assertEqual(first.source_receipt, second.source_receipt)
        self.assertEqual(first.content_digest, second.content_digest)
        self.assertEqual(first.manifest.as_of, '2026-01-02')
        self.assertNotEqual(first.manifest.as_of, first.source_receipt.response.requested_end)

    def test_import_time_is_not_historical_fetch_time(self):
        data = convert(self)
        from datetime import datetime
        self.assertGreater(datetime.fromisoformat(data.imported_at),
                           datetime.fromisoformat(data.source_receipt.response.fetched_at))

    def test_fetched_time_cannot_precede_observed_cutoff(self):
        from data.byod import ByodError
        with self.assertRaises(ByodError):
            convert(self, response(fetched_at='2026-01-01T00:00:00+00:00'))

    def test_policy_types_not_truthy_strings(self):
        from data.byod import ByodError
        module = owner(self)
        with self.assertRaises(ByodError):
            module.BaoStockAdapter().convert(response(), dataset_id='test', source_id='test',
                policy=dict(display_enabled='true', rights_status='UNVERIFIED', restricted=False))
