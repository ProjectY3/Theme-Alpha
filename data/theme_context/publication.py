"""Immutable UTF-8 snapshot bytes with an atomic, bounded index. No fetches."""
import hashlib
import os
from pathlib import Path
import uuid
from .membership import theme_id, strict_json
from .models import canonical, fields, hash_value
from .snapshot import validate_snapshot
from .time import day

LIMIT = 256 * 1024


def _root(root):
    path = Path(root)
    if not path.is_absolute():
        raise ValueError('CONTEXT_ROOT')
    for ancestor in (path, *path.parents):
        if ancestor.is_symlink() or (hasattr(ancestor, 'is_junction') and ancestor.is_junction()):
            raise ValueError('CONTEXT_ROOT_ALIAS')
    return path


def _bytes(path):
    if path.is_symlink():
        raise ValueError('CONTEXT_ALIAS')
    with path.open('rb') as stream:
        data = stream.read(LIMIT+1)
    if len(data) > LIMIT:
        raise ValueError('CONTEXT_LIMIT')
    return data


def _index(root, theme):
    path = root / ('index-'+theme+'.json')
    if not path.exists():
        return dict(schemaVersion='theme-context-index.v1', theme=theme, snapshots={}, latest=None)
    value = strict_json(_bytes(path))
    fields(value, {'schemaVersion', 'theme', 'snapshots', 'latest'})
    if value['schemaVersion'] != 'theme-context-index.v1' or value['theme'] != theme or type(value['snapshots']) is not dict:
        raise ValueError('CONTEXT_INDEX')
    for key, digest in value['snapshots'].items():
        day(key); hash_value(digest)
    if value['latest'] != max(value['snapshots'], default=None):
        raise ValueError('CONTEXT_INDEX')
    return value


def publish_snapshot(root, value, *, membership, source_registry, require_new_root=False):
    """Single explicit writer. Failed index replacement retains prior publication."""
    lock = None
    temp = None
    try:
        validate_snapshot(value, membership, source_registry)
        root = _root(root); theme = theme_id(value['theme']['id']); date = value['snapshotAsOf']; day(date)
        data = canonical(value).encode('utf-8')
        if len(data) > LIMIT:
            raise ValueError('CONTEXT_LIMIT')
        digest = hashlib.sha256(data).hexdigest()
        if type(require_new_root) is not bool:
            raise ValueError('CONTEXT_ROOT')
        if require_new_root:
            # Exclusive creation, never reuse a historical publication root.
            root.mkdir(exist_ok=False)
        # Readers verify this exact byte hash before parse. Never reserialize in
        # JavaScript to compare floats; filename and index bind raw UTF-8 bytes.
        lock = root / '.publish.lock'
        with lock.open('xb'):
            pass
        try:
            index = _index(root, theme)
            if date in index['snapshots'] and index['snapshots'][date] != digest:
                raise ValueError('CONTEXT_HISTORICAL_CONFLICT')
            target = root / ('snapshot-'+digest+'.json')
            if target.exists():
                if _bytes(target) != data:
                    raise ValueError('CONTEXT_DIGEST')
            else:
                with target.open('xb') as stream:
                    stream.write(data); stream.flush(); os.fsync(stream.fileno())
            index['snapshots'][date] = digest
            index['latest'] = max(index['snapshots'])
            encoded = canonical(index).encode('utf-8')
            if len(encoded) > LIMIT:
                raise ValueError('CONTEXT_LIMIT')
            temp = root / ('.index-'+uuid.uuid4().hex+'.tmp')
            with temp.open('xb') as stream:
                stream.write(encoded); stream.flush(); os.fsync(stream.fileno())
            os.replace(temp, root / ('index-'+theme+'.json'))
            return digest
        finally:
            if temp is not None and temp.exists():
                temp.unlink()
            lock.unlink()
    except (OSError, ValueError, TypeError):
        raise ValueError('CONTEXT_PUBLICATION_FAILED') from None


def read_snapshot(root, theme, as_of=None, *, membership, source_registry):
    try:
        theme_id(theme)
        if as_of is not None:
            day(as_of)
        if membership['theme'] != theme:
            raise ValueError('CONTEXT_THEME')
        root = _root(root); index = _index(root, theme)
        chosen = as_of if as_of is not None else index['latest']
        if chosen not in index['snapshots']:
            return None
        digest = index['snapshots'][chosen]
        data = _bytes(root / ('snapshot-'+digest+'.json'))
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('CONTEXT_DIGEST')
        value = validate_snapshot(strict_json(data), membership, source_registry)
        if value['theme']['id'] != theme or value['snapshotAsOf'] != chosen:
            raise ValueError('CONTEXT_IDENTITY')
        return value
    except (OSError, ValueError, KeyError, TypeError):
        raise ValueError('CONTEXT_UNAVAILABLE') from None
