"""Synthetic four-clock contract; no real stores, events, or provider requests."""
import copy
import inspect
import io
import json
import hashlib
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from data.theme_context import price, publication, snapshot, update
from data.theme_context.events import normalize_event
from data.theme_context.membership import load_membership
from test_theme_context_events import REGISTRY, raw
from test_theme_context_price import fixture, membership_bytes


def inputs():
    # Invented daily calendar, deliberately including a future market row.
    dates = [(date(2026, 8, 20) + timedelta(days=i)).isoformat() for i in range(22)]
    def series(code, end, adjustment):
        return dict(code=code, adjustment=adjustment,
                    vintage='2026-09-09T17:03:00Z', source='synthetic',
                    points=[dict(date=d, close=end if d == '2026-09-09' else
                                 99999 if d == '2026-09-10' else 100,
                                 valid=True, suspended=False) for d in dates])
    return dates, [series('000001', 120, 'FORWARD'), series('000002', 100, 'FORWARD')], series('000300', 110, 'RAW')


class TimeContractTests(unittest.TestCase):
    def setUp(self):
        self.member = load_membership(membership_bytes(), 'AI', '2026-06-08')

    def calculate(self, *, research='2026-09-10', market='2026-09-09', values=None, **kwargs):
        self.assertIn('research_as_of', inspect.signature(price.calculate).parameters,
                      'price boundary must explicitly separate research and market cutoffs')
        self.assertIn('market_data_cutoff', inspect.signature(price.calculate).parameters)
        return price.calculate(self.member, *(inputs() if values is None else values),
                               research_as_of=research, market_data_cutoff=market,
                               publication_revision=4, publication_digest='a'*64, **kwargs)

    def build(self, result, events=()):
        return snapshot.build_snapshot(self.member, result, list(events), REGISTRY,
                                       result['asOf'], published_at='2026-09-12T00:00:00+08:00')

    def test_two_cutoffs_admit_actual_vintage_but_never_future_prices(self):
        values = inputs(); before = copy.deepcopy(values)
        result = self.calculate(values=values)
        self.assertEqual('theme-cross-section.v2', result['calculationVersion'])
        self.assertEqual(('2026-09-10', '2026-09-09', '2026-09-09'),
                         (result['researchAsOf'], result['requestedMarketDataCutoff'], result['marketDataAsOf']))
        self.assertEqual(result['researchAsOf'], result['asOf'])
        self.assertEqual(result['marketDataAsOf'], result['priceObservedDate'])
        self.assertEqual(('2026-08-20', 4, 2), (result['windowStart'], result['eligibleCount'], result['availableCount']))
        self.assertAlmostEqual(.1, result['medianReturn20']['value'])
        self.assertEqual(.5, result['outperformFraction']['value'])
        for name in ('medianReturn20', 'outperformFraction'):
            for key in ('researchAsOf', 'marketDataAsOf', 'requestedMarketDataCutoff', 'asOf'):
                self.assertEqual(result[key], result[name][key])
        self.assertEqual(before, values)

    def test_same_actual_vintage_excluded_at_prior_research_day(self):
        result = self.calculate(research='2026-09-09')
        self.assertEqual(0, result['availableCount'])
        self.assertIsNone(result['marketDataAsOf'])
        self.assertIsNone(result['priceObservedDate'])
        self.assertEqual('2026-09-09', result['requestedMarketDataCutoff'])
        self.assertEqual(['VINTAGE_NOT_KNOWN']*2, [e['reason'] for e in result['exclusions'][:2]])

    def test_market_cutoff_is_not_an_observation_or_latest_fallback(self):
        dates, stocks, benchmark = inputs()
        for item in stocks:
            item['points'] = [p for p in item['points'] if p['date'] != '2026-09-09']
        result = self.calculate(values=(dates, stocks, benchmark))
        self.assertEqual(0, result['availableCount'])
        self.assertIsNone(result['marketDataAsOf'])
        self.assertIsNone(result['medianReturn20']['value'])

    def test_invalid_future_and_disagreeing_input_aliases_rejected(self):
        self.calculate()  # Ensure failures below exercise an implemented boundary.
        for changes in (dict(market='2026-09-11'), dict(market='2026-9-09'),
                        dict(research=True), dict(as_of='2026-09-09')):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.calculate(**changes)
        self.assertEqual(self.calculate(), self.calculate(as_of='2026-09-10'))

    def test_deterministic_default_benchmark_only_and_nontrading_day(self):
        result = self.calculate(market=None)
        self.assertEqual('2026-09-10', result['requestedMarketDataCutoff'])
        self.assertEqual('2026-09-10', result['marketDataAsOf'])
        dates, stocks, benchmark = inputs()
        missing = self.calculate(values=(dates, [], benchmark))
        self.assertEqual(0, missing['availableCount'])
        self.assertIsNone(missing['marketDataAsOf'])
        # September10 explicitly nontrading in this invented calendar.
        weekend = self.calculate(market='2026-09-10', values=(dates[:-1], stocks, benchmark))
        self.assertEqual('2026-09-09', weekend['marketDataAsOf'])
        self.assertEqual('2026-09-10', weekend['requestedMarketDataCutoff'])

    def test_versioned_snapshot_four_times_and_announced_future_event(self):
        event = normalize_event(raw(publishedAt='2026-09-10', knownAt='2026-09-10T23:59:59.999999+08:00'), REGISTRY)
        before = copy.deepcopy(event)
        older = self.build(self.calculate(research='2026-09-09'), [event])
        self.assertEqual([], older['catalysts'])
        current = self.build(self.calculate(), [event])
        self.assertEqual('theme-context.v2', current['schemaVersion'])
        self.assertEqual('2026-09-10', current['researchAsOf'])
        self.assertEqual(current['researchAsOf'], current['snapshotAsOf'])
        self.assertEqual(current['researchAsOf'], current['requestedAsOf'])
        self.assertEqual('2026-09-09', current['marketDataAsOf'])
        self.assertEqual('2026-09-10T23:59:59.999999+08:00', current['catalysts'][0]['knownAt'])
        self.assertEqual('2026-09-20', current['catalysts'][0]['eventDate'])
        self.assertEqual('ANNOUNCED', current['watchNext'][0]['state'])
        self.assertEqual(before, event)
        self.assertEqual(current, snapshot.validate_snapshot(current, self.member, REGISTRY))

    def test_tampered_date_aliases_and_version_mix_fail_closed(self):
        value = self.build(self.calculate())
        mutations = [((), k, '2026-09-08') for k in
                     ('requestedAsOf', 'snapshotAsOf', 'researchAsOf', 'marketDataAsOf', 'priceObservedDate', 'requestedMarketDataCutoff')]
        mutations += [(('priceParticipation',), k, '2026-09-08') for k in
                      ('asOf', 'researchAsOf', 'marketDataAsOf', 'priceObservedDate', 'requestedMarketDataCutoff')]
        mutations += [(('priceParticipation', metric), k, '2026-09-08')
                      for metric in ('medianReturn20', 'outperformFraction')
                      for k in ('asOf', 'researchAsOf', 'marketDataAsOf', 'requestedMarketDataCutoff')]
        mutations += [((), 'schemaVersion', 'theme-context.v1'),
                      ((), 'schemaVersion', 'theme-context.v99'),
                      (('priceParticipation',), 'calculationVersion', 'theme-cross-section.v1')]
        for path, key, changed in mutations:
            bad = copy.deepcopy(value); target = bad
            for part in path: target = target[part]
            target[key] = changed
            with self.subTest(path=path, key=key), self.assertRaises(ValueError):
                snapshot.validate_snapshot(bad, self.member, REGISTRY)

    def test_existing_publication_date_cannot_be_overwritten(self):
        # Exercisable before the new time API: catch current historical index rewrite.
        legacy = price.calculate(self.member, *fixture(), '2026-09-09', publication_revision=4, publication_digest='a'*64)
        value = snapshot.build_snapshot(self.member, legacy, [], REGISTRY, '2026-09-09', published_at='2026-09-11T00:00:00+08:00')
        changed = snapshot.build_snapshot(self.member, legacy, [], REGISTRY, '2026-09-09', published_at='2026-09-12T00:00:00+08:00')
        with tempfile.TemporaryDirectory() as root:
            publication.publish_snapshot(root, value, membership=self.member, source_registry=REGISTRY)
            saved = {p.name: p.read_bytes() for p in Path(root).iterdir()}
            with self.assertRaises(ValueError):
                publication.publish_snapshot(root, changed, membership=self.member, source_registry=REGISTRY)
            self.assertEqual(saved, {p.name: p.read_bytes() for p in Path(root).iterdir()})
            publication.publish_snapshot(root, value, membership=self.member, source_registry=REGISTRY)
            self.assertEqual(saved, {p.name: p.read_bytes() for p in Path(root).iterdir()})

    def test_fresh_root_required_and_legacy_roundtrip_unchanged(self):
        self.assertIn('require_new_root', inspect.signature(publication.publish_snapshot).parameters,
                      'new time publication must be able to require a previously absent root')
        value = self.build(self.calculate())
        with tempfile.TemporaryDirectory() as root:
            new = Path(root)/'new-current'
            publication.publish_snapshot(new, value, membership=self.member, source_registry=REGISTRY, require_new_root=True)
            self.assertEqual(value, publication.read_snapshot(new, 'AI', '2026-09-10', membership=self.member, source_registry=REGISTRY))
            before = {p.name:p.read_bytes() for p in new.iterdir()}
            with self.assertRaises(ValueError):
                publication.publish_snapshot(new, value, membership=self.member, source_registry=REGISTRY, require_new_root=True)
            self.assertEqual(before, {p.name:p.read_bytes() for p in new.iterdir()})
            old = price.calculate(self.member, *fixture(), '2026-09-09', publication_revision=4, publication_digest='a'*64)
            self.assertEqual('theme-cross-section.v1', old['calculationVersion'])
            self.assertNotIn('researchAsOf', old)
            legacy = self.build(old)
            self.assertEqual('theme-context.v1', legacy['schemaVersion'])
            self.assertEqual(legacy, snapshot.validate_snapshot(legacy, self.member, REGISTRY))
            publication.publish_snapshot(root, legacy, membership=self.member, source_registry=REGISTRY)
            old_bytes = {p.name:p.read_bytes() for p in Path(root).glob('*.json')}
            self.assertEqual(legacy, publication.read_snapshot(root, 'AI', '2026-09-09', membership=self.member, source_registry=REGISTRY))
            self.assertIsNone(publication.read_snapshot(root, 'AI', '2026-09-08', membership=self.member, source_registry=REGISTRY))
            self.assertEqual(old_bytes, {p.name:p.read_bytes() for p in Path(root).glob('*.json')})
            for field in ('researchAsOf', 'marketDataAsOf', 'requestedMarketDataCutoff'):
                mixed = copy.deepcopy(legacy); mixed[field] = '2026-09-09'
                with self.subTest(field=field), self.assertRaises(ValueError):
                    snapshot.validate_snapshot(mixed, self.member, REGISTRY)

    def test_manifest_not_configuration_vintage_and_market_forwarding(self):
        from dataclasses import replace
        from test_byod_provider_view import fixture as provider_fixture
        from data.byod.provider_publication import make_publication, describe
        self.assertIn('research_as_of', inspect.signature(price.from_publication).parameters,
                      'publication adapter must forward both cutoffs')
        with tempfile.TemporaryDirectory() as root:
            config, generation = provider_fixture(Path(root), n=25)
            pub = make_publication(describe(config), generation, 1, config)
            member = copy.deepcopy(self.member); member['revisionDate'] = '2025-01-01'
            # Synthetic manifest is July1; requested config says January1.
            config = replace(config, adjustment_vintage='2026-01-01T00:00:00+00:00')
            old = price.from_publication(pub, config, member, research_as_of='2026-03-01', market_data_cutoff='2026-01-25')
            self.assertEqual(0, old['availableCount'])
            self.assertTrue(any(e['reason'] == 'VINTAGE_NOT_KNOWN' for e in old['exclusions']))
            current = price.from_publication(pub, config, member, research_as_of='2026-07-02', market_data_cutoff='2026-01-24')
            self.assertEqual(2, current['availableCount'])
            self.assertEqual('2026-01-24', current['marketDataAsOf'])

    def test_cli_explicit_time_flags_supported_without_running_publication(self):
        output = io.StringIO()
        with redirect_stdout(output), self.assertRaises(SystemExit) as raised:
            update.main(['--help'])
        self.assertEqual(0, raised.exception.code)
        self.assertIn('--research-as-of', output.getvalue())
        self.assertIn('--market-data-cutoff', output.getvalue())

    def test_frozen_legacy_shape_reads_without_new_builder_or_rewrite(self):
        from data.theme_context.models import canonical, digest
        # Literal old v1 shape, independent of the modified price/snapshot builders.
        context = dict(asOf='2026-09-09', calculationVersion='theme-cross-section.v1',
                       source=dict(publicationRevision=4, publicationDigest='a'*64))
        legacy_price = dict(eligibleCount=4, availableCount=0,
                            medianReturn20=dict(value=None, validCount=0, **context),
                            outperformFraction=dict(value=None, validCount=0, **context),
                            exclusions=[dict(code=f'{i:06}', reason='CALENDAR_INCOMPLETE') for i in range(1, 5)],
                            priceObservedDate=None, windowStart=None, adjustmentBasis=None, **context)
        legacy = dict(schemaVersion='theme-context.v1', theme=dict(id='AI', name='Synthetic sample'),
                      requestedAsOf='2026-09-09', snapshotAsOf='2026-09-09', priceObservedDate=None,
                      publishedAt='2026-09-11T10:00:00+08:00',
                      sourceFreshness=dict(state='AS_OF', asOf='2026-09-09', stale=False, updateFailed=False),
                      status='MISSING', membership=self.member, priceParticipation=legacy_price,
                      marketBehavior=None, catalysts=[], risks=[], watchNext=[],
                      coverage=dict(eligibleCount=4, availableCount=0, eventWindowDays=90,
                                    eventWindowStart='2026-06-12', eventCount=0, fundFlow='MISSING',
                                    themeIndex='MISSING', news='MISSING', membership='PARTIAL'),
                      sourceRefs=[], methodVersion='theme-context.v1', sourcePolicyDigest=digest(REGISTRY))
        encoded = canonical(legacy).encode('utf-8'); hash_ = hashlib.sha256(encoded).hexdigest()
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            (root/f'snapshot-{hash_}.json').write_bytes(encoded)
            index = dict(schemaVersion='theme-context-index.v1', theme='AI', snapshots={'2026-09-09':hash_}, latest='2026-09-09')
            (root/'index-AI.json').write_bytes(canonical(index).encode('utf-8'))
            before = {p.name:p.read_bytes() for p in root.iterdir()}
            self.assertEqual(legacy, publication.read_snapshot(root, 'AI', '2026-09-09', membership=self.member, source_registry=REGISTRY))
            self.assertEqual(before, {p.name:p.read_bytes() for p in root.iterdir()})

    def test_configured_coverage_and_outperformance_have_distinct_denominators(self):
        member = json.loads(membership_bytes())
        member['stocks'] = [dict(code=f'{i:06}', name=f'Synthetic {i}', market='sz') for i in range(1, 92)]
        self.member = load_membership(json.dumps(member).encode(), 'AI', '2026-06-08')
        result = self.calculate()
        self.assertEqual((91, 2), (result['eligibleCount'], result['availableCount']))
        self.assertEqual(.5, result['outperformFraction']['value'])
        self.assertEqual(89, len(result['exclusions']))
        # Ties still do not outperform: both members exactly equal benchmark.
        dates, stocks, benchmark = inputs()
        for stock in stocks:
            next(p for p in stock['points'] if p['date'] == '2026-09-09')['close'] = 110
        self.assertEqual(0, self.calculate(values=(dates, stocks, benchmark))['outperformFraction']['value'])

    def test_cli_invalid_or_conflicting_times_reject_before_any_file_read(self):
        base = ['--context-root', 'not-used', '--source-policy', 'not-used',
                '--membership', 'not-used', '--membership-revision', '2026-01-01',
                '--provider-config', 'not-used', '--events', 'not-used', '--theme', 'AI',
                '--published-at', '2026-09-12T00:00:00+08:00']
        for flags in (['--as-of', '2026-09-09', '--as-of', '2026-09-10'],
                      ['--as-of', '2026-09-09', '--research-as-of', '2026-09-10'],
                      ['--research-as-of', '2026-09-10', '--market-data-cutoff', '2026-09-11'],
                      ['--research-as-of', '2026-09-10', '--research-as-of', '2026-09-09'],
                      ['--research-as-of', '2026-09-10', '--market-data-cutoff', '2026-09-09', '--market-data-cutoff', '2026-09-08'],
                      ['--as-of', '2026-9-10'], []):
            output = io.StringIO()
            with self.subTest(flags=flags), redirect_stderr(output), patch.object(Path, 'open', side_effect=AssertionError('unexpected input read')) as opened:
                with self.assertRaises(SystemExit) as raised:
                    update.main(base + flags)
                self.assertEqual(2, raised.exception.code)
                self.assertIn('CONTEXT_TIME_INPUT', output.getvalue())
                opened.assert_not_called()

    def test_cli_publishes_synthetic_versioned_new_root_with_stale_health(self):
        from dataclasses import replace
        from types import SimpleNamespace
        from test_byod_provider_view import fixture as provider_fixture
        from data.byod.provider_publication import describe, make_publication
        from data.theme_context.models import canonical
        from data.theme_context.store import EventStore
        self.assertIn('research_as_of', inspect.signature(price.from_publication).parameters)
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            (root/'provider').mkdir()
            config, generation = provider_fixture(root/'provider', n=25)
            pub = make_publication(describe(config), generation, 1, config)
            policy = root/'policy.json'; policy.write_text(canonical(REGISTRY), encoding='utf-8')
            members = root/'members.json'; members.write_bytes(membership_bytes())
            events = root/'events.json'; EventStore(events, source_registry=REGISTRY).initialize()
            target = root/'new-context'
            argv = ['--context-root', str(target), '--source-policy', str(policy),
                    '--membership', str(members), '--membership-revision', '2025-01-01',
                    '--provider-config', 'synthetic-not-read', '--events', str(events), '--theme', 'AI',
                    '--research-as-of', '2026-07-02', '--as-of', '2026-07-02',
                    '--market-data-cutoff', '2026-01-24', '--published-at', '2026-09-12T00:00:00+08:00']
            with patch('data.byod.provider_config.load_config', return_value=replace(config, serving_only=True)), \
                 patch('data.byod.provider_run_store.PublicationRunStore.read', return_value=SimpleNamespace(publication=pub, stale=True, update_failed=True)), \
                 redirect_stdout(io.StringIO()):
                update.main(argv)
            member = load_membership(membership_bytes(), 'AI', '2025-01-01')
            result = publication.read_snapshot(target, 'AI', '2026-07-02', membership=member, source_registry=REGISTRY)
            self.assertEqual(('theme-context.v2', '2026-07-02', '2026-01-24'),
                             (result['schemaVersion'], result['researchAsOf'], result['marketDataAsOf']))
            self.assertEqual(2, result['coverage']['availableCount'])
            self.assertEqual(0, result['coverage']['eventCount'])
            self.assertEqual('STALE', result['sourceFreshness']['state'])
            saved = {p.name:p.read_bytes() for p in target.iterdir()}
            with redirect_stderr(io.StringIO()), patch.object(Path, 'open', side_effect=AssertionError('existing root must reject before input reads')) as opened:
                with self.assertRaises(SystemExit) as raised:
                    update.main(argv)
                self.assertEqual(1, raised.exception.code)
                opened.assert_not_called()
            self.assertEqual(saved, {p.name:p.read_bytes() for p in target.iterdir()})


if __name__ == '__main__':
    unittest.main()
