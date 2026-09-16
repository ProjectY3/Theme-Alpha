"""Bounded, successful-proof reuse for one synchronous read request only."""
from contextvars import ContextVar
from contextlib import contextmanager
from dataclasses import fields, is_dataclass
from functools import wraps
from pathlib import PurePath
import json

_current = ContextVar('provider_read_validation', default=None)


@contextmanager
def scope(*, fresh=False):
    if _current.get() is not None and not fresh:
        yield
        return
    token = _current.set(dict(entries={}, bytes=0, byte_limit=0, count_limit=0))
    try:
        yield
    finally:
        _current.reset(token)


def read_scope(function):
    @wraps(function)
    def wrapped(self, *args, **kwargs):
        with scope():
            config_key(self.config)
            return function(self, *args, **kwargs)
    return wrapped


def request_scope(function):
    @wraps(function)
    def wrapped(*args, **kwargs):
        with scope(fresh=True):
            return function(*args, **kwargs)
    return wrapped


def config_key(config):
    context = _current.get()
    if context is not None:
        limit = min(64 * 1024 * 1024, 2 * config.max_generation_bytes + 131072)
        count = min(1024, 16 * (len(config.symbols) + len(config.references)) + 32)
        if not context['byte_limit']:
            context['byte_limit'], context['count_limit'] = limit, count
        else:
            context['byte_limit'] = min(context['byte_limit'], limit)
            context['count_limit'] = min(context['count_limit'], count)
        if (context['bytes'] > context['byte_limit'] or
                len(context['entries']) > context['count_limit']):
            context['entries'].clear();context['bytes']=0
    return content_key(config)  # Full typed fields, never caller-controlled repr.


def content_key(value):
    def typed(item):
        kind=type(item)
        if item is None or kind in (str,int,float,bool):return item
        if kind is tuple:return ['tuple',[typed(v) for v in item]]
        if kind is list:return ['list',[typed(v) for v in item]]
        if kind is dict:
            if any(type(k) is not str for k in item):raise TypeError('Non-string mapping key')
            return ['dict',[(k,typed(item[k])) for k in sorted(item)]]
        if isinstance(item,PurePath):return ['path',kind.__module__+'.'+kind.__qualname__,str(item)]
        if is_dataclass(item) and not isinstance(item, type):
            return ['dataclass',kind.__module__+'.'+kind.__qualname__,
                    [(field.name,typed(getattr(item,field.name))) for field in fields(item)]]
        raise TypeError('Unsupported validation key type')
    return json.dumps(typed(value), ensure_ascii=False,
        sort_keys=True, separators=(',', ':'), allow_nan=False)


def reuse(key, *, copy_result=None):
    """Only internal pure validators use this; no public trusted-input flag."""
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            context = _current.get()
            if context is None:
                return function(*args, **kwargs)
            try:
                exact = key(*args, **kwargs)
                cache_key = (function.__module__, function.__name__, exact)
                hash(cache_key)
                size = len(repr(cache_key).encode('utf8'))
            except (ValueError, TypeError, AttributeError, KeyError, RecursionError):
                return function(*args, **kwargs)  # Preserve original validation errors.
            if cache_key in context['entries']:
                result = context['entries'][cache_key]
                return copy_result(result) if copy_result else result
            result = function(*args, **kwargs)  # Exceptions never establish proof.
            if key(*args, **kwargs) != exact:
                return result  # Changed input is never recorded under old proof.
            # Bound serialized key/value budget; entry count also bounds objects.
            charge = 2 * size
            if (len(context['entries']) < context['count_limit'] and
                    context['bytes'] + charge <= context['byte_limit']):
                context['entries'][cache_key] = copy_result(result) if copy_result else result
                context['bytes'] += charge
            return result
        return wrapped
    return decorate
