"""Versioned immutable publication identity; no I/O, transport or implicit migration."""
from dataclasses import asdict, dataclass
from datetime import date, timedelta
import hashlib
import json

from .baostock_adapter import canonical, policy_value
from .provider_config import parse_config
from .provider_store import decode_generation, encode_generation
from .validation import ByodError, fail, timestamp
from ._read_validation import reuse, content_key, config_key

DATA_FIELDS=('symbols','adjustment','adjustment_vintage','references','start_date','end_date')


def strict_json(text):
    def unique(pairs):
        value={}
        for key,item in pairs:
            if key in value:fail('PUBLICATION_JSON')
            value[key]=item
        return value
    try:
        return json.loads(text,object_pairs_hook=unique,parse_constant=lambda _:fail('PUBLICATION_JSON'))
    except (ValueError,TypeError,RecursionError):fail('PUBLICATION_JSON')


def digest(value):
    return hashlib.sha256(canonical(value).encode('utf8')).hexdigest()


def config_value(config):
    raw=asdict(config);raw['data_root']=str(config.data_root)
    # Preserve historical task/config digests when no bounded enrollment exists.
    if raw.get('budget') is None:raw.pop('budget',None)
    if not raw.get('serving_only',False):raw.pop('serving_only',None)
    raw['protected_paths']=[str(p) for p in config.protected_paths]
    raw['symbols']=list(raw['symbols']);raw['references']=list(raw['references'])
    return raw


@dataclass(frozen=True)
class PublicationDescriptor:
    encoded: str

    @property
    def digest(self):return hashlib.sha256(self.encoded.encode('utf8')).hexdigest()

    def to_dict(self):return strict_json(self.encoded)


def descriptor(raw,current):
    policy_value(current.policy)
    if type(raw) is not dict or set(raw)!={'schema_version',*DATA_FIELDS} or raw['schema_version']!='provider-publication-descriptor.v1':
        fail('PUBLICATION_DESCRIPTOR')
    try:
        encoded=canonical(raw)
        if len(encoded.encode('utf8'))>131072:fail('PUBLICATION_DESCRIPTOR_LIMIT')
        derived=config_value(current);derived.update({k:raw[k] for k in DATA_FIELDS})
        parsed=parse_config(derived)
        allowed={(s.symbol,s.name,s.kind) for s in current.symbols}
        if any((s.symbol,s.name,s.kind) not in allowed for s in parsed.symbols):fail('PUBLICATION_SCOPE_REMOVED')
        return PublicationDescriptor(encoded)
    except ByodError:raise
    except (ValueError,TypeError,AttributeError):fail('PUBLICATION_DESCRIPTOR')


def describe(config):
    raw=config_value(config)
    return descriptor(dict(schema_version='provider-publication-descriptor.v1',**{k:raw[k] for k in DATA_FIELDS}),config)


def config_for(value,current):
    if type(value) is not PublicationDescriptor:fail('PUBLICATION_DESCRIPTOR')
    checked=descriptor(value.to_dict(),current)
    raw=config_value(current);raw.update({k:checked.to_dict()[k] for k in DATA_FIELDS})
    return parse_config(raw)


def _stored_config(raw,current):
    """Integrity-only historical identity, never a public allowed-scope decision.

    Used solely inside the owned management transaction so removed symbols can
    be replaced/cancelled. Current policy/root/limits always remain authoritative.
    """
    policy_value(current.policy)
    if type(raw) is not dict or set(raw)!={'schema_version',*DATA_FIELDS} or raw['schema_version']!='provider-publication-descriptor.v1':fail('PUBLICATION_DESCRIPTOR')
    value=config_value(current);value.update({key:raw[key] for key in DATA_FIELDS})
    return parse_config(value)


@reuse(lambda value,current:(value.encoded,config_key(current)),
       copy_result=lambda jobs:tuple((key,dict(job)) for key,job in jobs))
def required_jobs(value,current):
    config=config_for(value,current)
    jobs=[]
    for s in config.symbols:
        jobs.append(('price:'+s.symbol,dict(symbol=s.symbol,name=s.name,kind=s.kind,start=config.start_date,end=config.end_date,
            adjustment='RAW' if s.kind=='MARKET_BENCHMARK' else config.adjustment,adjustment_vintage=config.adjustment_vintage,
            socket_timeout_seconds=config.socket_timeout_seconds,worker_timeout_seconds=config.worker_timeout_seconds,
            max_rows=config.max_rows,max_bytes=config.max_bytes)))
    for r in config.references:
        jobs.append(('reference:'+r.reference_id,dict(reference_kind=r.kind,symbol=r.symbol,name=r.name,date=r.date,
            start=config.start_date,end=config.end_date,socket_timeout_seconds=config.socket_timeout_seconds,
            worker_timeout_seconds=config.worker_timeout_seconds,max_rows=min(config.max_rows,1000),max_bytes=config.max_bytes)))
    if config.serving_only:
        for _,job in jobs:job['serving_only']=True
    return tuple(jobs)


def receipt_payload(value,current,job_id,receipt):
    """Strict normalized owner replay plus exact full request correspondence."""
    from .store import encode_dataset, decode_dataset
    from .provider_references import decode_reference
    jobs=dict(required_jobs(value,current));job=jobs.get(job_id)
    if job is None:fail('RUN_JOB')
    if job_id.startswith('price:'):
        payload=strict_json(encode_dataset(receipt));checked=decode_dataset(canonical(payload))
        response=checked.source_receipt.response
        actual=(response.requested_symbol,response.entity.name,response.entity.kind,response.requested_start,response.requested_end,
                response.adjustment,response.adjustment_vintage)
        expected=tuple(job[k] for k in ('symbol','name','kind','start','end','adjustment','adjustment_vintage'))
        if actual!=expected or not checked.points:fail('RUN_RECEIPT_MISMATCH')
    else:
        payload=asdict(receipt);checked=decode_reference(payload);response=checked.response
        if checked.source_id!=job_id[len('reference:'):]:fail('RUN_RECEIPT_MISMATCH')
        actual=(response.kind,response.requested_symbol,response.received_name,response.requested_start,response.requested_end,response.requested_date)
        expected=tuple(job[k] for k in ('reference_kind','symbol','name','start','end','date'))
        if actual!=expected:fail('RUN_RECEIPT_MISMATCH')
    receipt_limits(response,payload,current,reference=job_id.startswith('reference:'))
    return strict_json(canonical(payload))


def receipt_limits(response,payload,current,*,reference=False):
    if len(response.rows)>min(current.max_rows,1000 if reference else 1999):fail('RUN_RECEIPT_ROWS')
    if len(canonical(payload).encode('utf8'))>min(current.max_bytes,current.max_generation_bytes):fail('RUN_RECEIPT_LIMIT')


def decode_receipt(value,current,job_id,payload):
    from .store import decode_dataset
    from .provider_references import decode_reference
    receipt=decode_dataset(canonical(payload)) if job_id.startswith('price:') else decode_reference(payload)
    receipt_payload(value,current,job_id,receipt)
    return receipt


@dataclass(frozen=True)
class Publication:
    descriptor: PublicationDescriptor
    generation: object
    revision: int
    digest: str
    encoded: str

    def to_dict(self):return strict_json(self.encoded)


def make_publication(value,generation,revision,current,*,migration=False):
    config=config_for(value,current)
    if type(revision) is not int or not 1<=revision<2**63 or type(migration) is not bool or not generation.complete:
        fail('PUBLICATION_INCOMPLETE')
    payload=encode_generation(generation,config);checked=decode_generation(payload,config)
    if not checked.complete:fail('PUBLICATION_INCOMPLETE')
    health={h.symbol:h for h in checked.health}
    for entity in checked.entities:
        h=health[entity.symbol]
        if h.cutoff!=entity.points[-1].date or h.fetched_at!=entity.segments[-1].source_receipt.response.fetched_at:fail('PUBLICATION_HEALTH')
        timestamp(h.last_attempt);timestamp(h.last_success)
        if not migration:
            if len(entity.segments)!=1:fail('PUBLICATION_WINDOW')
            receipt_payload(value,current,'price:'+entity.symbol,entity.segments[0])
        else:
            from .store import encode_dataset
            for segment in entity.segments:
                receipt_limits(segment.source_receipt.response,strict_json(encode_dataset(segment)),current)
            intervals=sorted((s.source_receipt.response.requested_start,s.source_receipt.response.requested_end) for s in entity.segments)
            end=None
            for start,stop in intervals:
                if start<config.start_date or stop>config.end_date or start>stop:fail('PUBLICATION_WINDOW')
                if end is None:
                    if start!=config.start_date:fail('PUBLICATION_WINDOW')
                elif date.fromisoformat(start)>date.fromisoformat(end)+timedelta(days=1):fail('PUBLICATION_WINDOW')
                end=max(end or stop,stop)
            if end!=config.end_date:fail('PUBLICATION_WINDOW')
    reference_health={h.symbol:h for h in checked.reference_health}
    for ref in checked.references:
        receipt_payload(value,current,'reference:'+ref.source_id,ref)
        h=reference_health[ref.source_id]
        if h.cutoff!=config.end_date or h.fetched_at!=ref.response.fetched_at:fail('PUBLICATION_HEALTH')
        timestamp(h.last_attempt);timestamp(h.last_success)
    raw=dict(schema_version='provider-publication.v1',descriptor=value.to_dict(),generation=strict_json(payload),
             revision=revision,mode='MIGRATED' if migration else 'FULL')
    raw['digest']=digest(raw)
    encoded=canonical(raw)
    if len(encoded.encode('utf8'))>current.max_generation_bytes+131072:fail('PUBLICATION_LIMIT')
    return Publication(value,checked,revision,raw['digest'],encoded)


@reuse(lambda raw,current:(content_key(raw),config_key(current)))
def decode_publication(raw,current):
    if type(raw) is not dict or set(raw)!={'schema_version','descriptor','generation','revision','mode','digest'} or raw['schema_version']!='provider-publication.v1' or raw['mode'] not in ('FULL','MIGRATED'):
        fail('PUBLICATION_SCHEMA')
    desc=descriptor(raw['descriptor'],current);config=config_for(desc,current)
    generation=decode_generation(canonical(raw['generation']),config)
    result=make_publication(desc,generation,raw['revision'],current,migration=raw['mode']=='MIGRATED')
    if result.to_dict()!=raw:fail('PUBLICATION_DIGEST')
    return result
