"""Explicit goal-level SDK-call authority. No SDK, scheduler or implicit init.

Reservations are never refunded, including uncertain calls and unused logout.
Offline rollback protection additionally requires independently retained custody
of the latest seal; a self-consistent historical database cannot prove recency.
"""
from contextlib import closing, contextmanager
import os
from pathlib import Path
import secrets
import sqlite3

from .provider_publication import canonical, digest, strict_json
from .validation import ByodError, fail, iso_date

SCHEMA = 'CREATE TABLE call_budget (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)'
APP_ID = 0x42474431
DATA_METHODS = ('query_stock_basic', 'query_history_k_data_plus', 'query_trade_dates', 'query_stock_industry')


class CallBudget:
    def __init__(self, binding):
        if type(binding) is not dict or set(binding) != {'goal_id', 'ledger_path', 'cutoff'}:
            fail('BUDGET_BINDING')
        if type(binding['goal_id']) is not str or not 1 <= len(binding['goal_id']) <= 64:
            fail('BUDGET_BINDING')
        iso_date(binding['cutoff'])
        self.binding = dict(binding)
        self.path = Path(binding['ledger_path'])
        self.witness = self.path.with_name(self.path.name + '.custody')

    def _guard(self):
        from .provider_update_task import _safe_path
        _safe_path(self.path)
        _safe_path(self.witness)
        for suffix in ('-journal', '-wal', '-shm'):
            _safe_path(self.path.with_name(self.path.name + suffix))

    def enroll(self):
        """Explicit one-time operator enrollment, never called by worker/update."""
        self._guard()
        try:
            # A retained custody witness blocks replacement of a deleted ledger.
            witness_fd = os.open(self.witness, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(witness_fd)
            fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(fd)
            with closing(sqlite3.connect(self.path)) as con:
                con.execute('BEGIN IMMEDIATE'); con.execute(SCHEMA)
                con.execute(f'PRAGMA application_id={APP_ID}'); con.execute('PRAGMA user_version=1')
                state = dict(binding=self.binding, events={}, calls=[])
                con.execute('INSERT INTO call_budget VALUES (1,?)', (canonical(state),))
                self._witness_append(state)
                con.commit()
        except (OSError, sqlite3.Error):
            fail('BUDGET_ENROLLMENT')

    def _witness_append(self, state):
        with self.witness.open('ab') as stream:
            stream.write((digest(state)+'\n').encode('ascii'))
            stream.flush(); os.fsync(stream.fileno())

    def _witness_check(self, state):
        raw = self.witness.read_bytes()
        if (not raw or len(raw) > 262144 or len(raw) % 65 or not raw.endswith(b'\n')
                or raw[-65:-1] != digest(state).encode('ascii')):
            fail('BUDGET_CUSTODY_OR_ROLLBACK')

    def _validate(self, state):
        if (type(state) is not dict or set(state) != {'binding', 'events', 'calls'}
                or state['binding'] != self.binding or type(state['events']) is not dict
                or len(state['events']) > 3 or type(state['calls']) is not list or len(state['calls']) > 300):
            fail('BUDGET_CORRUPT_OR_CHANGED')
        counts = {}; tokens = set(); sessions = {}
        for event, value in state['events'].items():
            if (type(event) is not str or not event or type(value) is not dict
                    or set(value)!={'identity','ceiling'} or type(value['identity']) is not str
                    or type(value['ceiling']) is not int or not 1<=value['ceiling']<=300):fail('BUDGET_CORRUPT_OR_CHANGED')
        for call in state['calls']:
            if (type(call) is not dict or set(call) != {'token', 'event', 'session', 'request', 'state'}
                    or call['event'] not in state['events'] or call['token'] in tokens
                    or call['state'] not in ('RESERVED', 'INVOKED', 'RETURNED', 'RAISED')
                    or type(call['request']) is not dict):
                fail('BUDGET_CORRUPT_OR_CHANGED')
            tokens.add(call['token']); method = call['request'].get('method')
            if method in ('login', 'logout'):
                key = (call['session'], method)
                if key in sessions: fail('BUDGET_CORRUPT_OR_CHANGED')
                sessions[key] = call
            elif method in DATA_METHODS:
                key = digest(call['request']); counts[key] = counts.get(key, 0) + 1
                if counts[key] > 2: fail('BUDGET_CORRUPT_OR_CHANGED')
            else: fail('BUDGET_CORRUPT_OR_CHANGED')
        for call in state['calls']:
            if any((call['session'], method) not in sessions for method in ('login', 'logout')):
                fail('BUDGET_CORRUPT_OR_CHANGED')
            if sessions[(call['session'], 'login')]['event'] != call['event']:
                fail('BUDGET_CORRUPT_OR_CHANGED')

    @contextmanager
    def _transaction(self, write=False):
        self._guard()
        try:
            with closing(sqlite3.connect(self.path.as_uri() + ('?mode=rw' if write else '?mode=ro'), uri=True, timeout=1)) as con:
                if not write: con.execute('PRAGMA query_only=ON')
                con.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
                if (con.execute('SELECT name,type,sql FROM sqlite_schema ORDER BY name').fetchall() != [('call_budget','table',SCHEMA)]
                        or con.execute('PRAGMA application_id').fetchone()[0] != APP_ID
                        or con.execute('PRAGMA user_version').fetchone()[0] != 1):
                    fail('BUDGET_OWNER')
                rows = con.execute('SELECT id,payload FROM call_budget').fetchall()
                if len(rows) != 1 or rows[0][0] != 1 or len(rows[0][1]) > 1048576: fail('BUDGET_OWNER')
                state = strict_json(rows[0][1]); self._validate(state); self._witness_check(state)
                yield state
                if write:
                    self._validate(state); self._guard()
                    # Append while the SQLite write lock is held. Crash between
                    # witness and commit fails closed; never reconstruct authority.
                    if canonical(state) != rows[0][1]: self._witness_append(state)
                    con.execute('UPDATE call_budget SET payload=? WHERE id=1', (canonical(state),))
                    con.commit()
        except ByodError: raise
        except (OSError, sqlite3.Error, ValueError, TypeError, KeyError): fail('BUDGET_MISSING_OR_CORRUPT')

    def register_event(self, event, identity, *, ceiling=300):
        if any(type(s) is not str or not 1 <= len(s) <= 256 for s in (event, identity)):
            fail('BUDGET_EVENT')
        if type(ceiling) is not int or not 1<=ceiling<=300:fail('BUDGET_EVENT')
        value=dict(identity=identity,ceiling=ceiling)
        with self._transaction(True) as state:
            if event in state['events']:
                if state['events'][event] != value: fail('BUDGET_EVENT_CHANGED')
            else:
                if len(state['events']) >= 3: fail('BUDGET_EVENTS_EXHAUSTED')
                state['events'][event] = value

    def open_session(self, event):
        with self._transaction(True) as state:
            if event not in state['events']: fail('BUDGET_EVENT')
            if len(state['calls']) + 2 > state['events'][event]['ceiling']: fail('BUDGET_EXHAUSTED')
            session = secrets.token_hex(32)
            for method in ('login', 'logout'):
                state['calls'].append(dict(token=secrets.token_hex(32), event=event, session=session,
                                          request=dict(method=method), state='RESERVED'))
            return session

    def auth_token(self, session, method):
        with self._transaction() as state:
            token = next((c['token'] for c in state['calls'] if c['session'] == session and c['request'] == dict(method=method)), None)
            if token is None: fail('BUDGET_SESSION')
            return token

    def reserve(self, event, session, request):
        if type(request) is not dict or request.get('method') not in DATA_METHODS or len(canonical(request)) > 8192:
            fail('BUDGET_REQUEST')
        with self._transaction(True) as state:
            if not any(c['session'] == session and c['event'] == event for c in state['calls']): fail('BUDGET_SESSION')
            if len(state['calls']) >= state['events'][event]['ceiling']: fail('BUDGET_EXHAUSTED')
            if sum(c['request'] == request for c in state['calls']) >= 2: fail('BUDGET_REQUEST_EXHAUSTED')
            token = secrets.token_hex(32)
            state['calls'].append(dict(token=token, event=event, session=session, request=request, state='RESERVED'))
            return token

    def _transition(self, token, expected, result):
        with self._transaction(True) as state:
            call = next((c for c in state['calls'] if c['token'] == token), None)
            if call is None or call['state'] != expected: fail('BUDGET_CALL_STATE')
            call['state'] = result

    def invoked(self, token): self._transition(token, 'RESERVED', 'INVOKED')

    def finish(self, token, outcome):
        if outcome not in ('RETURNED', 'RAISED'): fail('BUDGET_CALL_STATE')
        self._transition(token, 'INVOKED', outcome)

    def summary(self):
        with self._transaction() as state:
            calls = state['calls']
            return dict(spent=len(calls), remaining=300-len(calls), events=len(state['events']),
                        authentication_reserved=sum(c['request']['method'] in ('login','logout') for c in calls),
                        data_reserved=sum(c['request']['method'] in DATA_METHODS for c in calls),
                        uncertain=sum(c['state'] in ('RESERVED','INVOKED') for c in calls), seal=digest(state))

    def event_status(self,event):
        with self._transaction() as state:
            value=state['events'].get(event)
            return None if value is None else dict(**value,remaining=max(0,value['ceiling']-len(state['calls'])))

    def call(self, event, session, request, function):
        token = (self.auth_token(session, request['method']) if request['method'] in ('login','logout')
                 else self.reserve(event, session, request))
        self.invoked(token)
        try:
            result = function()
        except BaseException:
            self.finish(token, 'RAISED')
            raise
        self.finish(token, 'RETURNED')
        return result
