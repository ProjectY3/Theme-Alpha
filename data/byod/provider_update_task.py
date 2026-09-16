"""Default-disabled, one-event dispatcher; no timer, store or SDK on import."""
import argparse
from datetime import datetime
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import time

from .validation import fail

MAX_BYTES = 16384
FIELDS = {'schema_version', 'enabled', 'event_id', 'collection_config',
          'target_digest', 'command', 'sequence', 'not_before', 'expires_at',
          'state_directory', 'protected_paths'}
DEVICE_NAME = re.compile(r'(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', re.IGNORECASE)


def _absolute(value):
    if type(value) is not str or not 1 <= len(value) <= 2048:
        fail('TASK_PATH')
    path = Path(value)
    if not path.is_absolute() or '..' in path.parts or '\x00' in value:
        fail('TASK_PATH')
    # Reject Windows alternate streams / reserved aliases, not drive colons.
    for part in path.parts[1:]:
        if ':' in part or part.endswith((' ', '.')) or DEVICE_NAME.fullmatch(part):
            fail('TASK_PATH')
    return path


def _safe_path(value, protected=(), *, directory=False, denied_root=False):
    path = _absolute(str(value))
    for part in (path, *path.parents):
        if part.is_symlink() or (part.exists() and
                getattr(part.lstat(), 'st_file_attributes', 0) & 0x400):
            fail('TASK_PATH_ALIAS')
        if not denied_root and ((part / '.git').exists() or part.name.lower() in ('public', 'wwwroot', '.next')):
            fail('TASK_PRIVATE_PATH')
    resolved = path.resolve()
    for denied in protected:
        if resolved == denied or denied in resolved.parents:
            fail('TASK_PROTECTED_PATH')
    if directory and not path.is_dir():
        fail('TASK_STATE_DIRECTORY')
    if path.exists() and not directory and not denied_root:
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            fail('TASK_PATH_ALIAS')
    return resolved


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            fail('TASK_JSON')
        result[key] = value
    return result


def _read(path):
    before = path.stat()
    if before.st_size > MAX_BYTES or before.st_nlink != 1 or not stat.S_ISREG(before.st_mode):
        fail('TASK_FILE')
    with path.open('rb') as stream:
        opened = os.fstat(stream.fileno())
        if (before.st_dev, before.st_ino) != (opened.st_dev, opened.st_ino):
            fail('TASK_FILE_CHANGED')
        data = stream.read(MAX_BYTES + 1)
        after = os.fstat(stream.fileno())
    identity = lambda info: (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_nlink)
    if len(data) > MAX_BYTES or identity(opened) != identity(after):
        fail('TASK_FILE_CHANGED')
    value = json.loads(data.decode('utf-8-sig'), object_pairs_hook=_unique)
    return value, hashlib.sha256(data).hexdigest()


def _instant(value):
    if type(value) is not str or len(value) > 40 or 'T' not in value:
        fail('TASK_TIME')
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None or parsed.utcoffset() is None or not 1970 <= parsed.year <= 9998:
        fail('TASK_TIME')
    return parsed.timestamp()


def _load(path):
    path = _safe_path(path)
    raw, digest = _read(path)
    if type(raw) is not dict or set(raw) not in (FIELDS,FIELDS|{'baseline','call_ceiling'}):
        fail('TASK_SCHEMA')
    if raw['schema_version'] != 'provider-update-task.v1' or type(raw['enabled']) is not bool:
        fail('TASK_SCHEMA')
    if (type(raw['event_id']) is not str or
            not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}', raw['event_id'])
            or DEVICE_NAME.fullmatch(raw['event_id'])):
        fail('TASK_EVENT')
    if type(raw['target_digest']) is not str or not re.fullmatch('[0-9a-f]{64}', raw['target_digest']):
        fail('TASK_TARGET')
    if raw['command'] not in ('update', 'resume') or type(raw['sequence']) is not int or not 1 <= raw['sequence'] < 2**63:
        fail('TASK_COMMAND')
    start, end = _instant(raw['not_before']), _instant(raw['expires_at'])
    if not 0 < end - start <= 86400:
        fail('TASK_TIME')
    _absolute(raw['collection_config']); _absolute(raw['state_directory'])
    if 'baseline' in raw:
        baseline=raw['baseline']
        if (type(baseline) is not dict or set(baseline)!={'path','sha256'}
                or type(baseline['sha256']) is not str or not re.fullmatch('[0-9a-f]{64}',baseline['sha256'])
                or type(raw['call_ceiling']) is not int or not 1<=raw['call_ceiling']<=300):fail('TASK_BUDGET')
        _absolute(baseline['path'])
    protected = raw['protected_paths']
    if type(protected) is not list or len(protected) > 32:
        fail('TASK_PROTECTED_PATH')
    # Lexical validation only here: disabled never resolves collection/state.
    for denied in protected:
        _absolute(denied)
    return raw, digest, start, end


def _window(start, end, clock):
    now = clock()
    if type(now) not in (int, float) or not math.isfinite(now):
        fail('TASK_TIME')
    return 'NOT_DUE' if now < start else 'EXPIRED' if now >= end else None


def _marker_read(path, raw, task_digest):
    value, _ = _read(path)
    if (type(value) is not dict or set(value) != {'schema_version', 'task_digest', 'collection_digest', 'state',
                                               'event_id', 'target_digest', 'command', 'sequence'}
            or value['schema_version'] != 'provider-update-event.v1' or value['state'] != 'CONSUMED_OUTCOME_UNKNOWN'
            or value['task_digest'] != task_digest or type(value['collection_digest']) is not str
            or not re.fullmatch('[0-9a-f]{64}', value['collection_digest'])
            or type(value['sequence']) is not int
            or any(value[key] != raw[key] for key in ('event_id', 'target_digest', 'command', 'sequence'))):
        fail('TASK_MARKER_CONFLICT')
    return value


def _run(path, command, clock, transport, sleep):
    if command not in ('run-once', 'status', 'resume-consumed'):
        fail('TASK_COMMAND')
    raw, task_digest, start, end = _load(path)
    def result(state, **extra):
        return dict(state=state, sequence=raw['sequence'], attempts=0, **extra)
    if not raw['enabled']:
        return result('DISABLED')
    if command != 'status':
        waiting = _window(start, end, clock)
        if waiting:
            return result(waiting)
    protected = tuple(_safe_path(p, denied_root=True) for p in raw['protected_paths'])
    _safe_path(path, protected)
    state = _safe_path(raw['state_directory'], protected, directory=True)
    marker = _safe_path(state / (raw['event_id'] + '.json'), protected)
    if command == 'status':
        if not marker.exists():
            return result('NOT_DISPATCHED')
        _marker_read(marker, raw, task_digest)
        return result('CONSUMED_OUTCOME_UNKNOWN')

    from .provider_config import load_config, require_writer
    from .provider_publication import config_value, describe
    from .baostock_adapter import policy_value
    collection_path = _safe_path(raw['collection_config'], protected)
    initial = load_config(collection_path)
    require_writer(initial)
    _safe_path(initial.data_root, protected, directory=True)
    policy_value(initial.policy)
    if (initial.budget is not None)!=('baseline' in raw):fail('TASK_BUDGET')
    if describe(initial).digest != raw['target_digest']:
        fail('TASK_TARGET_CHANGED')
    collection_digest = hashlib.sha256(json.dumps(config_value(initial), sort_keys=True,
        separators=(',', ':')).encode()).hexdigest()

    def current():
        checked, digest, _, _ = _load(path)
        if checked != raw or digest != task_digest:
            fail('TASK_CONFIG_CHANGED')
        if _window(start, end, clock):
            fail('TASK_WINDOW_CLOSED')
        _safe_path(state, protected, directory=True)
        config = load_config(_safe_path(collection_path, protected))
        policy_value(config.policy)
        if config != initial or describe(config).digest != raw['target_digest']:
            fail('TASK_CONFIG_CHANGED')
        return config

    current()
    identity = dict(schema_version='provider-update-event.v1', task_digest=task_digest,
                    collection_digest=collection_digest, state='CONSUMED_OUTCOME_UNKNOWN',
                    **{key: raw[key] for key in ('event_id', 'target_digest', 'command', 'sequence')})
    if command=='resume-consumed':
        if initial.budget is None or not marker.exists():fail('TASK_RESUME_IDENTITY')
        if _marker_read(marker,raw,task_digest)!=identity:fail('TASK_MARKER_CONFLICT')
        from .provider_run_store import PublicationRunStore,TERMINAL
        status=PublicationRunStore(current(),clock=clock).status(raw['sequence'])
        if status.target_digest!=raw['target_digest']:fail('TASK_RESUME_IDENTITY')
        if status.state in TERMINAL and status.state!='PARTIAL':return result('ALREADY_DISPATCHED',run_state=status.state)
        from .provider_update import execute
        underlying=execute(current,'resume',sequence=raw['sequence'],transport=transport,sleep=sleep,clock=clock,
            budget_event=raw['event_id'],baseline=raw['baseline'],call_ceiling=raw['call_ceiling'])
        return dict(state='RESUMED',sequence=raw['sequence'],attempts=underlying['invocation_attempts'],run_state=underlying['state'])
    try:
        # O_EXCL consumes authority before any owner call, including failures.
        fd = os.open(marker, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        if _marker_read(_safe_path(marker, protected), raw, task_digest) != identity:
            fail('TASK_MARKER_CONFLICT')
        return result('ALREADY_DISPATCHED')
    with os.fdopen(fd, 'wb') as stream:
        stream.write(json.dumps(identity, sort_keys=True, separators=(',', ':')).encode())
        stream.flush()
        os.fsync(stream.fileno())
    if os.name != 'nt':
        directory_fd = os.open(state, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    current()  # Post-claim drift/expiry/revocation leaves the event consumed.
    from .provider_update import execute
    bounded=dict(budget_event=raw['event_id'],baseline=raw['baseline'],call_ceiling=raw['call_ceiling']) if initial.budget is not None else {}
    underlying = execute(current, raw['command'], sequence=raw['sequence'],
                         transport=transport, sleep=sleep, clock=clock,**bounded)
    return dict(state='DISPATCHED', sequence=raw['sequence'],
                attempts=underlying['invocation_attempts'], run_state=underlying['state'])


def run_task(path, command='run-once', *, clock=time.time, transport=None, sleep=time.sleep):
    """One event only. Dependency injection is for explicit synthetic tests."""
    try:
        return _run(path, command, clock, transport, sleep)
    except (OSError, ValueError, TypeError, OverflowError):
        fail('TASK_REJECTED')


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        fail('TASK_ARGUMENTS')


def main(argv=None):
    parser = _Parser(description='Default-disabled one-event provider task; no timer installation.')
    parser.add_argument('--task', required=True)
    parser.add_argument('command', choices=('run-once', 'status','resume-consumed'))
    try:
        args = parser.parse_args(argv)
        value = run_task(args.task, args.command)
        code = 2 if value.get('run_state') in ('FAILED', 'EXPIRED', 'CANCELLED') or value['state'] == 'EXPIRED' else 0
    except KeyboardInterrupt:
        value, code = dict(state='INTERRUPTED_OUTCOME_UNKNOWN'), 130
    except Exception:
        value, code = dict(state='REJECTED', reason='INVALID_TASK_OR_STATE'), 2
    print(json.dumps(value, separators=(',', ':')), flush=True)
    return code


if __name__ == '__main__':
    raise SystemExit(main())
