"""Immutable event identities and time-first revision/deduplication."""
import copy
from .models import normalize, validate_record, canonical
from .time import timestamp, research_cutoff


def normalize_event(raw: dict, source_registry: dict) -> dict:
    return normalize(raw, source_registry)


def identity(record):
    return (record['eventKey'], tuple((e['type'], e['code']) for e in record['entities']), record['eventDate'])


def validate_graph(records):
    by_id = {r['recordId']: r for r in records}
    children = {}
    keys = {}
    for record in records:
        signature = identity(record)
        previous = keys.setdefault(record['eventKey'], signature)
        if previous != signature:
            raise ValueError('EVENT_KEY_CONTRADICTION')
        parent_id = record.get('supersedes')
        if parent_id is not None:
            parent = by_id.get(parent_id)
            if parent is None or parent['sourceId'] != record['sourceId'] or identity(parent) != signature:
                raise ValueError('INVALID_REVISION_PARENT')
            if timestamp(record['knownAt']) <= timestamp(parent['knownAt']):
                raise ValueError('REVISION_NOT_LATER')
            if parent_id in children and children[parent_id] != record['recordId']:
                raise ValueError('REVISION_BRANCH')
            children[parent_id] = record['recordId']
    # Strictly increasing knownAt on every edge proves cycles impossible.
    # Distinct roots for the same source/event cannot silently replace facts.
    roots = {}
    for record in records:
        if 'supersedes' not in record:
            key = (record['sourceId'], identity(record))
            if key in roots and roots[key] != record['recordId']:
                raise ValueError('UNLINKED_REVISION')
            roots[key] = record['recordId']


def checked_records(records, source_registry):
    if type(records) is not list or len(records) > 10000 or type(source_registry) is not dict:
        raise ValueError('RECORDS_OR_REGISTRY_REQUIRED')
    unique = {}
    for record in records:
        valid = validate_record(record, source_registry)
        prior = unique.get(valid['recordId'])
        if prior is not None:
            if {k:v for k,v in prior.items() if k != 'retrievedAt'} != {k:v for k,v in valid.items() if k != 'retrievedAt'}:
                raise ValueError('RECORD_CONFLICT')
            continue
        unique[valid['recordId']] = valid
    return list(unique.values())


def select_as_of(records, as_of, *, source_registry=None):
    cutoff = research_cutoff(as_of)
    checked = checked_records(records, source_registry)
    # No future revision, primary source or supporting fact enters this view.
    eligible = [r for r in checked if timestamp(r['knownAt']) <= cutoff]
    validate_graph(eligible)
    replaced = {r['supersedes'] for r in eligible if 'supersedes' in r}
    groups = {}
    for record in eligible:
        if record['recordId'] not in replaced:
            groups.setdefault(record['eventKey'], []).append(record)
    output = []
    for event_key, members in sorted(groups.items()):
        members.sort(key=lambda r: (0 if r['sourceType'] == 'official' else 1, r['recordId']))
        output.append(dict(eventKey=event_key, primary=members[0], supportingRefs=members[1:]))
    return copy.deepcopy(output)
