"""One owned transactional generation. Readers never use immutable=1 on this DB."""
from contextlib import closing, contextmanager
from dataclasses import asdict, dataclass, replace
import hashlib
import json
import os
import sqlite3

from .baostock_adapter import canonical, policy_value
from .provider_config import unaliased, require_writer
from .provider_references import decode_reference
from .store import decode_dataset, encode_dataset
from .validation import ByodError, fail, guard_path, timestamp
from ._read_validation import reuse, config_key

APP_ID=0x42504733
SCHEMA='CREATE TABLE provider_generation (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)'


@dataclass(frozen=True)
class EntityHealth:
    symbol: str
    last_attempt: str | None
    last_success: str | None
    cutoff: str | None
    fetched_at: str | None
    failure: str | None
    stale: bool


@dataclass(frozen=True)
class EntitySnapshot:
    symbol: str
    version: int
    price_digest: str
    segments: tuple

    @property
    def points(self):
        rows={}
        for dataset in self.segments:
            response=dataset.source_receipt.response
            rows={d:p for d,p in rows.items() if not response.requested_start <= d <= response.requested_end}
            rows.update({p.date:p for p in dataset.points})
        return tuple(rows[day] for day in sorted(rows))


@dataclass(frozen=True)
class Generation:
    generation_id: int
    price_version: int
    entities: tuple[EntitySnapshot,...]
    health: tuple[EntityHealth,...]
    state: str
    complete: bool
    references: tuple = ()
    reference_health: tuple[EntityHealth,...] = ()


def identity(config):
    result={'symbols':[asdict(s) for s in config.symbols], 'adjustment':config.adjustment,
            'adjustment_vintage':config.adjustment_vintage}
    if config.references: result['references']=[asdict(r) for r in config.references]
    return result


def price_digest(entry, config):
    records=[]
    for p in entry.points:
        value=asdict(p); value.pop('row_locator'); records.append(value)
    payload={'symbol':entry.symbol,'points':records,'adjustment':config.adjustment,
             'adjustment_vintage':config.adjustment_vintage}
    if entry.segments[-1].manifest.adjustment=='FORWARD':
        payload['captured_vintage']=entry.segments[-1].manifest.adjustment_vintage
    return hashlib.sha256(canonical(payload).encode('utf8')).hexdigest()


def make_generation(revision,price_version,entities,health,config,references=(),reference_health=()):
    health_by={h.symbol:h for h in health}
    complete=(len(entities)==len(config.symbols) and len(health)==len(config.symbols)
              and all(e.points and not health_by[e.symbol].stale and not health_by[e.symbol].failure for e in entities)
              and len({h.cutoff for h in health})==1)
    complete=complete and len(references)==len(config.references) and len(reference_health)==len(config.references) and all(not h.failure and not h.stale for h in reference_health)
    if not entities: state='NOT_CONNECTED'
    elif not complete: state='PARTIAL'
    elif any(s.capability.state=='PROTOTYPE' for e in entities for s in e.segments): state='PROTOTYPE'
    elif any(s.capability.state=='PARTIAL' for e in entities for s in e.segments): state='PARTIAL'
    else: state='REAL'
    return Generation(revision,price_version,tuple(entities),tuple(health),state,complete,tuple(references),tuple(reference_health))


def encode_generation(generation,config):
    raw={'schema':'provider-generation.v1','identity':identity(config),
         'generation_id':generation.generation_id,'price_version':generation.price_version,
         'entities':[{'symbol':e.symbol,'version':e.version,'price_digest':e.price_digest,
                      'segments':[json.loads(encode_dataset(s)) for s in e.segments]} for e in generation.entities],
         'health':[asdict(h) for h in generation.health]}
    if config.references:
        raw['references']=[asdict(r) for r in generation.references]
        raw['reference_health']=[asdict(h) for h in generation.reference_health]
    payload=canonical(raw)
    if len(payload.encode('utf8'))>config.max_generation_bytes: fail('GENERATION_SIZE_LIMIT')
    decode_generation(payload,config)
    return payload


@reuse(lambda payload,config:(payload,config_key(config)))
def decode_generation(payload,config):
    if not isinstance(payload,str) or len(payload.encode('utf8'))>config.max_generation_bytes:
        fail('GENERATION_SIZE_LIMIT')
    try:
        raw=json.loads(payload)
        keys={'schema','identity','generation_id','price_version','entities','health'}
        if config.references: keys|={'references','reference_health'}
        if set(raw)!=keys or raw['schema']!='provider-generation.v1':
            fail('GENERATION_SCHEMA')
        if raw['identity']!=identity(config): fail('GENERATION_CONFIG_MISMATCH')
        if any(type(raw[k]) is not int or raw[k]<0 for k in ('generation_id','price_version')): fail('GENERATION_SCHEMA')
        entities=[]; seen=set(); configured={s.symbol:s for s in config.symbols}
        for item in raw['entities']:
            if set(item)!= {'symbol','version','price_digest','segments'} or item['symbol'] not in configured or item['symbol'] in seen:
                fail('GENERATION_SCHEMA')
            if type(item['version']) is not int or item['version']<1 or not 1<=len(item['segments'])<=64: fail('GENERATION_SCHEMA')
            seen.add(item['symbol']); segments=tuple(decode_dataset(canonical(s)) for s in item['segments'])
            for ds in segments:
                r=ds.source_receipt.response; expected=configured[item['symbol']]
                if (r.requested_symbol!=expected.symbol or r.entity.name!=expected.name or r.entity.kind!=expected.kind
                        or r.adjustment!=('RAW' if expected.kind=='MARKET_BENCHMARK' else config.adjustment)
                        or r.adjustment_vintage!=config.adjustment_vintage): fail('GENERATION_BASIS')
                if r.adjustment=='FORWARD' and len(segments)!=1: fail('GENERATION_BASIS')
            e=EntitySnapshot(item['symbol'],item['version'],item['price_digest'],segments)
            if price_digest(e,config)!=e.price_digest: fail('GENERATION_PRICE_DIGEST')
            entities.append(e)
        health=tuple(EntityHealth(**h) for h in raw['health'])
        if len({h.symbol for h in health})!=len(health) or any(h.symbol not in configured or type(h.stale) is not bool for h in health):
            fail('GENERATION_HEALTH')
        refs=tuple(decode_reference(r) for r in raw.get('references',[]))
        ref_health=tuple(EntityHealth(**h) for h in raw.get('reference_health',[]))
        configured_refs={r.reference_id:r for r in config.references}
        if len({r.source_id for r in refs})!=len(refs): fail('GENERATION_REFERENCE')
        for ref in refs:
            expected=configured_refs.get(ref.source_id); r=ref.response
            if expected is None or (r.kind,r.requested_symbol,r.received_name,r.requested_date)!=(expected.kind,expected.symbol,expected.name,expected.date): fail('GENERATION_REFERENCE')
        if len({h.symbol for h in ref_health})!=len(ref_health) or any(h.symbol not in configured_refs or type(h.stale) is not bool for h in ref_health): fail('GENERATION_REFERENCE')
        return make_generation(raw['generation_id'],raw['price_version'],entities,health,config,refs,ref_health)
    except ByodError: raise
    except (TypeError,ValueError,KeyError,AttributeError): fail('GENERATION_CORRUPT')


class ProviderGenerationStore:
    def __init__(self,config):
        self.config=config; self.path=config.data_root/'generation.db'

    def guard(self):
        root=unaliased(self.config.data_root); guard_path(root,self.config.protected_paths)
        if root!=self.config.data_root or not root.is_dir(): fail('UNSAFE_COLLECTION_ROOT')
        path=unaliased(self.path); guard_path(path,self.config.protected_paths)
        if path!=self.path or path.parent!=root: fail('UNSAFE_COLLECTION_PATH')
        if path.exists() and (not path.is_file() or path.stat().st_nlink!=1): fail('COLLECTION_STORE_ALIAS')
        # SQLite may open/recover these before executing any SQL. Permit ordinary
        # owned journals, but reject aliases before even opening the database.
        for suffix in ('-journal','-wal','-shm'):
            sidecar=self.path.with_name(self.path.name+suffix)
            checked=unaliased(sidecar); guard_path(checked,self.config.protected_paths)
            if checked!=sidecar or checked.parent!=root: fail('COLLECTION_STORE_ALIAS')
            if checked.exists() and (not checked.is_file() or checked.stat().st_nlink!=1):
                fail('COLLECTION_STORE_ALIAS')

    def owned(self,con):
        with closing(con.execute('SELECT name,type,sql FROM sqlite_schema ORDER BY name')) as cur: schema=cur.fetchall()
        with closing(con.execute('PRAGMA application_id')) as cur: owner=cur.fetchone()[0]
        with closing(con.execute('PRAGMA user_version')) as cur: version=cur.fetchone()[0]
        if schema!=[('provider_generation','table',SCHEMA)] or owner!=APP_ID or version!=1: fail('UNRELATED_GENERATION_STORE')

    def from_connection(self,con,*,rebuild=False):
        require_writer(self.config)
        self.owned(con)
        with closing(con.execute('SELECT payload FROM provider_generation WHERE id=1')) as cur: row=cur.fetchone()
        if row is None: fail('GENERATION_CORRUPT')
        config=self.config
        if rebuild:
            # Only explicit full rebuild may read a prior validated RAW vintage.
            # No relaxed decoder and no symbol/basis inference for normal reads.
            try:
                stored=json.loads(row[0])['identity']
                vintage=timestamp(stored['adjustment_vintage'])
                config=replace(config,adjustment_vintage=vintage)
            except (ValueError,KeyError,TypeError): fail('GENERATION_CORRUPT')
        return decode_generation(row[0],config)

    def read(self):
        require_writer(self.config)  # Serving copies support only the publication format.
        policy_value(self.config.policy); self.guard()
        if not self.path.exists(): return None
        try:
            with closing(sqlite3.connect(self.path.as_uri()+'?mode=ro',uri=True,timeout=self.config.lock_timeout_seconds)) as con:
                con.execute('PRAGMA query_only=ON').close(); con.execute('BEGIN').close()
                return self.from_connection(con)
        except ByodError: raise
        except (sqlite3.Error,OSError): fail('GENERATION_READ')

    def ensure_owned(self):
        require_writer(self.config)
        self.guard()
        if self.path.exists(): return
        created=False
        try:
            fd=os.open(self.path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600); stat=os.fstat(fd); os.close(fd); created=True
            with closing(sqlite3.connect(self.path.as_uri()+'?mode=rw',uri=True,timeout=self.config.lock_timeout_seconds)) as con:
                con.execute('BEGIN IMMEDIATE').close(); con.execute(SCHEMA).close()
                con.execute(f'PRAGMA application_id={APP_ID}').close(); con.execute('PRAGMA user_version=1').close()
                empty=make_generation(0,0,(),(),self.config)
                con.execute('INSERT INTO provider_generation VALUES (1,?)',(encode_generation(empty,self.config),)).close(); con.commit()
        except FileExistsError: return
        except BaseException:
            if created and self.path.exists():
                current=self.path.stat()
                if current.st_size==0 and (current.st_dev,current.st_ino)==(stat.st_dev,stat.st_ino): self.path.unlink()
            raise

    @contextmanager
    def writer(self):
        policy_value(self.config.policy); self.ensure_owned(); self.guard()
        try:
            with closing(sqlite3.connect(self.path.as_uri()+'?mode=rw',uri=True,timeout=self.config.lock_timeout_seconds)) as con:
                self.owned(con); con.execute('BEGIN IMMEDIATE').close()
                try:
                    yield con
                    self.guard(); con.commit()
                except BaseException:
                    con.rollback(); raise
        except ByodError: raise
        except sqlite3.OperationalError: fail('GENERATION_BUSY_OR_IO')
        except (sqlite3.Error,OSError): fail('GENERATION_WRITE')

    def publish(self,con,generation):
        require_writer(self.config)
        payload=encode_generation(generation,self.config)
        con.execute('UPDATE provider_generation SET payload=? WHERE id=1',(payload,)).close()
