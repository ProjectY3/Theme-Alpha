"""Synthetic, no-transport proof for bounded publication read reuse."""
from unittest.mock import patch
import unittest
import json
import sqlite3
from contextlib import closing
from dataclasses import asdict, replace, dataclass, fields, is_dataclass
from pathlib import Path, PurePath, PureWindowsPath
import sys
from concurrent.futures import ThreadPoolExecutor
from data.byod.provider_run_store import PublicationRunStore, RunStatus, _ReadProof
from data.byod.provider_service import ProviderService
from data.byod.provider_publication import describe
from data.byod.provider_config import Symbol
from data.byod.validation import ByodError
from data.byod._published_read_cache import ValidatedReadCache, _size
import test_byod_provider_read_validation as existing
from test_byod_provider_view import fixture


class ValidatedCacheTests(unittest.TestCase):
    def setUp(self):
        self.fixture = existing.ReadValidationTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.store = PublicationRunStore(self.fixture.cfg, clock=self.fixture.store.clock)

    def test_identical_atomic_reads_validate_once_and_isolate_return(self):
        with patch.object(self.store, '_validate', wraps=self.store._validate) as validate:
            first = self.store.read()
            expected = first.publication.to_dict()
            object.__setattr__(first.publication, 'encoded', '{}')
            second = self.store.read()
            self.assertEqual(second.publication.to_dict(), expected)
            self.assertEqual(validate.call_count, 1)

    def test_compact_read_proof_resides_below_full_state_size(self):
        expected = self.store.read()
        original_entry = self.store._read_cache._entry
        key = original_entry[0]
        # Independently build the prior full-state representation from this
        # wholly invented valid store, not a copied production payload.
        state = self.store._validate(key[-1])
        full_size = _size((key, (state, expected.publication)), 64 * 1024 * 1024)
        self.assertIn('bounded', state)
        self.assertIsNotNone(state['bounded']['settled'])
        self.assertEqual(expected, self.store._snapshot(state, self.store.clock()))
        self.store._read_cache.clear()
        self.store._read_cache.MAX_BYTES = full_size - 1
        with patch.object(self.store, '_validate', wraps=self.store._validate) as validate:
            cold = self.store.read()
            self.assertIsNotNone(self.store._read_cache._entry,
                                 'Irrelevant validated management payload prevents residency')
            warm = self.store.read()
            self.assertEqual(validate.call_count, 1)
        self.assertEqual(cold, expected)
        self.assertEqual(warm, expected)
        retained = self.store._read_cache._entry[1][0]
        self.assertFalse(hasattr(retained, 'bounded'))
        self.assertLess(self.store._read_cache.byte_count, full_size)

    def test_real_validated_active_failure_and_terminal_match_full_snapshot(self):
        cfg = replace(self.fixture.cfg, symbols=self.fixture.cfg.symbols + (
            Symbol('sz.000004', 'Invented 000004', 'STOCK'),))
        store = PublicationRunStore(cfg, clock=self.store.clock)
        store.begin_new(2, describe(cfg).digest)
        session = store.open_session(2)
        reservation = store.reserve(2, session)
        store.fail(2, reservation.token, 'SDK_ERROR')  # synthetic outcome; no SDK
        def equivalent():
            with closing(sqlite3.connect(store.path.as_uri() + '?mode=ro', uri=True)) as con:
                raw = con.execute('SELECT payload FROM provider_state').fetchone()[0]
            state = store._validate(raw)
            expected = store._snapshot(state, store.clock())
            self.assertEqual(store.read(), expected)
            self.assertEqual(store.read(), expected)
            return expected
        failed = equivalent()
        self.assertTrue(failed.update_failed)
        self.assertEqual(failed.run.attempts, 1)
        self.assertGreater(failed.run.successes, 0)  # reused prior jobs retained
        store.cancel(2)
        cancelled = equivalent()
        self.assertEqual(cancelled.run.state, 'CANCELLED')
        self.assertEqual([r.sequence for r in cancelled.terminal_runs], [1, 2])

    def test_read_projection_health_matrix_matches_original_snapshot(self):
        publication = self.store.read().publication
        terminal = RunStatus(1, 'a' * 64, 'PUBLISHED', 1, 1, 1, None)
        for pub in (None, publication):
            for state_name in ('PUBLISHED', 'PARTIAL', 'FAILED', 'CANCELLED', 'EXPIRED'):
                last = replace(terminal, state=state_name)
                state = dict(publication=pub.to_dict() if pub else None, terminal=[asdict(last)],
                             active=None, health_revision=9, high_water=3)
                proof = _ReadProof(1, 9, 3, (last,), None, None, False)
                self.assertEqual(proof.snapshot(pub, 10), self.store._snapshot(state, 10))
            active = dict(sequence=2, target_digest='b' * 64, state='RUNNING', deadline=20,
                          attempts=[{'state': 'FAILED'}, {'state': 'EXPIRED'}],
                          jobs=[{'state': s} for s in ('SUCCESS', 'REUSED', 'SHORT', 'WAITING')])
            state = dict(publication=pub.to_dict() if pub else None, terminal=[asdict(terminal)],
                         active=active, health_revision=9, high_water=3)
            summary = RunStatus(**self.store._summary(active))
            self.assertEqual(summary.successes, 2, 'SHORT must not count as success')
            proof = _ReadProof(1, 9, 3, (terminal,), summary, 20, True)
            for now in (19, 20, 21):
                self.assertEqual(proof.snapshot(pub, now), self.store._snapshot(state, now))

    def mutate(self, change):
        with closing(sqlite3.connect(self.store.path)) as con:
            raw = con.execute('SELECT payload FROM provider_state').fetchone()[0]
            changed = change(raw)
            con.execute('UPDATE provider_state SET payload=?', (changed,))
            con.commit()
        return raw, changed

    def test_same_size_corruption_is_revalidated_and_failure_not_cached(self):
        self.store.read()
        raw, bad = self.mutate(lambda raw: raw.replace('provider-state.v1', 'provider-state.v9'))
        self.assertEqual(len(raw), len(bad))
        for _ in range(2):
            with self.assertRaises(ByodError): self.store.read()
            self.assertEqual(self.store._read_cache.byte_count, 0)
        self.mutate(lambda _: raw)
        self.assertIsNotNone(self.store.read().publication)

    def test_changed_health_bytes_replace_single_proof(self):
        first = self.store.read()
        def change(raw):
            value = json.loads(raw)
            value['health_revision'] += 1
            return json.dumps(value, sort_keys=True, separators=(',', ':'))
        self.mutate(change)
        with patch.object(self.store, '_validate', wraps=self.store._validate) as validate:
            self.assertEqual(self.store.read().health_revision, first.health_revision + 1)
            self.store.read()
            self.assertEqual(validate.call_count, 1)

    def test_clock_backwards_fails_even_when_payload_identical(self):
        self.store.read()
        self.store.clock = lambda: 1.0
        with self.assertRaisesRegex(ByodError, 'RUN_CLOCK_BACKWARDS'): self.store.read()

    def test_deadline_health_recomputed_without_database_write(self):
        cfg = replace(self.fixture.cfg, symbols=self.fixture.cfg.symbols + (
            Symbol('sz.000004', 'Invented 000004', 'STOCK'),))
        now = [1782864000.0]
        store = PublicationRunStore(cfg, clock=lambda: now[0])
        store.begin_new(2, describe(cfg).digest, deadline_seconds=5)
        before = store.path.read_bytes()
        pending = store.read()
        self.assertTrue(pending.stale)
        self.assertFalse(pending.update_failed)
        now[0] += 6
        with patch.object(store, '_validate', wraps=store._validate) as validate:
            expired = store.read()
            self.assertEqual(validate.call_count, 0)
        self.assertTrue(expired.update_failed)
        self.assertEqual(expired.run.state, 'EXPIRED')
        self.assertEqual(expired.health_revision, pending.health_revision)
        self.assertEqual(before, store.path.read_bytes())

    def test_management_and_write_paths_still_validate(self):
        self.store.read()
        with patch.object(self.store, '_validate', wraps=self.store._validate) as validate:
            self.store.status(1)
            with self.store._connection(True): pass
            self.assertEqual(validate.call_count, 2)
            self.assertTrue(all(call.kwargs['management'] for call in validate.call_args_list))

    def test_default_service_retains_owned_store_but_custom_reader_revalidates(self):
        service = ProviderService(lambda: self.fixture.cfg, store='publication')
        path = '/api/provider/stocks/000001'
        with patch.object(PublicationRunStore, '_validate', autospec=True,
                          side_effect=PublicationRunStore._validate) as validate:
            first = service.request('GET', path)
            second = service.request('GET', path)
            self.assertEqual(first[0], 200)
            self.assertEqual(second, first)
            self.assertEqual(validate.call_count, 1)
        held = self.store.read()
        custom = ProviderService(lambda: self.fixture.cfg, store='publication', publication_reader=lambda _: held)
        self.assertEqual(custom.request('GET', path)[0], 200)
        object.__setattr__(held.publication, 'encoded', '{}')
        self.assertEqual(custom.request('GET', path)[0], 503)

    def test_config_policy_and_path_guard_run_on_warm_read(self):
        self.store.read()
        self.store.config = replace(self.fixture.cfg, max_rows=1)
        with self.assertRaises(ByodError): self.store.read()
        self.store.config = self.fixture.cfg
        self.store.read()
        with patch.object(self.store._guard_owner, 'guard', side_effect=ByodError('SYNTHETIC_PATH_DENIED')):
            with self.assertRaises(ByodError): self.store.read()
        self.store.config = replace(self.fixture.cfg, policy=replace(self.fixture.cfg.policy, display_enabled=False))
        with self.assertRaises(ByodError): self.store.read()


class CacheBoundTests(unittest.TestCase):
    def test_single_entry_eviction_failure_and_size_bound(self):
        cache = ValidatedReadCache()
        calls = []
        def build(): calls.append(1); return {'nested': [1]}
        cache.read(('source-a', 'complete-config', 'raw-a'), build)
        cache.read(('source-a', 'complete-config', 'raw-a'), build)
        cache.read(('source-b', 'complete-config', 'raw-a'), build)
        cache.read(('source-a', 'complete-config', 'raw-a'), build)
        self.assertEqual(len(calls), 3)
        cache.MAX_BYTES = 1
        cache.clear()
        cache.read('oversize', build); cache.read('oversize', build)
        self.assertEqual(len(calls), 5)
        self.assertEqual(cache.byte_count, 0)
        with self.assertRaises(ValueError):
            cache.read('invalid', lambda: (_ for _ in ()).throw(ValueError('invalid')))
        self.assertEqual(cache.byte_count, 0)

    def test_parallel_callers_cannot_mutate_retained_proof(self):
        cache = ValidatedReadCache()
        calls = []
        def build(): calls.append(1); return {'nested': [1]}
        def read(_):
            value = cache.read('complete-raw', build)
            value['nested'].append(9)
            return value
        with ThreadPoolExecutor(max_workers=4) as pool:
            values = list(pool.map(read, range(8)))
        self.assertEqual(len(calls), 1)
        self.assertTrue(all(v == {'nested': [1, 9]} for v in values))
        self.assertEqual(cache.read('complete-raw', build), {'nested': [1]})


def legacy_key(value):
    """Independent frozen pre-dispatch-optimization evaluator."""
    def typed(item):
        if isinstance(item, PurePath):
            return ['path', type(item).__module__ + '.' + type(item).__qualname__, str(item)]
        if is_dataclass(item) and not isinstance(item, type):
            return ['dataclass', type(item).__module__ + '.' + type(item).__qualname__,
                    [(field.name, typed(getattr(item, field.name))) for field in fields(item)]]
        if type(item) is tuple: return ['tuple', [typed(v) for v in item]]
        if type(item) is list: return ['list', [typed(v) for v in item]]
        if type(item) is dict:
            if any(type(k) is not str for k in item): raise TypeError('Non-string mapping key')
            return ['dict', [(k, typed(item[k])) for k in sorted(item)]]
        if item is None or type(item) in (str, int, float, bool): return item
        raise TypeError('Unsupported validation key type')
    return json.dumps(typed(value), ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def legacy_size(value, limit, seen=None):
    """Independent prior accounting, including early overflow and alias rules."""
    seen = set() if seen is None else seen
    if id(value) in seen: return 0
    seen.add(id(value))
    total = sys.getsizeof(value)
    if isinstance(value, dict):
        children = (item for pair in value.items() for item in pair)
    elif isinstance(value, (tuple, list)):
        children = iter(value)
    elif is_dataclass(value) and not isinstance(value, type):
        children = iter((vars(value),)) if hasattr(value, '__dict__') else (
            getattr(value, field.name) for field in fields(value))
    elif type(value) in (str, bytes, int, float, bool, type(None)):
        children = iter(())
    else: return limit + 1
    for child in children:
        if total > limit: break
        total += legacy_size(child, limit - total, seen)
    return total


class DispatchCostTests(unittest.TestCase):
    def test_common_key_values_do_not_introspect_dataclasses(self):
        import data.byod._read_validation as owner
        value = {'z': [None, True, False, 0, 1, 1.5, '中文'], 'a': (1, {'x': 'y'})}
        with patch.object(owner, 'is_dataclass', wraps=owner.is_dataclass) as checked:
            actual = owner.content_key(value)
        self.assertEqual(actual, legacy_key(value))
        self.assertEqual(checked.call_count, 0)

    def test_common_size_values_do_not_introspect_dataclasses(self):
        import data.byod._published_read_cache as owner
        shared = [None, True, 42, 1.25, '中文', b'bytes']
        value = {'first': shared, 'alias': (shared,)}
        with patch.object(owner, 'is_dataclass', wraps=owner.is_dataclass) as checked:
            actual = owner._size(value, 100000)
        self.assertEqual(actual, legacy_size(value, 100000))
        self.assertEqual(checked.call_count, 0)

    def test_exact_legacy_outputs_subclasses_paths_and_overflow(self):
        from data.byod._read_validation import content_key
        @dataclass(frozen=True)
        class Record:
            name: str
            values: tuple
        @dataclass(frozen=True, slots=True)
        class Slots:
            count: int
        class Text(str): pass
        class Number(int): pass
        class List(list): pass
        class Dict(dict): pass
        class Tuple(tuple): pass
        @dataclass
        class DecoratedList(list):
            label: str = 'metadata'
        shared = ['shared', 99]
        shared_record = Record('aliased', (shared,))
        values = [Record('中文', (True, 1, None)), Slots(4), Record, PureWindowsPath('C:/invented/a'),
                  [1, 2], (1, 2), {'b': False, 'a': 1}, {'a': 1, 'b': False},
                  Text('text'), Number(2), List([1]), Dict(a=1), Tuple((1,)), DecoratedList(),
                  {1: 'bad'}, {Text('key'): 'bad'}, b'unsupported-key', object(), float('nan'), float('inf'),
                  {'x': shared, 'y': shared}, (shared_record, shared_record)]
        def outcome(function, value):
            try: return ('value', function(value))
            except (TypeError, ValueError) as exc: return (type(exc).__name__, str(exc))
        for value in values:
            self.assertEqual(outcome(content_key, value), outcome(legacy_key, value))
            for limit in (0, 1, 64, 100000):
                self.assertEqual(_size(value, limit), legacy_size(value, limit))
        self.assertNotEqual(content_key([1]), content_key((1,)))
        self.assertNotEqual(content_key(True), content_key(1))


if __name__ == '__main__':
    unittest.main()
