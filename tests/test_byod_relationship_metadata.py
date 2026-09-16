"""Invented, decoded metadata only; no real membership or licensing claim."""
from copy import deepcopy
from dataclasses import asdict
from datetime import date, timedelta
import importlib
import unittest

from data.byod import ByodError
from data.byod.models import SourceReceipt
from data.byod.validation import normalize_rows
from test_byod_adapters import manifest, row


def day(i):
    return (date(2026, 1, 1) + timedelta(days=i)).isoformat()


def pair_data(n=80, *, local=False, gaps_b=(), amounts=None):
    rows = []
    for code in ('000001', '000002'):
        close = 100
        for i in range(n):
            close *= 1 + (.01 + (i % 7) * .003)
            if code == '000002' and i in gaps_b:
                continue
            amount = amounts[i] if amounts is not None else 100 + (i % 11) * 13
            rows.append(row(entity_id=code, date=day(i), open=str(close), close=str(close),
                            high=str(close * 1.1), low=str(close * .9),
                            amount='' if amount is None else str(amount)))
    entities = [dict(code=c, name='Invented ' + c, kind='STOCK') for c in ('000001', '000002')]
    entities += [dict(code=c, name='Invented ' + c, kind='RESEARCH_THEME') for c in ('X', 'Y', 'Z')]
    return normalize_rows(rows, manifest(entities=entities, as_of=day(300), amount_unit='CNY',
                          source_kind='LOCAL_BYOD' if local else 'SYNTHETIC', local_use_attested=local),
                          'csv.v1', SourceReceipt(0, 0, 0, 0, '0' * 64))


def metadata(data, *, configured=False, local=False):
    return dict(schema_version='relationship-metadata.v1', dataset_id=data.manifest.dataset_id,
                content_digest=data.content_digest, sources=[dict(source_id='meta', source_name='Invented metadata',
                    source_kind='LOCAL_BYOD' if local else 'SYNTHETIC', local_use_attested=local,
                    redistribution='NOT_AUTHORIZED')], memberships=[dict(stock_code=s, theme_id=t,
                    effective_from=day(0), effective_to=None, source_date=day(0), source_id='meta',
                    source_ref='record-' + s + '-' + t, membership_basis='CONFIGURED_RESEARCH_THEME' if configured
                    else 'SOURCE_DOCUMENTED_RESEARCH_THEME') for s, t in
                    [('000001', 'X'), ('000001', 'Y'), ('000002', 'Y'), ('000002', 'Z')]])


class RelationshipMetadataTests(unittest.TestCase):
    def setUp(self):
        try:
            self.module = importlib.import_module('data.byod.relationship_metadata')
        except ModuleNotFoundError:
            self.fail('D5 metadata parser is missing')
        self.data = pair_data(4)

    def parse(self, raw):
        return self.module.parse_relationship_metadata(raw, self.data)

    def test_immutable_roundtrip_specificity_and_binding(self):
        raw = metadata(self.data, configured=True)
        before = deepcopy(raw)
        parsed = self.parse(raw)
        self.assertEqual(parsed, self.parse(parsed))
        self.assertEqual(raw, before)
        self.assertEqual(parsed.memberships[0].specificity, 'LOW')
        with self.assertRaises((AttributeError, TypeError)):
            parsed.memberships[0].theme_id = 'Z'
        self.assertNotIn('source_receipt', str(asdict(parsed)))

    def test_exact_schema_binding_and_strict_sources(self):
        raw = metadata(self.data)
        for key, value in [('schema_version', True), ('dataset_id', 'wrong'), ('content_digest', '0' * 64), ('extra', 1)]:
            altered = deepcopy(raw); altered[key] = value
            with self.assertRaises(ByodError): self.parse(altered)
        for key, value in [('local_use_attested', 1), ('source_name', 'https://private'),
                           ('source_id', True), ('redistribution', 'AUTHORIZED'), ('source_kind', 'REMOTE')]:
            altered = deepcopy(raw); altered['sources'][0][key] = value
            with self.assertRaises(ByodError): self.parse(altered)
        altered = deepcopy(raw); altered['sources'][0]['source_kind'] = 'LOCAL_BYOD'
        with self.assertRaises(ByodError): self.parse(altered)

    def test_membership_identity_dates_refs_and_unknown_keys(self):
        raw = metadata(self.data)
        for key, value in [('stock_code', 'X'), ('theme_id', '000001'), ('source_id', 'unknown'),
                           ('source_ref', '/private'), ('source_date', '2026-1-1'),
                           ('effective_to', '2025-01-01'), ('effective_from', day(301)),
                           ('source_date', day(301)), ('membership_basis', 'VERIFIED_INDUSTRY'), ('extra', 0)]:
            altered = deepcopy(raw); altered['memberships'][0][key] = value
            with self.assertRaises(ByodError): self.parse(altered)

    def test_overlap_duplicate_and_nonoverlap_history(self):
        raw = metadata(self.data)
        raw['memberships'].append(deepcopy(raw['memberships'][0]))
        with self.assertRaises(ByodError): self.parse(raw)
        raw['memberships'][-1]['source_ref'] = 'other'
        with self.assertRaises(ByodError): self.parse(raw)
        raw['memberships'][0]['effective_to'] = day(2)
        raw['memberships'][-1]['effective_from'] = day(3)
        self.assertEqual(len(self.parse(raw).memberships), 5)

    def test_limits_are_bounded(self):
        raw = metadata(self.data)
        raw['sources'][0]['source_name'] = 'x' * 161
        with self.assertRaises(ByodError): self.parse(raw)
        raw = metadata(self.data); raw['memberships'] *= 25001
        with self.assertRaises(ByodError): self.parse(raw)
