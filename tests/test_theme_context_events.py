"""Invented metadata only; no imports of legacy collectors or databases."""
import copy
import importlib
import unittest


REGISTRY = {
    'official': {'name': 'Example agency', 'type': 'official',
                 'origins': ['https://agency.example'], 'rightsStatus': 'UNVERIFIED'},
    'press': {'name': 'Example press', 'type': 'media',
              'origins': ['https://press.example'], 'rightsStatus': 'UNVERIFIED'},
}


def raw(source='official', **changes):
    value = dict(eventKey='invented-policy', sourceId=source,
                 url=REGISTRY[source]['origins'][0] + '/policy',
                 originalTitle='Invented policy announcement',
                 publishedAt='2026-09-01', precision='date',
                 knownAt='2026-09-01T23:59:59.999999+08:00',
                 retrievedAt='2026-09-11T10:00:00+08:00', eventDate='2026-09-20',
                 entities=[dict(code='000001', name='Synthetic company', type='stock')],
                 themeLinks=[dict(theme='AI', mappingReason='Explicit synthetic policy topic', relevance='HIGH')],
                 statements=[dict(fact='The synthetic event is planned for September 20.', sourceRef=REGISTRY[source]['origins'][0] + '/policy')],
                 sourceContentHash='a' * 64)
    value.update(changes)
    return value


class EventTests(unittest.TestCase):
    def setUp(self):
        try:
            self.events = importlib.import_module('data.theme_context.events')
            self.time = importlib.import_module('data.theme_context.time')
        except ModuleNotFoundError:
            self.fail('Theme Context event/time behavior has not been implemented')

    def normalize(self, value):
        return self.events.normalize_event(value, REGISTRY)

    def select(self, values, day):
        return self.events.select_as_of(values, day, source_registry=REGISTRY)

    def test_three_dates_and_future_event(self):
        e = self.normalize(raw(publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00'))
        self.assertEqual([], self.select([e], '2026-09-01'))
        for day in ('2026-09-05', '2026-09-09'):
            self.assertEqual(e, self.select([e], day)[0]['primary'])
        self.assertEqual('2026-09-20', self.select([self.normalize(raw())], '2026-09-09')[0]['primary']['eventDate'])

    def test_late_publication_not_backdated_by_event_date(self):
        e = self.normalize(raw(publishedAt='2026-09-10', knownAt='2026-09-10T23:59:59.999999+08:00', eventDate='2026-09-08'))
        self.assertEqual([], self.select([e], '2026-09-09'))

    def test_shanghai_boundary_and_strict_time(self):
        e = self.normalize(raw(publishedAt='2026-09-01T16:00:00Z', precision='timestamp', knownAt='2026-09-01T16:00:00Z'))
        self.assertEqual([], self.select([e], '2026-09-01'))
        self.assertEqual(1, len(self.select([e], '2026-09-02')))
        self.assertEqual(8 * 3600, self.time.research_cutoff('2026-09-01').utcoffset().total_seconds())
        for date in ('2026-02-29', '2026-9-01', '', True):
            with self.subTest(date=date), self.assertRaises(ValueError):
                self.time.research_cutoff(date)
        for changes in ({'knownAt': '2026-09-01T12:00:00'}, {'knownAt': '2026-08-01T12:00:00Z'}, {'retrievedAt': '2026-08-01T12:00:00Z'}, {'publishedAt': None}, {'precision': True}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.normalize(raw(**changes))

    def test_revision_and_primary_support_filter_order(self):
        old = self.normalize(raw('press'))
        revision = self.normalize(raw('press', publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00', supersedes=old['recordId'], originalTitle='Corrected synthetic policy', sourceContentHash='b'*64))
        official = self.normalize(raw(publishedAt='2026-09-10', knownAt='2026-09-10T23:59:59.999999+08:00'))
        values = [old, revision, official]
        before = copy.deepcopy(values)
        self.assertEqual(old, self.select(values, '2026-09-01')[0]['primary'])
        middle = self.select(values, '2026-09-09')[0]
        self.assertEqual(revision, middle['primary'])
        self.assertEqual([], middle['supportingRefs'])
        later = self.select(values, '2026-09-10')[0]
        self.assertEqual(official, later['primary'])
        self.assertEqual([revision], later['supportingRefs'])
        self.assertEqual(before, values)

    def test_contradictory_event_keys_rejected(self):
        one = self.normalize(raw())
        for changes in ({'eventDate': '2026-09-21'}, {'entities': [dict(code='000002', name='Different', type='stock')]}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.select([one, self.normalize(raw('press', **changes))], '2026-09-09')

    def test_exact_repeat_identity_excludes_retrieval(self):
        one = self.normalize(raw())
        two = self.normalize(raw(retrievedAt='2026-09-12T10:00:00Z'))
        self.assertEqual(one['recordId'], two['recordId'])
        self.assertEqual(1, len(self.select([one, two], '2026-09-09')))
        self.assertEqual(one['retrievedAt'], self.select([one, two], '2026-09-09')[0]['primary']['retrievedAt'])

    def test_policy_and_schema_fail_closed(self):
        for changes in ({'rightsStatus': 'VERIFIED'}, {'body': 'raw article'}, {'originalTitle': 'x'*301}, {'statements': [dict(fact='x'*241, sourceRef='https://agency.example/policy')]}, {'entities': []}, {'eventKey': True}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.normalize(raw(**changes))
        e = self.normalize(raw())
        with self.assertRaises(ValueError):
            self.events.select_as_of([e], '2026-09-09')
        registry = copy.deepcopy(REGISTRY)
        registry['official']['rightsStatus'] = 'PROHIBITED'
        with self.assertRaises(ValueError):
            self.events.select_as_of([e], '2026-09-09', source_registry=registry)
        registry['official']['rightsStatus'] = 'VERIFIED'
        with self.assertRaises(ValueError):
            self.events.normalize_event(raw(), registry)
        registry['official']['rightsEvidence'] = 'https://agency.example/rights'
        self.assertEqual('VERIFIED', self.events.normalize_event(raw(), registry)['rightsStatus'])

    def test_unsafe_urls_and_untrusted_source_refs(self):
        for url in ('http://agency.example/a', 'https://localhost/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://user@agency.example/a', 'https://agency.example/a#f', 'https://agency.example/\na', 'https://evil.example/a'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.normalize(raw(url=url))
        with self.assertRaises(ValueError):
            self.normalize(raw(statements=[dict(fact='Invented', sourceRef='https://evil.example/a')]))

    def test_bounds_nested_fields_and_no_coercion(self):
        changes = [dict(entities=[dict(code='000001', name='One', type='stock')]*17),
                   dict(themeLinks=[dict(theme='AI', mappingReason='Reason', relevance='HIGH')]*9),
                   dict(statements=[dict(fact='Fact', sourceRef='https://agency.example/policy')]*13),
                   dict(entities=[dict(code=True, name='One', type='stock')]),
                   dict(entities=[dict(code='000001', name='One', type='stock', secret='bad')]),
                   dict(url='https://agency.example/'+'a'*2048)]
        for change in changes:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.normalize(raw(**change))

    def test_unknown_registry_fields_and_unhashable_source_rejected(self):
        with self.assertRaises(ValueError):
            self.normalize(raw(sourceId=[]))
        registry = copy.deepcopy(REGISTRY)
        registry['official']['token'] = 'not-allowed'
        with self.assertRaises(ValueError):
            self.events.normalize_event(raw(), registry)

    def test_timestamp_precision_rejects_normalized_overflow(self):
        for value in ('2026-09-01T16:00:00+01:99', '2026-09-01T25:00:00Z'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.normalize(raw(knownAt=value))

    def test_future_contradiction_does_not_enrich_past(self):
        old = self.normalize(raw())
        future = self.normalize(raw('press', eventDate='2026-09-21', publishedAt='2026-09-10', knownAt='2026-09-10T23:59:59.999999+08:00'))
        self.assertEqual(old, self.select([old, future], '2026-09-09')[0]['primary'])
        with self.assertRaises(ValueError):
            self.select([old, future], '2026-09-10')


if __name__ == '__main__':
    unittest.main()
