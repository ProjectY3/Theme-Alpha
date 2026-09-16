"""Explicit private publication/run SQLite owner. Never performs transport."""
from contextlib import closing, contextmanager
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timezone
import math
import os
import re
import secrets
import sqlite3
import time

from .baostock_adapter import canonical, policy_value
from .provider_store import ProviderGenerationStore, EntitySnapshot, EntityHealth, make_generation, price_digest
from .provider_publication import (describe, descriptor, config_for, required_jobs, receipt_payload,
    decode_receipt, make_publication, decode_publication, strict_json, digest, _stored_config)
from .validation import ByodError, fail
from .provider_config import require_writer
from ._read_validation import read_scope, config_key
from ._published_read_cache import ValidatedReadCache

APP_ID=0x42505331
SCHEMA='CREATE TABLE provider_state (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)'
TERMINAL=('FAILED','EXPIRED','CANCELLED','PUBLISHED','PARTIAL')
TRANSIENT=('CONNECT','SOCKET_TIMEOUT','WORKER_TIMEOUT')
FAILURES=('CONNECT','SOCKET_TIMEOUT','WORKER_TIMEOUT','SDK_ERROR','SDK_IMPORT','WORKER_OUTPUT','PAGE_LIMIT',
          'VALIDATION','PAYLOAD_LIMIT','ATTEMPT_BUDGET','DEADLINE','CANCELLED','BASE_CONFLICT',
          'BUDGET_REQUIRED','BUDGET_EXHAUSTED','BUDGET_REQUEST_EXHAUSTED')
TOKEN=re.compile(r'[0-9a-f]{64}')


@dataclass(frozen=True)
class RunStatus:
    sequence: int
    target_digest: str
    state: str
    attempts: int
    successes: int
    jobs: int
    failure: str | None


@dataclass(frozen=True)
class ReadSnapshot:
    publication: object
    run: RunStatus | None
    health_revision: int
    high_water: int
    stale: bool
    update_failed: bool
    terminal_runs: tuple[RunStatus,...]


@dataclass(frozen=True)
class _ReadProof:
    """Only post-validation page inputs; never a management state."""
    last_clock: float
    health_revision: int
    high_water: int
    terminal_runs: tuple[RunStatus,...]
    active: RunStatus | None
    deadline: float | None
    active_failed: bool

    def snapshot(self,publication,now):
        run=self.active
        if run is not None and now>=self.deadline:
            run=replace(run,state='EXPIRED',failure='DEADLINE')
        if run is None:run=self.terminal_runs[-1] if self.terminal_runs else None
        unhealthy=run is not None and run.state!='PUBLISHED'
        failed=unhealthy and (run.state in ('FAILED','EXPIRED','CANCELLED','PARTIAL') or self.active_failed)
        return ReadSnapshot(publication,run,self.health_revision,self.high_water,
                            bool(publication and unhealthy),bool(publication and failed),self.terminal_runs)


@dataclass(frozen=True)
class Reservation:
    job_id: str
    token: str
    request_json: str
    expires_at: float

    @property
    def request(self):return strict_json(self.request_json)


def _keys(value,keys):
    if type(value) is not dict or set(value)!=set(keys.split()):fail('RUN_STORE_SCHEMA')


def _integer(value,minimum=0,maximum=2**63-1):
    if type(value) is not int or not minimum<=value<=maximum:fail('RUN_STORE_SCHEMA')


def _token(value):
    if type(value) is not str or not TOKEN.fullmatch(value):fail('RUN_STORE_TOKEN')


class PublicationRunStore:
    def __init__(self,config,*,clock=time.time):
        self.config=config;self.clock=clock;self.path=config.data_root/'provider-state.db'
        # Reuse the exact v1 alias/protected/sidecar safety implementation with
        # this separate filename; never invoke its schema/read/init methods.
        self._guard_owner=ProviderGenerationStore(config);self._guard_owner.path=self.path
        self._read_cache=ValidatedReadCache()

    @property
    def logical_byte_limit(self):
        return 2*self.config.max_generation_bytes+1024*1024+16*16384+131072+4096

    def _now(self):
        value=self.clock()
        if type(value) not in (int,float) or not math.isfinite(value) or not 0<=value<=1e12:fail('RUN_CLOCK')
        return value

    def _guard(self):
        policy_value(self.config.policy)
        # Strict current config validation includes non-Git roots and limits.
        describe(self.config);self._guard_owner.guard()

    def _owned(self,con):
        schema=con.execute('SELECT name,type,sql FROM sqlite_schema ORDER BY name').fetchall()
        if schema!=[('provider_state','table',SCHEMA)] or con.execute('PRAGMA application_id').fetchone()[0]!=APP_ID or con.execute('PRAGMA user_version').fetchone()[0]!=1:
            fail('UNRELATED_PUBLICATION_STORE')

    def initialize(self):
        require_writer(self.config)
        self._guard()
        if self.path.exists():
            with self._connection(False,management=True):pass
            return
        fd=os.open(self.path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
        try:
            with closing(sqlite3.connect(self.path.as_uri()+'?mode=rw',uri=True,timeout=self.config.lock_timeout_seconds)) as con:
                con.execute('BEGIN IMMEDIATE');con.execute(SCHEMA)
                con.execute(f'PRAGMA application_id={APP_ID}');con.execute('PRAGMA user_version=1')
                value=dict(schema='provider-state.v1',high_water=0,health_revision=0,last_clock=self._now(),publication=None,active=None,terminal=[])
                con.execute('INSERT INTO provider_state VALUES (1,?)',(canonical(value),));self._guard();con.commit()
        except BaseException:
            # Keep the exclusively consumed file for explicit diagnosis; never
            # silently reinitialize it after an interrupted ownership transaction.
            raise

    @contextmanager
    def _connection(self,write,*,management=False,publication_read=False):
        if write or management:require_writer(self.config)
        if write or management:self._read_cache.clear()
        self._guard()
        if not self.path.exists():fail('PUBLICATION_STORE_ABSENT')
        try:
            with closing(sqlite3.connect(self.path.as_uri()+('?mode=rw' if write else '?mode=ro'),uri=True,timeout=self.config.lock_timeout_seconds)) as con:
                if not write:con.execute('PRAGMA query_only=ON')
                con.execute('BEGIN IMMEDIATE' if write else 'BEGIN');self._owned(con)
                row=con.execute('SELECT payload FROM provider_state WHERE id=1').fetchone()
                if row is None or con.execute('SELECT count(*) FROM provider_state').fetchone()[0]!=1:fail('RUN_STORE_SCHEMA')
                if publication_read and not write and not management:
                    # Exact freshly read content, full typed config and loaded
                    # validation contract. No mtime/revision-only authority.
                    key=('published-read.v2',str(self.path),config_key(self.config),row[0])
                    def validated():
                        state=self._validate(row[0])
                        pub=decode_publication(state['publication'],self.config) if state['publication'] else None
                        active=state['active']
                        proof=_ReadProof(state['last_clock'],state['health_revision'],state['high_water'],
                            tuple(RunStatus(**r) for r in state['terminal']),
                            RunStatus(**self._summary(active)) if active is not None else None,
                            active['deadline'] if active is not None else None,
                            active is not None and any(a['state'] in ('FAILED','EXPIRED') for a in active['attempts']))
                        return proof,pub
                    state,pub=self._read_cache.read(key,validated)
                else:state=self._validate(row[0],management=write or management)
                now=self._now()
                last_clock=state.last_clock if publication_read and not write and not management else state['last_clock']
                if now<last_clock:fail('RUN_CLOCK_BACKWARDS')
                try:
                    yield (state,now,pub) if publication_read and not write and not management else (state,now)
                    if write:
                        if canonical(state)==row[0]:
                            con.commit()
                            return
                        state['last_clock']=now;state['health_revision']+=1
                        encoded=canonical(state);self._validate(encoded,management=True);self._guard()
                        con.execute('UPDATE provider_state SET payload=? WHERE id=1',(encoded,));con.commit()
                except BaseException:con.rollback();raise
        except ByodError:self._read_cache.clear();raise
        except (sqlite3.Error,OSError,ValueError,TypeError,KeyError,AttributeError):
            self._read_cache.clear();fail('PUBLICATION_STORE_IO_OR_CORRUPT')

    def _validate(self,text,*,management=False):
        if type(text) is not str or len(text.encode('utf8'))>self.logical_byte_limit:fail('RUN_STORE_LIMIT')
        state=strict_json(text)
        _keys(state,'schema high_water health_revision last_clock publication active terminal'+(' bounded' if 'bounded' in state else ''))
        bounded=state.get('bounded')
        if bounded is not None:
            _keys(bounded,'binding settled plans')
            binding=asdict(self.config.budget) if self.config.serving_only and self.config.budget is not None else self.config.budget
            if binding is None or bounded['binding']!=binding:fail('BUDGET_BINDING')
            if type(bounded['plans']) is not list or len(bounded['plans'])>3:fail('RUN_RETENTION')
            if bounded['settled'] is not None:self._validate_active(bounded['settled'],state,management=True)
            seen=set()
            for plan in bounded['plans']:
                _keys(plan,'sequence descriptor outcomes');_integer(plan['sequence'],1,state['high_water'])
                if plan['sequence'] in seen:fail('RUN_RETENTION')
                seen.add(plan['sequence'])
                cfg=_stored_config(plan['descriptor'],self.config);desc=descriptor(plan['descriptor'],cfg)
                outcomes=plan['outcomes'];_keys(outcomes,'planned reused failed pending deferred short jobs')
                if [j.get('id') for j in outcomes['jobs']]!=[key for key,_ in required_jobs(desc,cfg)]:fail('RUN_PLAN')
                if outcomes['planned']!=len(outcomes['jobs']):fail('RUN_PLAN')
                for key,label in [('reused','REUSED'),('failed','FAILED'),('pending','WAITING'),('deferred','DEFERRED'),('short','SHORT')]:
                    if outcomes[key]!=sum(j['state']==label for j in outcomes['jobs']):fail('RUN_PLAN')
                for job in outcomes['jobs']:
                    _keys(job,'id state receipt_digest failures actual_cutoff')
                    if job['state'] not in ('SUCCESS','REUSED','FAILED','WAITING','DEFERRED','SHORT'):fail('RUN_PLAN')
                    if job['state'] in ('SUCCESS','REUSED','SHORT'):_token(job['receipt_digest'])
                    elif job['receipt_digest'] is not None:fail('RUN_PLAN')
                    if type(job['failures']) is not list or any(f not in FAILURES for f in job['failures']):fail('RUN_PLAN')
                settled=bounded['settled']
                if settled and settled['sequence']==plan['sequence'] and (outcomes!=self._outcomes(settled) or plan['descriptor']!=settled['descriptor']):fail('RUN_PLAN')
        if state['schema']!='provider-state.v1':fail('RUN_STORE_SCHEMA')
        _integer(state['high_water']);_integer(state['health_revision'])
        if type(state['last_clock']) not in (int,float) or not math.isfinite(state['last_clock']):fail('RUN_CLOCK')
        if state['publication'] is not None:
            cfg=_stored_config(state['publication']['descriptor'],self.config) if management else self.config
            decode_publication(state['publication'],cfg)
        if type(state['terminal']) is not list or len(state['terminal'])>16:fail('RUN_RETENTION')
        sequences=[]
        for summary in state['terminal']:
            _keys(summary,'sequence target_digest state attempts successes jobs failure')
            _integer(summary['sequence'],1,state['high_water']);_token(summary['target_digest'])
            _integer(summary['jobs'],1,256);_integer(summary['attempts'],0,summary['jobs']*2);_integer(summary['successes'],0,summary['jobs'])
            if summary['state'] not in TERMINAL or summary['failure'] not in (None,*FAILURES) or len(canonical(summary).encode('utf8'))>16384:fail('RUN_RETENTION')
            if (bounded is None and summary['successes']>summary['attempts']) or (summary['state']=='PUBLISHED' and (summary['successes']!=summary['jobs'] or summary['failure'] is not None)) or (summary['state']!='PUBLISHED' and summary['failure'] is None):fail('RUN_RETENTION')
            sequences.append(summary['sequence'])
        active=state['active']
        if active is not None:
            self._validate_active(active,state,management=management);sequences.append(active['sequence'])
        if sequences!=sorted(set(sequences)) or (sequences[-1] if sequences else 0)!=state['high_water']:fail('RUN_SEQUENCE')
        return state

    def _validate_active(self,run,state,*,management=False):
        _keys(run,'sequence descriptor target_digest base_revision base_digest created deadline max_attempts total_budget session_budget state jobs attempts session failure')
        _integer(run['sequence'],1,state['high_water']);_integer(run['base_revision'])
        if run['base_digest'] is not None:_token(run['base_digest'])
        validation_config=_stored_config(run['descriptor'],self.config) if management else self.config
        desc=descriptor(run['descriptor'],validation_config)
        if desc.digest!=run['target_digest']:fail('RUN_TARGET')
        expected=[key for key,_ in required_jobs(desc,validation_config)]
        _integer(run['max_attempts'],1,2);_integer(run['total_budget'],1,len(expected)*run['max_attempts'])
        _integer(run['session_budget'],1,16)
        if run['state'] not in ('PENDING','RUNNING') or run['failure'] is not None:fail('RUN_STATE')
        if any(type(run[k]) not in (int,float) or not math.isfinite(run[k]) for k in ('created','deadline')) or not 0<run['deadline']-run['created']<=86400 or run['created']>state['last_clock']:fail('RUN_DEADLINE')
        if type(run['jobs']) is not list or [j.get('id') for j in run['jobs']]!=expected:fail('RUN_JOBS')
        if type(run['attempts']) is not list or len(run['attempts'])>run['total_budget']:fail('RUN_ATTEMPTS')
        counts={key:0 for key in expected};tokens=set();reserved=[]
        for attempt in run['attempts']:
            _keys(attempt,'job token owner state started expires reason')
            if attempt['job'] not in counts or attempt['state'] not in ('RESERVED','SUCCESS','FAILED','EXPIRED') or attempt['reason'] not in (None,*FAILURES):fail('RUN_ATTEMPTS')
            _token(attempt['token']);_token(attempt['owner'])
            if (attempt['state'] in ('SUCCESS','RESERVED'))!=(attempt['reason'] is None):fail('RUN_ATTEMPT_TRUTH')
            if attempt['token'] in tokens:fail('RUN_ATTEMPTS')
            tokens.add(attempt['token']);counts[attempt['job']]+=1
            if any(type(attempt[k]) not in (int,float) or not math.isfinite(attempt[k]) for k in ('started','expires')) or not run['created']<=attempt['started']<attempt['expires']<=min(attempt['started']+120,run['deadline']) or attempt['started']>state['last_clock']:fail('RUN_LEASE')
            if attempt['state']=='RESERVED':reserved.append(attempt)
        if len(reserved)>1 or any(n>run['max_attempts'] for n in counts.values()):fail('RUN_ATTEMPTS')
        size=0
        for job in run['jobs']:
            _keys(job,'id state payload digest')
            successes=[a for a in run['attempts'] if a['job']==job['id'] and a['state']=='SUCCESS']
            if job['state'] in ('SUCCESS','REUSED','SHORT'):
                if ((len(successes)>1 if job['state']=='SHORT' else len(successes)!=(1 if job['state']=='SUCCESS' else 0)) or digest(job['payload'])!=job['digest']
                    or job['state']=='REUSED' and 'bounded' not in state):fail('RUN_SAVED_RECEIPT')
                if any(a['job']==job['id'] for a in reserved):fail('RUN_SAVED_RECEIPT')
                decode_receipt(desc,validation_config,job['id'],job['payload']);size+=len(canonical(job['payload']).encode('utf8'))
                if job['state']=='SHORT' and ('bounded' not in state or not job['id'].startswith('price:')
                    or job['payload']['source_receipt']['source_data_cutoff']>=validation_config.end_date):fail('RUN_JOB_STATE')
            elif job['state']=='WAITING' or job['state'] in ('FAILED','DEFERRED') and 'bounded' in state:
                if job['payload'] is not None or job['digest'] is not None or successes:fail('RUN_SAVED_RECEIPT')
                if job['state']=='FAILED' and not any(a['job']==job['id'] and a['state'] in ('FAILED','EXPIRED') for a in run['attempts']):fail('RUN_JOB_STATE')
            else:fail('RUN_JOB_STATE')
        if size>self.config.max_generation_bytes:fail('RUN_PAYLOAD_LIMIT')
        session=run['session']
        if session is not None:
            _keys(session,'token used limit expires');_token(session['token'])
            _integer(session['limit'],1,run['session_budget']);_integer(session['used'],0,session['limit'])
            if session['used']!=sum(a['owner']==session['token'] for a in run['attempts']):fail('RUN_SESSION_BUDGET')
            if reserved and reserved[0]['owner']!=session['token']:fail('RUN_LEASE')
            if type(session['expires']) not in (int,float) or not math.isfinite(session['expires']) or not run['created']<=session['expires']<=min(state['last_clock']+120,run['deadline']):fail('RUN_LEASE')
        if reserved and session is None:fail('RUN_LEASE')
        for owner in {a['owner'] for a in run['attempts']}:
            if sum(a['owner']==owner for a in run['attempts'])>run['session_budget']:fail('RUN_SESSION_BUDGET')
        metadata={**run,'jobs':[{**j,'payload':None} for j in run['jobs']]}
        if len(canonical(metadata).encode('utf8'))>1024*1024:fail('RUN_METADATA_LIMIT')

    def _summary(self,run,state=None,failure=None):
        return dict(sequence=run['sequence'],target_digest=run['target_digest'],state=state or run['state'],
                    attempts=len(run['attempts']),successes=sum(j['state'] in ('SUCCESS','REUSED') for j in run['jobs']),jobs=len(run['jobs']),failure=failure)

    def _outcomes(self,run):
        return dict(planned=len(run['jobs']),reused=sum(j['state']=='REUSED' for j in run['jobs']),
            failed=sum(j['state']=='FAILED' for j in run['jobs']),pending=sum(j['state']=='WAITING' for j in run['jobs']),
            deferred=sum(j['state']=='DEFERRED' for j in run['jobs']),
            short=sum(j['state']=='SHORT' for j in run['jobs']),
            jobs=[dict(id=j['id'],state=j['state'],receipt_digest=j['digest'],
                actual_cutoff=j['payload']['source_receipt']['source_data_cutoff'] if j['payload'] and j['id'].startswith('price:') else None,
                failures=[a['reason'] for a in run['attempts'] if a['job']==j['id'] and a['reason']]) for j in run['jobs']])

    def _finish(self,state,status,reason=None):
        summary=self._summary(state['active'],status,reason)
        if 'bounded' in state:
            state['bounded']['settled']=state['active']
            state['bounded']['plans']=[p for p in state['bounded']['plans'] if p['sequence']!=summary['sequence']]
            state['bounded']['plans'].append(dict(sequence=summary['sequence'],descriptor=state['active']['descriptor'],outcomes=self._outcomes(state['active'])))
        state['terminal']=(state['terminal']+[summary])[-16:];state['active']=None
        return RunStatus(**summary)

    def _snapshot(self,state,now):
        pub=decode_publication(state['publication'],self.config) if state['publication'] else None
        terms=tuple(RunStatus(**r) for r in state['terminal'])
        active=state['active']
        run=RunStatus(**self._summary(active,'EXPIRED' if now>=active['deadline'] else None,'DEADLINE' if now>=active['deadline'] else None)) if active else terms[-1] if terms else None
        unhealthy=run is not None and run.state!='PUBLISHED'
        failed=unhealthy and (run.state in ('FAILED','EXPIRED','CANCELLED','PARTIAL') or active is not None and any(a['state'] in ('FAILED','EXPIRED') for a in active['attempts']))
        return ReadSnapshot(pub,run,state['health_revision'],state['high_water'],bool(pub and unhealthy),bool(pub and failed),terms)

    @read_scope
    def read(self):
        self._guard()
        if not self.path.exists():return None
        with self._connection(False,publication_read=True) as (state,now,pub):
            return state.snapshot(pub,now)

    def status(self,sequence):
        with self._connection(False,management=True) as (state,now):
            if state['active'] and state['active']['sequence']==sequence:
                run=state['active'];expired=now>=run['deadline']
                return RunStatus(**self._summary(run,'EXPIRED' if expired else None,'DEADLINE' if expired else None))
            for summary in state['terminal']:
                if summary['sequence']==sequence:return RunStatus(**summary)
            fail('RUN_SEQUENCE_UNKNOWN')

    def management_summary(self,sequence=None):
        """Bounded metadata only; usable after scope removal, never page data."""
        require_writer(self.config)
        self._guard()
        if sequence is not None:_integer(sequence,1)
        if not self.path.exists():return None
        with self._connection(False,management=True) as (state,now):
            active=state['active'];selected=None
            wanted=state['high_water'] if sequence is None else sequence
            if active and active['sequence']==wanted:
                expired=now>=active['deadline']
                selected=self._summary(active,'EXPIRED' if expired else None,'DEADLINE' if expired else None)
            else:selected=next((dict(s) for s in state['terminal'] if s['sequence']==wanted),None)
            if sequence is not None and selected is None:fail('RUN_SEQUENCE_UNKNOWN')
            pub=state['publication']
            result=dict(state=selected['state'] if selected else 'PUBLISHED' if pub else 'EMPTY',
                run=selected,high_water=state['high_water'],health_revision=state['health_revision'],
                publication_revision=pub['revision'] if pub else None,
                generation_id=pub['generation']['generation_id'] if pub else None,
                target_digest=digest(pub['descriptor']) if pub else None)
            if 'bounded' in state:
                plan=next((p for p in state['bounded']['plans'] if p['sequence']==wanted),None)
                result['outcomes']=self._outcomes(active) if active and active['sequence']==wanted else plan['outcomes'] if plan else None
            return result

    def begin_new(self,sequence,target_digest,*,deadline_seconds=86400):
        with self._connection(True) as (state,now):
            target=describe(self.config)
            if target.digest!=target_digest:fail('RUN_TARGET')
            _integer(sequence,1)
            if sequence<=state['high_water']:
                prior=state['active'] if state['active'] and state['active']['sequence']==sequence else next((s for s in state['terminal'] if s['sequence']==sequence),None)
                if prior is None or prior['target_digest']!=target_digest:fail('RUN_SEQUENCE_UNKNOWN')
                return RunStatus(**self._summary(prior)) if 'descriptor' in prior else RunStatus(**prior)
            if sequence!=state['high_water']+1 or state['active'] is not None:fail('RUN_SEQUENCE_OR_ACTIVE')
            if state['publication'] is not None and digest(state['publication']['descriptor'])==target_digest:
                fail('TARGET_ALREADY_PUBLISHED')
            _integer(deadline_seconds,1,86400)
            publication=state['publication'];jobs=required_jobs(target,self.config)
            if self.config.budget is not None:
                if 'bounded' not in state:state['bounded']=dict(binding=self.config.budget,settled=None,plans=[])
                if len(state['bounded']['plans'])>=3:fail('BUDGET_EVENTS_EXHAUSTED')
                if publication:
                    # This bounded path is expansion at the identical capture
                    # window/basis, not an implicit forward-history splice.
                    if any(publication['descriptor'][k]!=target.to_dict()[k] for k in ('start_date','end_date','adjustment','adjustment_vintage')):
                        fail('BOUNDED_WINDOW_CHANGED')
            run=dict(sequence=sequence,descriptor=target.to_dict(),target_digest=target.digest,
                base_revision=publication['revision'] if publication else 0,base_digest=publication['digest'] if publication else None,
                created=now,deadline=now+deadline_seconds,max_attempts=self.config.max_attempts,
                total_budget=len(jobs)*self.config.max_attempts,session_budget=self.config.max_sessions,state='PENDING',
                jobs=[dict(id=key,state='WAITING',payload=None,digest=None) for key,_ in jobs],attempts=[],session=None,failure=None)
            if self.config.budget is not None and publication:
                previous=decode_publication(publication,_stored_config(publication['descriptor'],self.config)).generation
                if any(e.points[-1].date!=self.config.end_date for e in previous.entities):fail('BOUNDED_PREVIOUS_CUTOFF')
                receipts={**{'price:'+e.symbol:e.segments[0] for e in previous.entities if len(e.segments)==1},
                          **{'reference:'+r.source_id:r for r in previous.references}}
                settled=state['bounded']['settled']
                if settled:
                    for saved in settled['jobs']:
                        if saved['payload'] is not None and saved['id'] not in receipts:
                            try:receipts[saved['id']]=decode_receipt(target,self.config,saved['id'],saved['payload'])
                            except ByodError:pass
                for job in run['jobs']:
                    if job['id'] not in receipts:continue
                    try:payload=receipt_payload(target,self.config,job['id'],receipts[job['id']])
                    except ByodError:continue
                    short=job['id'].startswith('price:') and payload['source_receipt']['source_data_cutoff']<self.config.end_date
                    job.update(state='SHORT' if short else 'REUSED',payload=payload,digest=digest(payload))
                state['bounded']['settled']=None
            state['active']=run;state['high_water']=sequence
            return RunStatus(**self._summary(run))

    def _active(self,state,sequence,*,require_target=True):
        run=state['active']
        if run is None or run['sequence']!=sequence:fail('RUN_NOT_ACTIVE')
        if require_target and run['target_digest']!=describe(self.config).digest:fail('RUN_TARGET_CHANGED')
        return run

    def _recover(self,state,now):
        run=state['active']
        if now>=run['deadline']:return self._finish(state,'EXPIRED','DEADLINE')
        for a in run['attempts']:
            if a['state']=='RESERVED' and now>=a['expires']:
                a['state']='EXPIRED';a['reason']='WORKER_TIMEOUT'
                if sum(x['job']==a['job'] for x in run['attempts'])>=min(run['max_attempts'],self.config.max_attempts):
                    if 'bounded' not in state:return self._finish(state,'FAILED','ATTEMPT_BUDGET')
                    next(j for j in run['jobs'] if j['id']==a['job'])['state']='FAILED'
        if run['session'] and now>=run['session']['expires']:run['session']=None
        return None

    def recover(self,sequence):
        with self._connection(True) as (state,now):
            self._active(state,sequence,require_target=False);result=self._recover(state,now)
            return result or RunStatus(**self._summary(state['active']))

    def open_session(self,sequence):
        with self._connection(True) as (state,now):
            run=self._active(state,sequence)
            result=self._recover(state,now)
            if result:return None
            session=run['session']
            if session is not None and session['used']<session['limit']:fail('RUN_SESSION_OWNED')
            if any(a['state']=='RESERVED' for a in run['attempts']):fail('RUN_RESERVATION_OWNED')
            token=secrets.token_hex(32)
            run['session']=dict(token=token,used=0,limit=min(run['session_budget'],self.config.max_sessions),expires=min(now+120,run['deadline']))
            return token

    def reserve(self,sequence,session_token):
        with self._connection(True) as (state,now):
            run=self._active(state,sequence)
            if self._recover(state,now):return None
            session=run['session']
            if session is None or session['token']!=session_token or session['used']>=min(session['limit'],self.config.max_sessions):fail('RUN_SESSION')
            if any(a['state']=='RESERVED' for a in run['attempts']):fail('RUN_RESERVATION_OWNED')
            job=next((j for j in run['jobs'] if j['state']=='WAITING'),None)
            if job is None:return None
            if len(run['attempts'])>=min(run['total_budget'],len(run['jobs'])*self.config.max_attempts) or sum(a['job']==job['id'] for a in run['attempts'])>=min(run['max_attempts'],self.config.max_attempts):
                self._finish(state,'FAILED','ATTEMPT_BUDGET');return None
            token=secrets.token_hex(32);expires=min(now+120,run['deadline']);session['expires']=expires;session['used']+=1
            run['state']='RUNNING';run['attempts'].append(dict(job=job['id'],token=token,owner=session_token,state='RESERVED',started=now,expires=expires,reason=None))
            request=dict(required_jobs(descriptor(run['descriptor'],self.config),self.config))[job['id']]
            return Reservation(job['id'],token,canonical(request),expires)

    def _reservation(self,run,token,now):
        _token(token)
        item=next((a for a in run['attempts'] if a['token']==token),None)
        if item is None or item['state']!='RESERVED' or now>=min(item['expires'],run['deadline']):fail('RUN_LATE_RESULT')
        return item

    def complete(self,sequence,token,receipt):
        with self._connection(True) as (state,now):
            run=self._active(state,sequence);attempt=self._reservation(run,token,now)
            try:payload=receipt_payload(descriptor(run['descriptor'],self.config),self.config,attempt['job'],receipt)
            except (ByodError,ValueError,TypeError,AttributeError) as exc:
                reason='PAYLOAD_LIMIT' if getattr(exc,'reason',None)=='RUN_RECEIPT_LIMIT' else 'VALIDATION'
                attempt['state']='FAILED';attempt['reason']=reason
                if 'bounded' not in state:return self._finish(state,'FAILED',reason)
                next(j for j in run['jobs'] if j['id']==attempt['job'])['state']='FAILED'
                return RunStatus(**self._summary(run))
            total=sum(len(canonical(j['payload']).encode('utf8')) for j in run['jobs'] if j['payload'] is not None)+len(canonical(payload).encode('utf8'))
            if total>self.config.max_generation_bytes:
                attempt['state']='FAILED';attempt['reason']='PAYLOAD_LIMIT'
                if 'bounded' not in state:return self._finish(state,'FAILED','PAYLOAD_LIMIT')
                next(j for j in run['jobs'] if j['id']==attempt['job'])['state']='FAILED'
                return RunStatus(**self._summary(run))
            job=next(j for j in run['jobs'] if j['id']==attempt['job'])
            short='bounded' in state and job['id'].startswith('price:') and receipt.source_receipt.source_data_cutoff<self.config.end_date
            job.update(state='SHORT' if short else 'SUCCESS',payload=payload,digest=digest(payload));attempt['state']='SUCCESS'
            return RunStatus(**self._summary(run))

    def fail(self,sequence,token,reason,*,retryable=False):
        if reason not in FAILURES or type(retryable) is not bool:fail('RUN_FAILURE_CODE')
        with self._connection(True) as (state,now):
            run=self._active(state,sequence);attempt=self._reservation(run,token,now)
            attempt['state']='FAILED';attempt['reason']=reason
            if not retryable or reason not in TRANSIENT or sum(a['job']==attempt['job'] for a in run['attempts'])>=min(run['max_attempts'],self.config.max_attempts):
                if 'bounded' not in state:return self._finish(state,'FAILED',reason)
                next(j for j in run['jobs'] if j['id']==attempt['job'])['state']='FAILED'
            return RunStatus(**self._summary(run))

    def cancel(self,sequence):
        with self._connection(True) as (state,now):
            self._active(state,sequence,require_target=False);return self._finish(state,'CANCELLED','CANCELLED')

    def defer_remaining(self,sequence):
        with self._connection(True) as (state,now):
            run=self._active(state,sequence)
            if 'bounded' not in state or any(a['state']=='RESERVED' for a in run['attempts']):fail('RUN_RESERVATION_OWNED')
            for job in run['jobs']:
                if job['state']=='WAITING':job['state']='DEFERRED'
            run['session']=None

    def reopen_partial(self,sequence):
        """Explicit same-sequence recovery; only never-dispatched deferred jobs."""
        with self._connection(True) as (state,now):
            bounded=state.get('bounded');run=bounded['settled'] if bounded else None
            prior=next((r for r in state['terminal'] if r['sequence']==sequence),None)
            if (state['active'] is not None or not run or run['sequence']!=sequence or not prior
                    or prior['state']!='PARTIAL' or run['target_digest']!=describe(self.config).digest
                    or now>=run['deadline']):fail('RUN_NOT_RECOVERABLE')
            if not any(j['state']=='DEFERRED' for j in run['jobs']):return False
            for job in run['jobs']:
                if job['state']=='DEFERRED':job['state']='WAITING'
            publication=state['publication']
            run.update(state='PENDING',session=None,base_revision=publication['revision'],base_digest=publication['digest'])
            state['active']=run;bounded['settled']=None
            state['terminal']=[r for r in state['terminal'] if r['sequence']!=sequence]
            return True

    def publish(self,sequence):
        with self._connection(True) as (state,now):
            if state['active'] is None:
                if any(r['sequence']==sequence and r['state']=='PUBLISHED' for r in state['terminal']):return self._snapshot(state,now)
                fail('RUN_NOT_ACTIVE')
            run=self._active(state,sequence)
            recovered=self._recover(state,now)
            if recovered:return recovered
            partial='bounded' in state and any(j['state'] in ('FAILED','DEFERRED','SHORT') for j in run['jobs'])
            if any(j['state'] not in ('SUCCESS','REUSED','FAILED','DEFERRED','SHORT') for j in run['jobs']):fail('RUN_INCOMPLETE')
            if not partial and any(j['state'] not in ('SUCCESS','REUSED') for j in run['jobs']):fail('RUN_INCOMPLETE')
            old=state['publication']
            if (old['revision'] if old else 0,old['digest'] if old else None)!=(run['base_revision'],run['base_digest']):
                return self._finish(state,'FAILED','BASE_CONFLICT')
            desc=descriptor(run['descriptor'],self.config);config=config_for(desc,self.config)
            usable=[j for j in run['jobs'] if j['state'] in ('SUCCESS','REUSED')]
            if partial:
                symbols={j['id'][6:] for j in usable if j['id'].startswith('price:')}
                if not symbols:return self._finish(state,'FAILED','VALIDATION')
                raw=desc.to_dict();raw['symbols']=[s for s in raw['symbols'] if s['symbol'] in symbols]
                ref_ids={j['id'][10:] for j in usable if j['id'].startswith('reference:')}
                raw['references']=[r for r in raw['references'] if r['reference_id'] in ref_ids and (r['kind']=='CALENDAR' or r['symbol'] in symbols)]
                desc=descriptor(raw,self.config);config=config_for(desc,self.config)
                keep={key for key,_ in required_jobs(desc,self.config)}
                usable=[j for j in usable if j['id'] in keep]
            previous=decode_publication(old,_stored_config(old['descriptor'],self.config)).generation if old else None
            old_entities={e.symbol:e for e in previous.entities} if previous else {}
            entries=[];health=[];refs=[];rh=[]
            for job in usable:
                receipt=decode_receipt(desc,self.config,job['id'],job['payload'])
                response=receipt.source_receipt.response if job['id'].startswith('price:') else receipt.response
                stamp=response.fetched_at
                if job['id'].startswith('price:'):
                    symbol=job['id'][6:];entry=EntitySnapshot(symbol,1,'',(receipt,));entry_digest=price_digest(entry,config)
                    prior=old_entities.get(symbol)
                    entries.append(replace(entry,price_digest=entry_digest,version=prior.version+(entry_digest!=prior.price_digest) if prior else 1))
                    health.append(EntityHealth(symbol,stamp,stamp,receipt.source_receipt.source_data_cutoff,stamp,None,False))
                else:
                    refs.append(receipt);rh.append(EntityHealth(receipt.source_id,stamp,stamp,config.end_date,stamp,None,False))
            revision=run['base_revision']+1
            changed=tuple((e.symbol,e.price_digest) for e in entries)!=tuple((e.symbol,e.price_digest) for e in previous.entities) if previous else True
            generation=make_generation(previous.generation_id+1 if previous else 1,
                previous.price_version+changed if previous else 1,entries,health,config,refs,rh)
            try:publication=make_publication(desc,generation,revision,self.config)
            except ByodError as exc:
                return self._finish(state,'FAILED','PAYLOAD_LIMIT' if exc.reason in ('GENERATION_SIZE_LIMIT','PUBLICATION_LIMIT') else 'VALIDATION')
            state['publication']=publication.to_dict();self._finish(state,'PARTIAL' if partial else 'PUBLISHED','VALIDATION' if partial else None)
        return self.read()

    def migrate(self,old_config):
        require_writer(self.config);require_writer(old_config)
        policy_value(old_config.policy)
        old=ProviderGenerationStore(old_config).read()
        if old is None or not old.complete:fail('MIGRATION_INCOMPLETE')
        publication=make_publication(describe(old_config),old,1,self.config,migration=True)
        with self._connection(True) as (state,now):
            if state['publication'] is not None or state['high_water']!=0:fail('MIGRATION_NOT_EMPTY')
            state['publication']=publication.to_dict()
        return self.read()
