"""Explicit versioned configured samples, not historical index constituents."""
import hashlib
import json
import re
from .models import fields, text, hash_value
from .time import day

THEMES = frozenset(('AI', 'semiconductor', 'medical', 'robotics'))


def theme_id(value):
    if type(value) is not str or value not in THEMES:
        raise ValueError('THEME_NOT_CONFIGURED')
    return value


def strict_json(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('DUPLICATE_JSON_KEY')
            result[key] = value
        return result
    def reject(_):
        raise ValueError('INVALID_JSON_NUMBER')
    try:
        return json.loads(data, object_pairs_hook=unique, parse_constant=reject)
    except (UnicodeError, TypeError, ValueError, RecursionError):
        raise ValueError('INVALID_JSON') from None


def validate_membership(value, as_of=None):
    fields(value, {'theme', 'name', 'digest', 'revisionDate', 'membershipHistoryVerified', 'members'})
    theme_id(value['theme']); text(value['name']); hash_value(value['digest']); day(value['revisionDate'])
    if value['membershipHistoryVerified'] is not False:
        raise ValueError('HISTORICAL_MEMBERSHIP_UNVERIFIED')
    members = value['members']
    if type(members) is not list or not 1 <= len(members) <= 1000:
        raise ValueError('MEMBERSHIP_LIMIT')
    codes = set()
    for member in members:
        fields(member, {'code', 'name', 'market'})
        if type(member['code']) is not str or not re.fullmatch(r'\d{6}', member['code']) or member['code'] in codes:
            raise ValueError('MEMBERSHIP_CODE')
        codes.add(member['code']); text(member['name'], 120)
        if member['market'] not in ('sh', 'sz'):
            raise ValueError('MEMBERSHIP_MARKET')
    if as_of is not None and day(value['revisionDate']) > day(as_of):
        raise ValueError('MEMBERSHIP_NOT_KNOWN_AS_OF')
    return value


def load_membership(raw_bytes, theme, revision_date):
    theme_id(theme); day(revision_date)
    if type(raw_bytes) is not bytes or len(raw_bytes) > 262144:
        raise ValueError('MEMBERSHIP_BYTES')
    raw = strict_json(raw_bytes)
    fields(raw, {'theme_name', 'display_name', 'description', 'index_method', 'stocks'})
    if raw['theme_name'] != theme:
        raise ValueError('MEMBERSHIP_THEME')
    return validate_membership(dict(theme=theme, name=raw['display_name'], digest=hashlib.sha256(raw_bytes).hexdigest(),
                                    revisionDate=revision_date, membershipHistoryVerified=False, members=raw['stocks']))
