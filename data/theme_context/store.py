"""Explicit private SQLite metadata custody; no default path or acquisition."""
import copy
import json
from pathlib import Path
import sqlite3
from .models import canonical
from .events import checked_records, validate_graph


class EventStore:
    def __init__(self, path, *, source_registry=None, readonly=False):
        if type(readonly) is not bool:
            raise ValueError('INVALID_READ_MODE')
        self.path = Path(path)
        if not self.path.is_absolute():
            raise ValueError('ABSOLUTE_PATH_REQUIRED')
        self.registry = copy.deepcopy(source_registry)
        self.readonly = readonly

    def _connect(self, write=False):
        if write and self.readonly:
            raise ValueError('READ_ONLY')
        if not self.path.is_file() or self.path.is_symlink():
            raise ValueError('STORE_MISSING_OR_ALIAS')
        try:
            return sqlite3.connect(self.path.as_uri() + ('?mode=rw' if write else '?mode=ro'), uri=True, timeout=5)
        except sqlite3.Error:
            raise ValueError('STORE_UNAVAILABLE') from None

    def initialize(self):
        if self.readonly or self.path.exists() or type(self.registry) is not dict:
            raise ValueError('INITIALIZE_DENIED')
        # Exclusive creation never overwrites a preexisting store. No parent mkdir.
        with self.path.open('xb'):
            pass
        try:
            with self._connect(True) as con:
                con.execute('CREATE TABLE events (record_id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)')
                con.execute('PRAGMA user_version=1')
        except (OSError, sqlite3.Error):
            raise ValueError('INITIALIZE_FAILED') from None
        finally:
            if 'con' in locals():
                con.close()

    def _read(self, con):
        if con.execute('PRAGMA user_version').fetchone()[0] != 1:
            raise ValueError('STORE_SCHEMA')
        rows = con.execute('SELECT record_id,payload FROM events ORDER BY rowid LIMIT 10001').fetchall()
        records = []
        for record_id, payload in rows:
            if type(payload) is not str or len(payload.encode('utf-8')) > 65536:
                raise ValueError('CORRUPT_RECORD')
            try:
                value = json.loads(payload)
                if canonical(value) != payload or value.get('recordId') != record_id:
                    raise ValueError('CORRUPT_RECORD')
            except (ValueError, TypeError, AttributeError):
                raise ValueError('CORRUPT_RECORD') from None
            records.append(value)
        checked = checked_records(records, self.registry)
        validate_graph(checked)
        return checked

    def read(self):
        con = self._connect()
        try:
            return self._read(con)
        except sqlite3.Error:
            raise ValueError('STORE_CORRUPT') from None
        finally:
            con.close()

    def ingest(self, records):
        if self.readonly:
            raise ValueError('READ_ONLY')
        incoming = checked_records(records, self.registry)
        con = self._connect(True)
        try:
            con.execute('BEGIN IMMEDIATE')
            existing = self._read(con)
            # Each input was independently bounded and validated. Capacity is
            # the unique stored inventory, not existing + replay batch length.
            # Existing rows win retrieval-only duplicates; conflicting content
            # still fails before any insertion.
            union = {r['recordId']: r for r in existing}
            for record in incoming:
                prior = union.get(record['recordId'])
                if prior is not None:
                    semantic = lambda r: {k: v for k, v in r.items() if k != 'retrievedAt'}
                    if semantic(prior) != semantic(record):
                        raise ValueError('RECORD_CONFLICT')
                else:
                    union[record['recordId']] = record
            combined = checked_records(list(union.values()), self.registry)
            validate_graph(combined)
            known = {r['recordId'] for r in existing}
            inserted = 0
            for record in incoming:
                if record['recordId'] not in known:
                    payload = canonical(record)
                    if len(payload.encode('utf-8')) > 65536:
                        raise ValueError('RECORD_TOO_LARGE')
                    con.execute('INSERT INTO events VALUES (?,?)', (record['recordId'], payload))
                    known.add(record['recordId']); inserted += 1
            con.commit()
            return dict(inserted=inserted, duplicate=len(records)-inserted, failed=0)
        except (ValueError, sqlite3.Error):
            con.rollback()
            raise ValueError('INGEST_REJECTED') from None
        finally:
            con.close()
