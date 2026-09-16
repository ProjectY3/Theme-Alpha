"""Separate immutable research memberships; parsing performs no I/O."""
from collections.abc import Mapping
from dataclasses import asdict, dataclass
import re

from .models import NormalizedDataset
from .validation import fail, iso_date, parse_manifest, safe_text


@dataclass(frozen=True)
class MembershipSource:
    source_id: str
    source_name: str
    source_kind: str
    local_use_attested: bool
    redistribution: str


@dataclass(frozen=True)
class ResearchMembership:
    stock_code: str
    theme_id: str
    effective_from: str
    effective_to: str | None
    source_date: str
    source_id: str
    source_ref: str
    membership_basis: str
    specificity: str


@dataclass(frozen=True)
class RelationshipMetadata:
    schema_version: str
    dataset_id: str
    content_digest: str
    sources: tuple[MembershipSource, ...]
    memberships: tuple[ResearchMembership, ...]


def _schema(raw, keys):
    if not isinstance(raw, Mapping) or set(raw) != set(keys):
        fail('RELATIONSHIP_METADATA_SCHEMA')


def parse_relationship_metadata(raw, dataset: NormalizedDataset) -> RelationshipMetadata:
    """Exact decoded schema; source attestation is not fact/license verification."""
    if not isinstance(dataset, NormalizedDataset):
        fail('INVALID_DATASET')
    manifest = parse_manifest(dataset.manifest)
    typed = isinstance(raw, RelationshipMetadata)
    if typed:
        raw = asdict(raw)
    _schema(raw, ('schema_version', 'dataset_id', 'content_digest', 'sources', 'memberships'))
    if raw['schema_version'] != 'relationship-metadata.v1':
        fail('RELATIONSHIP_METADATA_SCHEMA')
    safe_text(raw['dataset_id'], identifier=True)
    digest = raw['content_digest']
    if (not isinstance(digest, str) or not re.fullmatch('[0-9a-f]{64}', digest)
            or digest != dataset.content_digest or raw['dataset_id'] != manifest.dataset_id):
        fail('METADATA_DATASET_MISMATCH')
    for key in ('sources', 'memberships'):
        if not isinstance(raw[key], (tuple, list)) or len(raw[key]) > 100_000:
            fail('METADATA_ROW_LIMIT')
    sources = {}
    for item in raw['sources']:
        _schema(item, ('source_id', 'source_name', 'source_kind', 'local_use_attested', 'redistribution'))
        safe_text(item['source_id'], identifier=True)
        safe_text(item['source_name'])
        if item['source_kind'] not in ('SYNTHETIC', 'LOCAL_BYOD') or item['redistribution'] != 'NOT_AUTHORIZED':
            fail('METADATA_SOURCE_VALUE')
        if type(item['local_use_attested']) is not bool or (item['source_kind'] == 'LOCAL_BYOD' and not item['local_use_attested']):
            fail('ATTESTATION_REQUIRED')
        if item['source_id'] in sources:
            fail('DUPLICATE_METADATA_SOURCE')
        sources[item['source_id']] = MembershipSource(**item)
    entities = {(e.kind, e.code) for e in manifest.entities}
    memberships = []
    keys = ('stock_code', 'theme_id', 'effective_from', 'effective_to', 'source_date',
            'source_id', 'source_ref', 'membership_basis')
    for item in raw['memberships']:
        _schema(item, keys + (('specificity',) if typed else ()))
        item = dict(item)
        for key in ('stock_code', 'theme_id', 'source_id', 'source_ref'):
            safe_text(item[key], identifier=True)
        if ('STOCK', item['stock_code']) not in entities or ('RESEARCH_THEME', item['theme_id']) not in entities:
            fail('UNKNOWN_ENTITY')
        if item['source_id'] not in sources:
            fail('UNKNOWN_METADATA_SOURCE')
        for key in ('effective_from', 'effective_to', 'source_date'):
            if key == 'effective_to' and item[key] is None:
                continue
            if iso_date(item[key]) > manifest.as_of:
                fail('FUTURE_METADATA_DATE')
        if item['effective_to'] is not None and item['effective_to'] < item['effective_from']:
            fail('INVALID_EFFECTIVE_RANGE')
        basis = item['membership_basis']
        if basis not in ('CONFIGURED_RESEARCH_THEME', 'SOURCE_DOCUMENTED_RESEARCH_THEME'):
            fail('INVALID_MEMBERSHIP_BASIS')
        specificity = 'LOW' if basis == 'CONFIGURED_RESEARCH_THEME' else 'UNASSESSED'
        if typed and item['specificity'] != specificity:
            fail('INVALID_MEMBERSHIP_BASIS')
        item['specificity'] = specificity
        memberships.append(ResearchMembership(**item))
    memberships.sort(key=lambda m: (m.stock_code, m.theme_id, m.effective_from, m.source_id, m.source_ref))
    for previous, current in zip(memberships, memberships[1:]):
        if (previous.stock_code, previous.theme_id) == (current.stock_code, current.theme_id):
            if previous.effective_to is None or current.effective_from <= previous.effective_to:
                fail('OVERLAPPING_MEMBERSHIP')
    return RelationshipMetadata(raw['schema_version'], raw['dataset_id'], digest,
                                tuple(sources[k] for k in sorted(sources)), tuple(memberships))
