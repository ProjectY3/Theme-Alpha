"""Published JSON tests use only synthetic metadata and temporary directories."""
import copy
import importlib
import json
from pathlib import Path
import tempfile
import unittest
from datetime import timedelta
from test_theme_context_events import REGISTRY, raw
from test_theme_context_price import membership_bytes, fixture
from data.theme_context.events import normalize_event
from data.theme_context.time import day


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        try:
            self.snapshot = importlib.import_module('data.theme_context.snapshot')
            self.publication = importlib.import_module('data.theme_context.publication')
            self.price = importlib.import_module('data.theme_context.price')
            self.membership = importlib.import_module('data.theme_context.membership')
        except ModuleNotFoundError:
            self.fail('T2 snapshot/publication behavior missing')
        self.member = self.membership.load_membership(membership_bytes(), 'AI', '2026-06-08')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def build(self, events=None, as_of='2026-09-09', window=90):
        price = self.price.calculate(self.member, *fixture(), as_of, publication_revision=4, publication_digest='a'*64)
        return self.snapshot.build_snapshot(self.member, price, events or [], REGISTRY, as_of, window=window, published_at='2026-09-11T10:00:00+08:00')

    def read(self, as_of=None, registry=None):
        return self.publication.read_snapshot(self.root, 'AI', as_of, membership=self.member, source_registry=REGISTRY if registry is None else registry)

    def test_windows_time_first_and_future_watch(self):
        for window in (30, 60, 90):
            first = (day('2026-09-09') - timedelta(days=window-1)).isoformat()
            previous = (day(first)-timedelta(days=1)).isoformat()
            events = [normalize_event(raw(eventKey=d, publishedAt=d, knownAt=d+'T23:59:59.999999+08:00'), REGISTRY) for d in (first, previous)]
            result = self.build(events, window=window)
            self.assertEqual(1, len(result['catalysts']))
            self.assertEqual(first, result['catalysts'][0]['eventKey'])
            self.assertEqual(1, len(result['watchNext']))
        self.assertEqual('2026-06-12', (day('2026-09-09')-timedelta(days=89)).isoformat())

    def test_three_dates_and_no_automatic_theme_link(self):
        event = normalize_event(raw(publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00'), REGISTRY)
        for d, count in [('2026-09-01', 0), ('2026-09-05', 1), ('2026-09-09', 1)]:
            self.assertEqual(count, len(self.build([event], d)['catalysts']))
        other = normalize_event(raw(themeLinks=[dict(theme='medical', mappingReason='Different topic', relevance='HIGH')]), REGISTRY)
        self.assertEqual([], self.build([other])['catalysts'])

    def test_atomic_exact_historical_and_latest_read(self):
        self.assertIsNone(self.read())
        one = self.build(as_of='2026-09-05')
        two = self.build()
        self.publication.publish_snapshot(self.root, one, membership=self.member, source_registry=REGISTRY)
        self.publication.publish_snapshot(self.root, two, membership=self.member, source_registry=REGISTRY)
        before = {p.name:p.read_bytes() for p in self.root.iterdir()}
        self.assertEqual(one, self.read('2026-09-05'))
        self.assertEqual(two, self.read())
        self.assertIsNone(self.read('2026-09-01'))
        self.assertEqual(before, {p.name:p.read_bytes() for p in self.root.iterdir()})
        bad = copy.deepcopy(two); bad['body'] = 'not permitted'
        with self.assertRaises(ValueError):
            self.publication.publish_snapshot(self.root, bad, membership=self.member, source_registry=REGISTRY)
        self.assertEqual(two, self.read())

    def test_corrupt_policy_membership_and_paths_fail_closed(self):
        value = self.build([normalize_event(raw(), REGISTRY)])
        self.publication.publish_snapshot(self.root, value, membership=self.member, source_registry=REGISTRY)
        revoked = copy.deepcopy(REGISTRY); revoked['official']['rightsStatus'] = 'PROHIBITED'
        with self.assertRaises(ValueError): self.read(registry=revoked)
        for name in ('../AI', '/AI', 'unknown'):
            with self.assertRaises(ValueError):
                self.publication.read_snapshot(self.root, name, None, membership=self.member, source_registry=REGISTRY)
        self.member['digest'] = 'b'*64
        with self.assertRaises(ValueError): self.read()
        self.member['digest'] = value['membership']['digest']
        for p in self.root.glob('snapshot-*.json'):
            p.write_text('{}', encoding='utf-8')
        with self.assertRaises(ValueError): self.read()

    def test_missing_price_does_not_suppress_events(self):
        prices = self.price.calculate(self.member, [], [], None, '2026-09-09', publication_revision=4, publication_digest='a'*64)
        for records, status in [([], 'MISSING'), ([normalize_event(raw(), REGISTRY)], 'PARTIAL')]:
            result = self.snapshot.build_snapshot(self.member, prices, records, REGISTRY, '2026-09-09', published_at='2026-09-11T10:00:00+08:00')
            self.assertEqual(status, result['status'])
            self.assertIsNone(result['priceObservedDate'])

    def test_retained_publication_health_is_not_silently_healthy(self):
        prices = self.price.calculate(self.member, *fixture(), '2026-09-09', publication_revision=4, publication_digest='a'*64)
        value = self.snapshot.build_snapshot(self.member, prices, [], REGISTRY, '2026-09-09', published_at='2026-09-11T10:00:00+08:00', source_health=dict(stale=True, updateFailed=True))
        self.assertEqual('STALE', value['sourceFreshness']['state'])
        self.assertTrue(value['sourceFreshness']['updateFailed'])
        self.publication.publish_snapshot(self.root, value, membership=self.member, source_registry=REGISTRY)
        self.assertEqual(value, self.read())

    def test_failed_commit_preserves_old_index_and_bytes_digest(self):
        from unittest.mock import patch
        import hashlib
        old = self.build(as_of='2026-09-05')
        self.publication.publish_snapshot(self.root, old, membership=self.member, source_registry=REGISTRY)
        index_before = (self.root/'index-AI.json').read_bytes()
        with patch('data.theme_context.publication.os.replace', side_effect=OSError('synthetic failure')):
            with self.assertRaisesRegex(ValueError, '^CONTEXT_PUBLICATION_FAILED$'):
                self.publication.publish_snapshot(self.root, self.build(), membership=self.member, source_registry=REGISTRY)
        self.assertEqual(index_before, (self.root/'index-AI.json').read_bytes())
        self.assertEqual(old, self.read())
        for p in self.root.glob('snapshot-*.json'):
            self.assertEqual(p.stem.removeprefix('snapshot-'), hashlib.sha256(p.read_bytes()).hexdigest())
        self.assertFalse((self.root/'.publish.lock').exists())

    def test_revision_roundtrip(self):
        old = normalize_event(raw(), REGISTRY)
        revised = normalize_event(raw(publishedAt='2026-09-05', knownAt='2026-09-05T23:59:59.999999+08:00', supersedes=old['recordId'], originalTitle='Corrected invented policy'), REGISTRY)
        value = self.build([old, revised])
        self.assertEqual(revised['recordId'], value['catalysts'][0]['primaryRecordId'])
        self.publication.publish_snapshot(self.root, value, membership=self.member, source_registry=REGISTRY)
        self.assertEqual(value, self.read())

    def test_one_event_summary_preserves_bounded_statements(self):
        event = normalize_event(raw(statements=[dict(fact='First synthetic source fact.', sourceRef='https://agency.example/policy'), dict(fact='Second synthetic source fact.', sourceRef='https://agency.example/policy')]), REGISTRY)
        value = self.build([event])
        self.assertEqual(1, len(value['catalysts']))
        self.assertEqual(event['statements'][0]['fact'], value['catalysts'][0].get('summary'))
        self.assertEqual(event['statements'], value['catalysts'][0]['statements'])
        self.publication.publish_snapshot(self.root, value, membership=self.member, source_registry=REGISTRY)
        for mutate in ('source', 'metric', 'summary', 'schema'):
            bad = copy.deepcopy(value)
            if mutate == 'source': bad['sourceRefs'][0]['sourceId'] = 'unknown'
            if mutate == 'metric': bad['priceParticipation']['medianReturn20']['secretPath'] = 'not-allowed'
            if mutate == 'summary': bad['catalysts'][0]['statements'][0]['fact'] = 'Unsupported altered claim'
            if mutate == 'schema': bad['schemaVersion'] = 'future'
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                self.publication.publish_snapshot(self.root, bad, membership=self.member, source_registry=REGISTRY)
        self.assertEqual(value, self.read())


if __name__ == '__main__':
    unittest.main()
