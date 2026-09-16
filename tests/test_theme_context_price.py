"""Invented calendar/series, never real publication data."""
import copy
import importlib
import json
import unittest
from datetime import date, timedelta


def membership_bytes():
    return json.dumps(dict(theme_name='AI', display_name='Synthetic sample', description='Test', index_method='equal_weight', stocks=[dict(code=f'{i:06}', name=f'Synthetic {i}', market='sz') for i in range(1, 5)])).encode()


def fixture():
    dates = [(date(2026, 8, 10) + timedelta(days=i)).isoformat() for i in range(21)]
    def series(code, last):
        return dict(code=code, adjustment='RAW', vintage='2026-08-01T00:00:00+08:00', source='synthetic', points=[dict(date=d, close=last if d == dates[-1] else 100, valid=True, suspended=False) for d in dates])
    stocks = [series('000001', 120), series('000002', 100), series('000003', 150), series('999999', 200)]
    stocks[2]['points'].pop(4)
    return dates, stocks, series('000300', 110)


class PriceTests(unittest.TestCase):
    def setUp(self):
        try:
            self.price = importlib.import_module('data.theme_context.price')
            self.membership = importlib.import_module('data.theme_context.membership')
        except ModuleNotFoundError:
            self.fail('T2 price and membership behavior missing')
        self.member = self.membership.load_membership(membership_bytes(), 'AI', '2026-06-08')

    def calculate(self, dates, stocks, benchmark, as_of='2026-09-01'):
        return self.price.calculate(self.member, dates, stocks, benchmark, as_of, publication_revision=4, publication_digest='a'*64)

    def test_common_endpoints_median_denominator(self):
        result = self.calculate(*fixture())
        self.assertEqual((4, 2), (result['eligibleCount'], result['availableCount']))
        self.assertAlmostEqual(.1, result['medianReturn20']['value'])
        self.assertEqual(.5, result['outperformFraction']['value'])
        self.assertEqual(2, result['medianReturn20']['validCount'])
        self.assertEqual('2026-08-30', result['priceObservedDate'])
        self.assertFalse(self.member['membershipHistoryVerified'])

    def test_tie_future_point_and_singleton(self):
        dates, stocks, benchmark = fixture()
        stocks[0]['points'][-1]['close'] = 110
        stocks[1]['points'][-1]['close'] = 110
        before = self.calculate(dates, stocks, benchmark)
        self.assertEqual(0, before['outperformFraction']['value'])
        stocks[0]['points'].append(dict(date='2026-09-10', close=9999, valid=True, suspended=False))
        self.assertEqual(before, self.calculate(dates, stocks, benchmark))
        stocks.pop(1)
        self.assertEqual(1, self.calculate(dates, stocks, benchmark)['availableCount'])

    def test_missing_invalid_suspended_and_future_vintage(self):
        for change in ('nan', 'zero', 'duplicate', 'suspended', 'quality', 'vintage', 'basis'):
            dates, stocks, benchmark = fixture()
            for stock in stocks[:2]:
                p = stock['points'][5]
                if change == 'nan': p['close'] = float('nan')
                if change == 'zero': p['close'] = 0
                if change == 'duplicate': stock['points'].append(copy.deepcopy(p))
                if change == 'suspended': p['suspended'] = True
                if change == 'quality': p['valid'] = False
                if change == 'vintage': stock.update(adjustment='FORWARD', vintage='2026-09-09T10:00:00+08:00')
                if change == 'basis': stock['adjustment'] = 'BACKWARD'
            with self.subTest(change=change):
                result = self.calculate(dates, stocks, benchmark)
                self.assertEqual(0, result['availableCount'])
                self.assertIsNone(result['medianReturn20']['value'])
        dates, stocks, benchmark = fixture()
        for missing in ([], dates[:20]):
            self.assertIsNone(self.calculate(missing, stocks, benchmark)['outperformFraction']['value'])
        benchmark['points'].pop()
        self.assertIsNone(self.calculate(dates, stocks, benchmark)['outperformFraction']['value'])

    def test_membership_closed_unique_and_revision(self):
        for name in ('../AI', 'invented'):
            with self.assertRaises(ValueError):
                self.membership.load_membership(membership_bytes(), name, '2026-06-08')
        raw = json.loads(membership_bytes())
        raw['stocks'].append(raw['stocks'][0])
        with self.assertRaises(ValueError):
            self.membership.load_membership(json.dumps(raw).encode(), 'AI', '2026-06-08')
        self.member['revisionDate'] = '2026-09-09'
        with self.assertRaises(ValueError):
            self.calculate(*fixture())

    def test_real_immutable_projection_adapter_with_invented_receipts(self):
        from pathlib import Path
        import tempfile
        from test_byod_provider_view import fixture as provider_fixture
        from data.byod.provider_publication import make_publication, describe
        from dataclasses import replace
        with tempfile.TemporaryDirectory() as root:
            config, generation = provider_fixture(Path(root), n=25)
            publication = make_publication(describe(config), generation, 1, config)
            member = copy.deepcopy(self.member); member['revisionDate'] = '2025-01-01'
            early = self.price.from_publication(publication, config, member, '2026-03-01')
            self.assertEqual(0, early['availableCount'])
            self.assertTrue(any(e['reason'] == 'VINTAGE_NOT_KNOWN' for e in early['exclusions']))
            current = self.price.from_publication(publication, config, member, '2026-09-09')
            self.assertEqual(2, current['availableCount'])
            self.assertEqual('2026-01-25', current['priceObservedDate'])
            with self.assertRaises(Exception):
                self.price.from_publication(publication, replace(config, policy=replace(config.policy, display_enabled=False)), member, '2026-09-09')


if __name__ == '__main__':
    unittest.main()
