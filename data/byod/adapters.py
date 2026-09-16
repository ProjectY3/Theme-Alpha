"""Explicit local readers. SQLite accepts only static closed ordinary-table snapshots."""
from collections.abc import Mapping
from contextlib import closing
import csv
import re
import sqlite3
from typing import Protocol

from .models import Limits, NormalizedDataset
from .validation import (HEADERS, ByodError, fail, local_path, normalize_rows,
                         parse_manifest, protected_set, source_receipt, validate_limits)


class Adapter(Protocol):
    def read(self, source, manifest, *, protected_paths, limits: Limits = Limits()) -> NormalizedDataset: ...


def finish(source, protected, receipt, result, limits):
    if source_receipt(source, protected, limits) != receipt:
        fail('SOURCE_CHANGED')
    return result


class CSVAdapter:
    def read(self, source, manifest, *, protected_paths, limits=Limits()):
        protected = protected_set(protected_paths)
        metadata = parse_manifest(manifest)
        receipt = source_receipt(source, protected, limits)
        try:
            with local_path(source).open('r', encoding='utf-8-sig', newline='') as stream:
                reader = csv.reader(stream, strict=True)
                header = next(reader, None)
                if header is None or len(header) > limits.max_columns or tuple(header) != HEADERS:
                    fail('CSV_HEADER')
                def rows():
                    for ordinal, values in enumerate(reader, 1):
                        if len(values) != len(header):
                            fail('ROW_SCHEMA', ordinal)
                        yield dict(zip(header, values))
                result = normalize_rows(rows(), metadata, 'csv.v1', receipt, limits)
            return finish(source, protected, receipt, result, limits)
        except ByodError:
            raise
        except (OSError, UnicodeError, csv.Error):
            fail('CSV_READ')


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]{0,62}', value):
        fail('SQL_IDENTIFIER')
    return '"' + value + '"'


class SQLiteAdapter:
    def __init__(self, table, columns, *, static_snapshot):
        if static_snapshot is not True:
            fail('STATIC_SNAPSHOT_REQUIRED')
        identifier(table)
        if not isinstance(columns, Mapping) or set(columns) != set(HEADERS):
            fail('COLUMN_MAPPING')
        for value in columns.values():
            identifier(value)
        if len(set(columns.values())) != len(columns):
            fail('COLUMN_MAPPING')
        self.table = table
        self.columns = dict(columns)

    def read(self, source, manifest, *, protected_paths, limits=Limits()):
        protected = protected_set(protected_paths)
        metadata = parse_manifest(manifest)
        validate_limits(limits)
        receipt = source_receipt(source, protected, limits)
        uri = local_path(source).as_uri() + '?mode=ro&immutable=1'
        try:
            with closing(sqlite3.connect(uri, uri=True)) as connection:
                connection.execute('PRAGMA query_only=ON').close()
                connection.execute('PRAGMA trusted_schema=OFF').close()
                with closing(connection.execute('SELECT type, sql FROM sqlite_schema WHERE name=?', (self.table,))) as cursor:
                    entry = cursor.fetchone()
                if entry is None or entry[0] != 'table' or not re.match(r'^CREATE\s+TABLE\b', entry[1] or '', re.I):
                    fail('ORDINARY_TABLE_REQUIRED')
                with closing(connection.execute('PRAGMA table_xinfo(' + identifier(self.table) + ')')) as cursor:
                    columns = cursor.fetchall()
                if len(columns) > limits.max_columns or any(c[6] != 0 for c in columns):
                    fail('COLUMN_LIMIT')
                if not set(self.columns.values()) <= {c[1] for c in columns}:
                    fail('COLUMN_MAPPING')
                sql = 'SELECT ' + ','.join(identifier(self.columns[h]) for h in HEADERS) + ' FROM ' + identifier(self.table)
                with closing(connection.execute(sql)) as cursor:
                    rows = (dict(zip(HEADERS, values)) for values in cursor)
                    result = normalize_rows(rows, metadata, 'sqlite.v1', receipt, limits)
            return finish(source, protected, receipt, result, limits)
        except ByodError:
            raise
        except (sqlite3.Error, OSError, ValueError):
            fail('SQLITE_READ')
