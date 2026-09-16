"""Automatic startup proof construction on invented publication data only."""
import io
import json
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from unittest.mock import MagicMock, patch

from data.byod import provider_runtime
from data.byod.provider_service import ProviderService
from data.byod.provider_run_store import PublicationRunStore
from data.byod.validation import ByodError
import test_byod_provider_read_validation as existing


class PublicationStartupTests(unittest.TestCase):
    def setUp(self):
        self.fixture = existing.ReadValidationTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.cfg = self.fixture.cfg

    def test_nonresident_validated_proof_is_not_startup_ready(self):
        from data.byod._published_read_cache import ValidatedReadCache
        service = ProviderService(lambda: self.cfg, store='publication')
        with patch.object(ValidatedReadCache, 'MAX_BYTES', 1):
            with self.assertRaises(ByodError):
                service.prepare_publication()
        self.assertIsNone(service._owned_publication_store)

    def test_prepare_reuses_proof_without_projecting_or_populating_route_cache(self):
        service = ProviderService(lambda: self.cfg, store='publication')
        before = self.fixture.store.path.read_bytes()
        self.assertIsNone(service._owned_publication_store)
        self.assertTrue(callable(getattr(service, 'prepare_publication', None)),
                        'Missing explicit shared startup publication preparation')
        original = PublicationRunStore._validate
        validations = []
        def validate(owner, *args, **kwargs):
            validations.append(owner)
            return original(owner, *args, **kwargs)
        with patch.object(PublicationRunStore, '_validate', validate), \
             patch('data.byod.provider_service.project_homepage', side_effect=AssertionError('No precompute')), \
             patch('data.byod.provider_service.project_stock', side_effect=AssertionError('No precompute')):
            service.prepare_publication()
        owned = service._owned_publication_store
        self.assertEqual(len(validations), 1)
        self.assertGreater(owned._read_cache.byte_count, 0)
        self.assertFalse(service._cache.entries)
        with patch.object(owned, '_validate', side_effect=AssertionError('Proof should be reused')):
            self.assertEqual(service.request('GET', '/api/provider/homepage')[0], 200)
            self.assertEqual(service.request('GET', '/api/provider/stocks/000001')[0], 200)
        self.assertIs(service._owned_publication_store, owned)
        self.assertEqual(self.fixture.store.path.read_bytes(), before)

    def test_missing_publication_fails_without_creating_store(self):
        self.fixture.store.path.unlink()  # invented test-only store
        service = ProviderService(lambda: self.cfg, store='publication')
        with self.assertRaises(ByodError):
            service.prepare_publication()
        self.assertFalse(self.fixture.store.path.exists())
        self.assertIsNone(service._owned_publication_store)

    def test_preparation_preserves_legitimate_stale_failed_publication(self):
        from data.byod.provider_config import Symbol
        from data.byod.provider_publication import describe
        config = replace(self.cfg, symbols=self.cfg.symbols + (Symbol('sz.000004', 'Invented', 'STOCK'),))
        store = PublicationRunStore(config, clock=self.fixture.store.clock)
        store.begin_new(2, describe(config).digest)
        store.cancel(2)
        before = store.path.read_bytes()
        service = ProviderService(lambda: config, store='publication')
        service.prepare_publication()
        status, page = service.request('GET', '/api/provider/homepage')
        self.assertEqual(status, 200)
        self.assertTrue(page['freshness']['stale'])
        self.assertTrue(page['freshness']['update_failed'])
        self.assertEqual(before, store.path.read_bytes())

    def test_after_prepare_config_drift_and_policy_revocation_fail_closed(self):
        config = self.cfg
        service = ProviderService(lambda: config, store='publication')
        service.prepare_publication()
        prior = service._owned_publication_store
        config = replace(config, lock_timeout_seconds=config.lock_timeout_seconds + .1)
        self.assertEqual(service.request('GET', '/api/provider/homepage')[0], 200)
        self.assertIsNot(service._owned_publication_store, prior)
        config = replace(config, policy=replace(config.policy, display_enabled=False))
        self.assertEqual(service.request('GET', '/api/provider/homepage')[0], 403)
        self.assertIsNone(service._owned_publication_store)

    def test_corruption_after_prepare_still_rejected(self):
        service = ProviderService(lambda: self.cfg, store='publication')
        service.prepare_publication()
        import sqlite3
        with sqlite3.connect(self.fixture.store.path) as connection:
            connection.execute("UPDATE provider_state SET payload='{}'")
        self.assertEqual(service.request('GET', '/api/provider/homepage')[0], 503)
        self.assertIsNone(service._owned_publication_store)

    def test_runtime_prepares_before_bind_and_declares_ready(self):
        order = []
        server = MagicMock()
        server.server_address = ('127.0.0.1', 8225)
        server.server_bind.side_effect = lambda: order.append('bind')
        server.serve_forever.side_effect = lambda **kw: order.append('serve')
        service = MagicMock()
        service.prepare_publication.side_effect = lambda: order.append('prepare')
        output = io.StringIO()
        with patch.object(provider_runtime, 'load_config', return_value=self.cfg), \
             patch.object(provider_runtime, 'ProviderService', return_value=service), \
             patch.object(provider_runtime, 'create_server', return_value=server), redirect_stdout(output):
            result = provider_runtime.main(['--config', 'synthetic.json', '--store', 'publication'])
        self.assertEqual(result, 0)
        self.assertEqual(order, ['prepare', 'bind', 'serve'])
        self.assertEqual(json.loads(output.getvalue().splitlines()[0])['data_readiness'], 'READY')

    def test_failed_preparation_never_binds_or_serves(self):
        server = MagicMock()
        service = MagicMock()
        service.prepare_publication.side_effect = ValueError('private must not leak')
        output = io.StringIO()
        with patch.object(provider_runtime, 'load_config', return_value=self.cfg), \
             patch.object(provider_runtime, 'ProviderService', return_value=service), \
             patch.object(provider_runtime, 'create_server', return_value=server), redirect_stdout(output):
            result = provider_runtime.main(['--config', 'synthetic.json', '--store', 'publication'])
        self.assertEqual(result, 2)
        server.server_bind.assert_not_called()
        server.serve_forever.assert_not_called()
        self.assertNotIn('private', output.getvalue())
        self.assertEqual(json.loads(output.getvalue())['stage'], 'PREPARE')

    def test_prepare_rechecks_config_and_invalidates_on_drift(self):
        changed = replace(self.cfg, lock_timeout_seconds=self.cfg.lock_timeout_seconds + .1)
        service = ProviderService(lambda: self.cfg, store='publication')
        self.assertTrue(callable(getattr(service, 'prepare_publication', None)))
        service._config_supplier = unittest.mock.Mock(side_effect=[self.cfg, changed])
        with self.assertRaises(ByodError):
            service.prepare_publication()
        self.assertIsNone(service._owned_publication_store)

    def test_injected_reader_cannot_be_enrolled_as_owned_startup_proof(self):
        reader = MagicMock()
        service = ProviderService(lambda: self.cfg, store='publication', publication_reader=reader)
        self.assertTrue(callable(getattr(service, 'prepare_publication', None)))
        with self.assertRaises(ByodError):
            service.prepare_publication()
        reader.assert_not_called()

    def test_systemd_notify_follows_prepare_and_activate_before_serve(self):
        order = []
        service = MagicMock()
        service.prepare_publication.side_effect = lambda: order.append('prepare')
        server = MagicMock()
        server.server_address = ('127.0.0.1', 8225)
        server.server_activate.side_effect = lambda: order.append('activate')
        server.serve_forever.side_effect = lambda **kw: order.append('serve')
        self.assertTrue(callable(getattr(provider_runtime, '_notify_ready', None)))
        with patch.object(provider_runtime, 'load_config', return_value=self.cfg), \
             patch.object(provider_runtime, 'ProviderService', return_value=service), \
             patch.object(provider_runtime, 'create_server', return_value=server), \
             patch.object(provider_runtime, '_notify_ready', side_effect=lambda: order.append('notify')), \
             redirect_stdout(io.StringIO()):
            self.assertEqual(provider_runtime.main(['--config', 'invented', '--store', 'publication', '--systemd-notify']), 0)
        self.assertEqual(order, ['prepare', 'activate', 'notify', 'serve'])

    def test_systemd_notification_rejects_invalid_and_unsupported_without_socket(self):
        self.assertTrue(callable(getattr(provider_runtime, '_notify_ready', None)))
        with patch.object(provider_runtime.os, 'name', 'nt'):
            with self.assertRaises(ValueError):
                provider_runtime._notify_ready()
        with patch.object(provider_runtime.os, 'name', 'posix'), \
             patch.object(provider_runtime.socket, 'AF_UNIX', 1, create=True), \
             patch.object(provider_runtime.socket, 'socket', side_effect=AssertionError('No invalid socket')):
            for target in ('', 'relative', '@', '/bad\x00target'):
                with patch.object(provider_runtime.os, 'environ', {'NOTIFY_SOCKET': target}):
                    with self.assertRaises(ValueError):
                        provider_runtime._notify_ready()

    def test_systemd_failure_closes_without_false_ready_or_legacy_notification(self):
        self.assertTrue(callable(getattr(provider_runtime, '_notify_ready', None)))
        for mode in ('publication', 'legacy'):
            output = io.StringIO()
            server = MagicMock()
            server.server_address = ('127.0.0.1', 8225)
            with patch.object(provider_runtime, 'load_config', return_value=self.cfg), \
                 patch.object(provider_runtime, 'ProviderService', return_value=MagicMock()), \
                 patch.object(provider_runtime, 'create_server', return_value=server), \
                 patch.object(provider_runtime, '_notify_ready', side_effect=OSError('private address')) as notify, \
                 redirect_stdout(output):
                self.assertEqual(provider_runtime.main(['--config', 'invented', '--store', mode, '--systemd-notify']), 2)
            server.serve_forever.assert_not_called()
            self.assertNotIn('READY', output.getvalue())
            self.assertNotIn('private address', output.getvalue())
            if mode == 'publication':
                notify.assert_called_once()
                server.server_close.assert_called_once()
            else:
                notify.assert_not_called()

    def test_systemd_payload_uses_unix_datagram_and_exact_ready(self):
        self.assertTrue(callable(getattr(provider_runtime, '_notify_ready', None)))
        for address, expected in (('/run/invented', '/run/invented'), ('@invented', '\x00invented')):
            sock = MagicMock()
            sock.__enter__.return_value = sock
            sock.sendto.return_value = 7
            with patch.object(provider_runtime.os, 'name', 'posix'), \
                 patch.object(provider_runtime.os, 'environ', {'NOTIFY_SOCKET': address}), \
                 patch.object(provider_runtime.socket, 'AF_UNIX', 1, create=True), \
                 patch.object(provider_runtime.socket, 'socket', return_value=sock) as factory:
                provider_runtime._notify_ready()
            factory.assert_called_once_with(1, provider_runtime.socket.SOCK_DGRAM)
            sock.sendto.assert_called_once_with(b'READY=1', expected)
