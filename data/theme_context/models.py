"""Closed, bounded metadata schema and explicit source policy validation."""
import copy
import hashlib
import ipaddress
import json
import re
from urllib.parse import urlsplit
from .time import day, timestamp, publication_time

SCHEMA = 'theme-context-event.v1'
INPUT = {'eventKey', 'sourceId', 'url', 'originalTitle', 'publishedAt', 'precision',
         'knownAt', 'retrievedAt', 'eventDate', 'entities', 'themeLinks', 'statements',
         'sourceContentHash'}
DERIVED = {'schemaVersion', 'recordId', 'sourceName', 'sourceType', 'rightsStatus'}


def text(value, limit=300):
    if type(value) is not str or not value.strip() or len(value) > limit or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError('INVALID_TEXT')
    return value


def fields(value, required, optional=frozenset()):
    if type(value) is not dict or not required <= value.keys() or value.keys() - required - optional:
        raise ValueError('INVALID_FIELDS')


def digest(value):
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def hash_value(value):
    if type(value) is not str or not re.fullmatch('[0-9a-f]{64}', value):
        raise ValueError('INVALID_HASH')
    return value


def url_origin(value):
    text(value, 2048)
    if any(c.isspace() for c in value) or '\\' in value:
        raise ValueError('INVALID_URL')
    try:
        parsed = urlsplit(value)
        host = parsed.hostname
        port = parsed.port
        if parsed.scheme != 'https' or not host or parsed.username is not None or parsed.password is not None or parsed.fragment or '#' in value:
            raise ValueError('INVALID_URL')
        if host.endswith('.') or host.lower() == 'localhost' or host.lower().endswith(('.localhost', '.local', '.internal')):
            raise ValueError('INVALID_URL')
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            # Lexical only: DNS and redirects must be checked by the later fetcher.
            if not re.fullmatch(r'[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+', host) or all(c.isdigit() or c == '.' for c in host):
                raise ValueError('INVALID_URL')
        else:
            if not address.is_global:
                raise ValueError('INVALID_URL')
        return 'https://' + (f'[{host.lower()}]' if ':' in host else host.lower()) + (f':{port}' if port not in (None, 443) else '')
    except (ValueError, TypeError):
        raise ValueError('INVALID_URL') from None


def source_policy(source_id, registry):
    if type(registry) is not dict or source_id not in registry:
        raise ValueError('SOURCE_REGISTRY_REQUIRED')
    source = registry[source_id]
    fields(source, {'name', 'type', 'origins', 'rightsStatus'}, {'rightsEvidence'})
    text(source['name']); text(source['type'], 40)
    if source['type'] not in ('official', 'company', 'media', 'industry'):
        raise ValueError('INVALID_SOURCE_TYPE')
    rights = source['rightsStatus']
    if rights not in ('UNVERIFIED', 'VERIFIED'):
        raise ValueError('SOURCE_PROHIBITED')
    origins = source['origins']
    if type(origins) is not list or not 1 <= len(origins) <= 16:
        raise ValueError('INVALID_ORIGINS')
    for origin in origins:
        if url_origin(origin) != origin:
            raise ValueError('INVALID_ORIGINS')
    if rights == 'VERIFIED':
        if url_origin(source.get('rightsEvidence')) not in origins:
            raise ValueError('RIGHTS_EVIDENCE_REQUIRED')
    return source


def _items(values, maximum, required):
    if type(values) is not list or not 1 <= len(values) <= maximum:
        raise ValueError('INVALID_LIST')
    for value in values:
        fields(value, required)
    return values


def normalize(raw, registry):
    fields(raw, INPUT, DERIVED | {'supersedes'})
    source_id = text(raw['sourceId'], 80)
    source = source_policy(source_id, registry)
    if url_origin(raw['url']) not in source['origins']:
        raise ValueError('SOURCE_ORIGIN')
    value = copy.deepcopy({k: raw[k] for k in INPUT})
    text(value['eventKey'], 160); text(value['originalTitle'], 300)
    published = publication_time(value['publishedAt'], value['precision'])
    known = timestamp(value['knownAt']); retrieved = timestamp(value['retrievedAt'])
    if known < published or retrieved < known:
        raise ValueError('INVALID_TIME_ORDER')
    if value['precision'] == 'timestamp':
        value['publishedAt'] = published.isoformat()
    value['knownAt'] = known.isoformat(); value['retrievedAt'] = retrieved.isoformat()
    if value['eventDate'] is not None:
        day(value['eventDate'])
    for entity in _items(value['entities'], 16, {'code', 'name', 'type'}):
        text(entity['code'], 80); text(entity['name'], 120)
        if entity['type'] not in ('stock', 'theme', 'industry'):
            raise ValueError('INVALID_ENTITY_TYPE')
        if entity['type'] == 'stock' and not re.fullmatch(r'\d{6}', entity['code']):
            raise ValueError('INVALID_STOCK_CODE')
    if len({(e['type'], e['code']) for e in value['entities']}) != len(value['entities']):
        raise ValueError('DUPLICATE_ENTITY')
    for link in _items(value['themeLinks'], 8, {'theme', 'mappingReason', 'relevance'}):
        text(link['theme'], 80); text(link['mappingReason'], 240)
        if link['relevance'] not in ('HIGH', 'MEDIUM'):
            raise ValueError('INVALID_RELEVANCE')
    for statement in _items(value['statements'], 12, {'fact', 'sourceRef'}):
        text(statement['fact'], 240)
        if statement['sourceRef'] != value['url']:
            raise ValueError('UNBOUND_SOURCE_REF')
    hash_value(value['sourceContentHash'])
    for key in ('entities', 'themeLinks', 'statements'):
        value[key] = sorted(value[key], key=canonical)
    value.update(schemaVersion=SCHEMA, sourceName=source['name'], sourceType=source['type'], rightsStatus=source['rightsStatus'])
    if 'supersedes' in raw:
        value['supersedes'] = hash_value(raw['supersedes'])
    semantic = {k: v for k, v in value.items() if k != 'retrievedAt'}
    value['recordId'] = digest(semantic)
    for key in DERIVED & raw.keys():
        if type(raw[key]) is not str or raw[key] != value[key]:
            raise ValueError('RECORD_CONFLICT')
    return value


def validate_record(value, registry):
    fields(value, INPUT | DERIVED, {'supersedes'})
    checked = normalize(value, registry)
    if checked != value:
        raise ValueError('NONCANONICAL_RECORD')
    return checked
