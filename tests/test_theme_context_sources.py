"""Network boundaries are synthetic; never dispatch actual HTTP in this suite."""
import copy
import importlib
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import patch

URL = 'https://www.nda.gov.cn/sjj/zwgk/zcfb/0708/20260708133949899211227_pc.html'


def descriptor():
    return dict(sourceId='synthetic-agency', sourceName='Invented agency', url=URL,
                eventKey='synthetic-policy', originalTitle='Invented policy title',
                publishedAt='2026-07-08', dateAnchor='2026-07-08',
                mappingReason='Explicit synthetic AI policy topic',
                facts=[dict(anchor=f'Anchor {i}', fact=f'The invented policy proposes item {i}.') for i in range(5)],
                rightsStatus='UNVERIFIED')


def page():
    return ('<html><body>Invented policy title 2026-07-08 ' + ' '.join(f'Anchor {i}' for i in range(5)) + '</body></html>').encode()


class SourceTests(unittest.TestCase):
    def setUp(self):
        try:
            self.mod = importlib.import_module('data.theme_context.sources')
        except ModuleNotFoundError:
            self.fail('T3 bounded source behavior is missing')
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name)/'requests.db'
        self.descriptors = [descriptor()]
        self.ledger = self.mod.RequestLedger(self.path, self.descriptors)
        self.ledger.initialize()

    def collect(self, transport):
        return self.mod.collect(self.descriptors, self.ledger, transport=transport,
                                retrieved_at=lambda: '2026-09-11T10:00:00+08:00')

    def test_two_reservations_then_five_facts_one_event_and_no_body(self):
        seen = []
        def transport(url):
            seen.append(url)
            self.assertEqual('RESERVED', self.ledger.read()[-1]['state'])
            return dict(status=200, headers={'content-type':'text/plain; charset=utf-8' if url.endswith('robots.txt') else 'text/html; charset=utf-8'}, body=b'User-agent: *\nAllow: /\n' if url.endswith('robots.txt') else page())
        result = self.collect(transport)
        self.assertEqual(2, len(seen))
        self.assertEqual(1, len(result['events']))
        self.assertEqual(5, len(result['events'][0]['statements']))
        self.assertNotIn('body', result['events'][0])
        self.assertEqual('2026-07-08T23:59:59.999999+08:00', result['events'][0]['knownAt'])
        self.assertEqual([], self.collect(transport)['events'])
        self.assertEqual(2, len(seen))

    def test_robots_denied_malformed_non_success_or_timeout_skips_page(self):
        for response in (dict(status=403, headers={}, body=b''), dict(status=302, headers={'location':URL}, body=b''),
                         dict(status=200, headers={'content-type':'text/plain'}, body=b'User-agent: *\nDisallow: /\n'),
                         dict(status=200, headers={'content-type':'text/plain'}, body=b'garbage'),
                         dict(status=200, headers={'content-type':'text/plain'}, body=b'User-agent: *\nCrawl-delay: 5\nAllow: /')):
            with self.subTest(response=response):
                path=Path(self.temp.name)/f'case-{len(list(Path(self.temp.name).iterdir()))}.db'
                ledger=self.mod.RequestLedger(path,self.descriptors);ledger.initialize()
                calls=[]
                result=self.mod.collect(self.descriptors,ledger,transport=lambda url:(calls.append(url) or response))
                self.assertEqual([],result['events']);self.assertEqual(1,len(calls))
                self.assertTrue(ledger.health()['updateFailed'])
        result=self.collect(lambda _: (_ for _ in ()).throw(TimeoutError()))
        self.assertEqual([],result['events']);self.assertEqual(1,len(self.ledger.read()))
        self.assertTrue(self.ledger.health()['stale'])

    def test_robots_missing_empty_and_no_applicable_group_allow(self):
        for response in (dict(status=404,headers={},body=b''),
                         dict(status=404,headers={'content-type':'text/html'},body=b'<html><title>404 Not Found</title></html>'),
                         dict(status=200,headers={'content-type':'text/plain'},body=b''),
                         dict(status=200,headers={'content-type':'text/plain'},body=b'User-agent: OtherBot\nDisallow: /\n')):
            with self.subTest(response=response):
                self.assertTrue(self.mod.robots_allow(response,URL))
        for status in (401,403,429,500):
            with self.subTest(status=status),self.assertRaises(ValueError):
                self.mod.robots_allow(dict(status=status,headers={},body=b''),URL)

    def test_changed_anchors_and_hidden_script_cannot_supply_facts(self):
        for body in (page().replace(b'Anchor 4',b'changed'), page().replace(b'2026-07-08',b'2026-07-09'),
                     b'<script>Invented policy title 2026-07-08 Anchor 0 Anchor 1 Anchor 2 Anchor 3 Anchor 4</script>'):
            with self.subTest(body=body),self.assertRaises(ValueError):
                self.mod.event_from_response(descriptor(),dict(status=200,headers={'content-type':'text/html'},body=body),'2026-09-11T10:00:00+08:00')

    def test_ledger_eight_total_including_restart_and_failures(self):
        for _ in range(8):
            ledger=self.mod.RequestLedger(self.path,self.descriptors)
            token=ledger.reserve(URL);ledger.finish(token,status=None,body_bytes=0,body_hash=None,error='FAILED')
        with self.assertRaises(ValueError):self.ledger.reserve(URL)
        self.assertEqual(8,len(self.ledger.read()))
        with self.assertRaises(ValueError):self.ledger.initialize()
        changed=[descriptor()];changed[0]['facts'][0]['fact']='Different planned fact'
        with self.assertRaises(ValueError):self.mod.RequestLedger(self.path,changed).read()

    def test_fixed_paths_redirect_size_encoding_and_rights(self):
        for url in ('https://127.0.0.1/a',URL+'?q=1',URL+'#a','https://www.nda.gov.cn/other'):
            bad=descriptor();bad['url']=url
            with self.assertRaises(ValueError):self.mod.validate_descriptors([bad])
        for change in ({'publishedAt':None},{'rightsStatus':'VERIFIED'},{'rawBody':'x'}):
            bad=descriptor();bad.update(change)
            with self.assertRaises(ValueError):self.mod.validate_descriptors([bad])
        for response in (dict(status=302,headers={'location':URL},body=b''),
                         dict(status=200,headers={'content-type':'text/html'},body=b'a'*(2*1024*1024+1)),
                         dict(status=200,headers={'content-type':'text/html; charset=utf-8'},body=b'\xff'),
                         dict(status=200,headers={'content-type':'text/html','content-encoding':'gzip'},body=page())):
            with self.subTest(status=response['status']),self.assertRaises(ValueError):
                self.mod.event_from_response(descriptor(),response,'2026-09-11T10:00:00+08:00')

    def test_all_dns_addresses_public_and_multicast_rejected(self):
        for addresses in (['8.8.8.8','127.0.0.1'], ['224.0.0.1'], ['ff0e::1'], ['::1'], ['169.254.1.1'], []):
            with self.subTest(addresses=addresses),self.assertRaises(ValueError):
                self.mod.public_addresses(addresses)
        self.assertEqual(['8.8.8.8'],self.mod.public_addresses(['8.8.8.8']))

    def test_tls_connects_pinned_ip_but_verifies_original_host(self):
        from unittest.mock import MagicMock
        wire=MagicMock();tls=MagicMock();context=MagicMock();context.wrap_socket.return_value=tls
        response=MagicMock();response.status=200;response.getheaders.return_value=[('Content-Type','text/plain')]
        response.read1.side_effect=[b'User-agent: *\nAllow: /\n',b'']
        with patch.object(self.mod,'resolve_public',return_value=['8.8.8.8']),patch.object(self.mod.socket,'socket',return_value=wire),patch.object(self.mod.ssl,'create_default_context',return_value=context),patch.object(self.mod.http.client,'HTTPResponse',return_value=response):
            self.mod.fetch_https('https://www.nda.gov.cn/robots.txt')
        wire.connect.assert_called_once_with(('8.8.8.8',443))
        context.wrap_socket.assert_called_once_with(wire,server_hostname='www.nda.gov.cn',do_handshake_on_connect=False)
        tls.do_handshake.assert_called_once()
        self.assertTrue(tls.close.called)

    def test_detected_later_revision_and_wrong_date_binding_rejected(self):
        for response in (dict(status=200,headers={'content-type':'text/html','last-modified':'Fri, 11 Sep 2026 01:00:00 GMT'},body=page()),
                         dict(status=200,headers={'content-type':'text/html'},body=page()+ '更新时间：2026-09-10'.encode())):
            with self.subTest(response=response),self.assertRaises(ValueError):
                self.mod.event_from_response(descriptor(),response,'2026-09-11T10:00:00+08:00')
        bad=descriptor();bad['publishedAt']='2026-06-01'
        with self.assertRaises(ValueError):self.mod.validate_descriptors([bad])

    def test_timeout_and_header_rejection_close_transport(self):
        from unittest.mock import MagicMock
        wire=MagicMock();tls=MagicMock();context=MagicMock();context.wrap_socket.return_value=tls
        response=MagicMock();response.status=200;response.getheaders.return_value=[('Content-Type','text/plain')]
        response.read1.side_effect=TimeoutError('invented timeout')
        with patch.object(self.mod,'resolve_public',return_value=['8.8.8.8']),patch.object(self.mod.socket,'socket',return_value=wire),patch.object(self.mod.ssl,'create_default_context',return_value=context),patch.object(self.mod.http.client,'HTTPResponse',return_value=response):
            with self.assertRaises(TimeoutError):self.mod.fetch_https('https://www.nda.gov.cn/robots.txt')
        self.assertTrue(tls.close.called);self.assertTrue(wire.close.called)

    def test_explicit_ingest_cli_uses_existing_authorities(self):
        import json
        import io
        from contextlib import redirect_stdout
        from data.theme_context.store import EventStore
        from data.theme_context import update
        descriptors=Path(self.temp.name)/'descriptors.json';descriptors.write_text(json.dumps(self.descriptors),encoding='utf-8')
        events=Path(self.temp.name)/'events.db'
        store=EventStore(events,source_registry=self.mod.source_registry(self.descriptors));store.initialize()
        def transport(url):
            return dict(status=200,headers={'content-type':'text/plain' if url.endswith('robots.txt') else 'text/html'},body=b'User-agent: *\nAllow: /' if url.endswith('robots.txt') else page())
        output=io.StringIO()
        with patch.object(self.mod,'fetch_https',side_effect=transport),redirect_stdout(output):
            update.main(['ingest','--descriptors',str(descriptors),'--ledger',str(self.path),'--events',str(events)])
        self.assertEqual(1,len(store.read()))
        self.assertEqual(1,json.loads(output.getvalue())['inserted'])
        self.assertEqual(dict(stale=False,updateFailed=False),self.ledger.health(records=store.read()))

    def test_absent_or_reserved_collection_not_healthy_and_read_has_no_effects(self):
        import json
        from data.theme_context import update
        registry=self.mod.source_registry(self.descriptors)
        descriptor_path=Path(self.temp.name)/'source-plan.json'
        descriptor_path.write_text(json.dumps(self.descriptors),encoding='utf-8')
        with self.assertRaises(ValueError):update.collection_health(registry,None,None)
        for stage in ('empty','reserved'):
            if stage=='reserved':self.ledger.reserve(URL)
            before=self.path.read_bytes()
            self.assertEqual(dict(stale=True,updateFailed=True),update.collection_health(registry,self.path,descriptor_path))
            self.assertEqual(before,self.path.read_bytes())
        changed=copy.deepcopy(registry);changed['synthetic-agency']['name']='different'
        with self.assertRaises(ValueError):update.collection_health(changed,self.path,descriptor_path)

    def test_two_origins_one_failure_keeps_partial_health(self):
        second=descriptor();second.update(sourceId='synthetic-second',url='https://scjss.mofcom.gov.cn/zlgh/zcfb/art/2026/art_e24c3760c5e3453199d2701febe7abbc.html',eventKey='synthetic-second')
        descriptors=[descriptor(),second]
        ledger=self.mod.RequestLedger(Path(self.temp.name)/'two.db',descriptors);ledger.initialize()
        self.assertTrue(ledger.health()['stale'])
        def transport(url):
            if 'mofcom' in url:return dict(status=403,headers={},body=b'')
            return dict(status=200,headers={'content-type':'text/plain' if url.endswith('robots.txt') else 'text/html'},body=b'User-agent: *\nAllow: /' if url.endswith('robots.txt') else page())
        result=self.mod.collect(descriptors,ledger,transport=transport)
        self.assertEqual(1,len(result['events']))
        self.assertTrue(ledger.health()['updateFailed'])
        self.assertEqual(3,len(ledger.read()))

    def test_mixed_dns_and_certificate_failure_cannot_fall_back(self):
        rows=[(socket.AF_INET,socket.SOCK_STREAM,6,'',(ip,443)) for ip in ('8.8.8.8','127.0.0.1')]
        with patch.object(self.mod.socket,'getaddrinfo',return_value=rows),patch.object(self.mod.socket,'socket') as connect:
            with self.assertRaises(ValueError):self.mod.fetch_https('https://www.nda.gov.cn/robots.txt')
            connect.assert_not_called()
        from unittest.mock import MagicMock
        wire=MagicMock();context=MagicMock();context.wrap_socket.side_effect=self.mod.ssl.SSLCertVerificationError('invented')
        with patch.object(self.mod,'resolve_public',return_value=['8.8.8.8']),patch.object(self.mod.socket,'socket',return_value=wire),patch.object(self.mod.ssl,'create_default_context',return_value=context):
            with self.assertRaises(self.mod.ssl.SSLCertVerificationError):self.mod.fetch_https('https://www.nda.gov.cn/robots.txt')
        self.assertTrue(wire.close.called)

    def test_robots_most_specific_rule_and_equal_allow_tie(self):
        cases = [
            ('User-agent: *\nAllow: /\nDisallow: /sjj/\n', False),
            ('User-agent: *\nDisallow: /\nAllow: /sjj/\n', True),
            ('User-agent: *\nDisallow: /sjj/\nAllow: /sjj/\n', True),
            ('User-agent: *\nAllow: /sjj/\nDisallow: /sjj/\n', True),
        ]
        for body, expected in cases:
            with self.subTest(body=body):
                self.assertEqual(expected, self.mod.robots_allow(dict(status=200,headers={'content-type':'text/plain'},body=body.encode()),URL))

    def test_robots_merge_applicable_groups_and_ignore_wildcard_when_specific(self):
        cases = [
            ('User-agent: ThemeAlphaContext\nAllow: /\n\nUser-agent: ThemeAlphaContext\nDisallow: /sjj/\n', False),
            ('User-agent: *\nDisallow: /\n\nUser-agent: ThemeAlphaContext\nAllow: /sjj/\n', True),
            ('User-agent: *\nAllow: /\n\nUser-agent: ThemeAlphaContext\nDisallow: /sjj/\n', False),
            ('User-agent: OtherBot\nDisallow: /\nUser-agent: themealphacontext\nAllow: /sjj/\n', True),
        ]
        for body, expected in cases:
            with self.subTest(body=body):
                self.assertEqual(expected,self.mod.robots_allow(dict(status=200,headers={'content-type':'text/plain'},body=body.encode()),URL))

    def test_http_success_without_ingest_is_not_healthy(self):
        def transport(url):
            return dict(status=200,headers={'content-type':'text/plain' if url.endswith('robots.txt') else 'text/html'},body=b'User-agent: *\nAllow: /' if url.endswith('robots.txt') else page())
        result=self.collect(transport)
        self.assertEqual(1,len(result['events']))
        self.assertTrue(self.ledger.health()['updateFailed'])

    def test_reviewed_dot_publication_date_not_signing_fallback(self):
        d=descriptor();d['dateAnchor']='2026.07.08'
        response=dict(status=200,headers={'content-type':'text/html'},body=page().replace(b'2026-07-08',b'2026.07.08'))
        event=self.mod.event_from_response(d,response,'2026-09-11T10:00:00+08:00')
        self.assertEqual('2026-07-08',event['publishedAt'])
        d['dateAnchor']='2026.06.22'
        with self.assertRaises(ValueError):self.mod.validate_descriptors([d])

    def test_committed_readback_and_durable_proof_both_required(self):
        from data.theme_context.store import EventStore
        def transport(url):
            return dict(status=200,headers={'content-type':'text/plain' if url.endswith('robots.txt') else 'text/html'},body=b'User-agent: *\nAllow: /' if url.endswith('robots.txt') else page())
        result=self.collect(transport)
        store=EventStore(Path(self.temp.name)/'events.db',source_registry=self.mod.source_registry(self.descriptors));store.initialize()
        # HTTP receipt alone, then a commit without acknowledgement, both fail closed.
        self.assertTrue(self.ledger.health(records=store.read())['updateFailed'])
        store.ingest(result['events'])
        self.assertTrue(self.ledger.health(records=store.read())['updateFailed'])
        self.ledger.mark_ingested(store.read())
        before=self.path.read_bytes()
        self.assertEqual(dict(stale=False,updateFailed=False),self.ledger.health(records=store.read()))
        self.assertTrue(self.ledger.health(records=[])['updateFailed'])
        self.assertEqual(before,self.path.read_bytes())
        # No new transport is needed or dispatched by proof acknowledgement.
        self.assertEqual(2,len(self.ledger.read()))

    def test_ingest_failure_never_acknowledges_http_success(self):
        import json
        from data.theme_context.store import EventStore
        from data.theme_context import update
        descriptors=Path(self.temp.name)/'descriptors.json';descriptors.write_text(json.dumps(self.descriptors),encoding='utf-8')
        events=Path(self.temp.name)/'events.db'
        store=EventStore(events,source_registry=self.mod.source_registry(self.descriptors));store.initialize()
        def transport(url):
            return dict(status=200,headers={'content-type':'text/plain' if url.endswith('robots.txt') else 'text/html'},body=b'User-agent: *\nAllow: /' if url.endswith('robots.txt') else page())
        with patch.object(self.mod,'fetch_https',side_effect=transport),patch.object(EventStore,'ingest',side_effect=ValueError('synthetic commit failure')):
            with self.assertRaises(SystemExit) as failure:
                update.main(['ingest','--descriptors',str(descriptors),'--ledger',str(self.path),'--events',str(events)])
            self.assertEqual(1,failure.exception.code)
        self.assertEqual([],store.read())
        self.assertTrue(self.ledger.health(records=store.read())['updateFailed'])
        self.assertEqual(2,len(self.ledger.read()))


if __name__ == '__main__':unittest.main()
