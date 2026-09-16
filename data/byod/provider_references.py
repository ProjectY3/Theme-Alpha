"""Typed calendar / requested-date industry snapshots, with original receipts.

No network or storage here. A source update date is never an effective interval.
"""
from dataclasses import asdict, dataclass, fields, field
from datetime import date, datetime, timedelta
import hashlib
from collections.abc import Mapping

from .baostock_adapter import canonical, policy_value
from .provider_models import SourceUsePolicy
from .validation import fail, iso_date, safe_text, timestamp


@dataclass(frozen=True)
class ReferenceResponse:
    schema_version: str
    provider: str
    provider_version: str
    endpoint: str
    origin: str
    kind: str
    requested_symbol: str
    received_symbol: str
    received_name: str
    requested_start: str
    requested_end: str
    requested_date: str | None
    fetched_at: str
    error_code: str
    single_page_complete: bool
    fields: tuple[str, ...]
    rows: tuple[tuple[str, ...], ...]


@dataclass(frozen=True)
class CalendarDay:
    date: str
    is_trading_day: bool


@dataclass(frozen=True)
class IndustryMembership:
    stock_code: str
    industry: str
    classification: str
    requested_date: str
    source_date: str
    source_id: str
    source_ref: str
    specificity: str = field(default='COARSE', init=False)
    kind: str = field(default='INDUSTRY', init=False)


@dataclass(frozen=True)
class ReferenceSnapshot:
    response: ReferenceResponse
    policy: SourceUsePolicy
    source_id: str
    content_sha256: str
    calendar: tuple[CalendarDay, ...]
    memberships: tuple[IndustryMembership, ...]

    @property
    def trading_dates(self):
        return tuple(d.date for d in self.calendar if d.is_trading_day)

    def memberships_at(self, as_of):
        iso_date(as_of)
        return tuple(m for m in self.memberships if m.requested_date == as_of and m.source_date <= as_of)

    @property
    def lineage(self):
        r=self.response
        return ReferenceLineage(self.source_id,r.provider,r.kind,r.origin,r.requested_date,r.fetched_at,self.content_sha256)


@dataclass(frozen=True)
class ReferenceLineage:
    source_id: str
    provider: str
    kind: str
    origin: str
    requested_date: str | None
    fetched_at: str
    receipt_hash: str


def normalize_reference(raw, *, source_id, policy):
    policy = policy_value(policy)
    safe_text(source_id, identifier=True)
    if type(raw) is ReferenceResponse:
        raw = asdict(raw)
    if not isinstance(raw, Mapping) or set(raw) != {f.name for f in fields(ReferenceResponse)}:
        fail('REFERENCE_SCHEMA')
    raw = dict(raw)
    if (raw['schema_version'] != 'provider-reference-response.v1' or raw['provider'] != 'BAOSTOCK'
            or raw['provider_version'] != '0.9.3' or raw['endpoint'] != 'public-api.baostock.com:10030'
            or raw['origin'] not in ('SYNTHETIC','OFFICIAL_SDK','OFFICIAL_SDK_REPLAY')
            or raw['kind'] not in ('CALENDAR','INDUSTRY') or raw['error_code'] != '0'
            or raw['single_page_complete'] is not True):
        fail('REFERENCE_SCHEMA')
    start,end = iso_date(raw['requested_start']),iso_date(raw['requested_end'])
    span = (date.fromisoformat(end)-date.fromisoformat(start)).days
    if not 0 <= span <= 366:
        fail('REFERENCE_WINDOW')
    raw['fetched_at'] = timestamp(raw['fetched_at'])
    names,rows = raw['fields'],raw['rows']
    expected = (('calendar_date','is_trading_day') if raw['kind']=='CALENDAR' else
                ('updateDate','code','code_name','industry','industryClassification'))
    if not isinstance(names,(list,tuple)) or tuple(names)!=expected:
        fail('REFERENCE_FIELDS')
    if not isinstance(rows,(list,tuple)) or len(rows)>1000:
        fail('REFERENCE_LIMIT')
    total = 0
    for row in rows:
        if not isinstance(row,(list,tuple)) or len(row)!=len(names):
            fail('REFERENCE_ROW')
        for cell in row:
            if type(cell) is not str or len(cell)>4096:
                fail('REFERENCE_CELL')
            total += len(cell.encode('utf8'))
    if total > 8*1024*1024:
        fail('REFERENCE_LIMIT')
    raw['fields']=tuple(names);raw['rows']=tuple(tuple(r) for r in rows)
    response=ReferenceResponse(**raw)
    digest=hashlib.sha256(canonical(asdict(response)).encode('utf8')).hexdigest()
    calendar=[];memberships=[]
    if response.kind=='CALENDAR':
        if response.requested_symbol or response.received_symbol or response.received_name or response.requested_date is not None:
            fail('REFERENCE_IDENTITY')
        dates=tuple((date.fromisoformat(start)+timedelta(days=i)).isoformat() for i in range(span+1))
        if tuple(r[0] for r in rows)!=dates or any(r[1] not in ('0','1') for r in rows):
            fail('INCOMPLETE_OFFICIAL_CALENDAR')
        calendar=tuple(CalendarDay(r[0],r[1]=='1') for r in rows)
    else:
        import re
        symbol=response.requested_symbol
        if (type(symbol) is not str or not re.fullmatch(r'(sz|sh)\.\d{6}',symbol)
                or response.received_symbol!=symbol):
            fail('REFERENCE_IDENTITY')
        safe_text(response.received_name)
        requested=iso_date(response.requested_date)
        if not start<=requested<=end or requested>datetime.fromisoformat(response.fetched_at).date().isoformat():
            fail('REFERENCE_WINDOW')
        if len(rows)>1:
            fail('REFERENCE_IDENTITY')
        for update,code,name,industry,classification in rows:
            if code!=symbol or name!=response.received_name:
                fail('REFERENCE_IDENTITY')
            if iso_date(update)>requested:
                fail('FUTURE_CLASSIFICATION')
            if industry and classification:
                safe_text(industry);safe_text(classification)
                memberships.append(IndustryMembership(symbol[3:],industry,classification,requested,update,source_id,digest))
    return ReferenceSnapshot(response,policy,source_id,digest,tuple(calendar),tuple(memberships))


def validate_reference(snapshot):
    if type(snapshot) is not ReferenceSnapshot:
        fail('REFERENCE_SCHEMA')
    expected=normalize_reference(snapshot.response,source_id=snapshot.source_id,policy=snapshot.policy)
    if canonical(asdict(expected))!=canonical(asdict(snapshot)):
        fail('REFERENCE_DIGEST')
    return snapshot


def decode_reference(raw):
    if not isinstance(raw,Mapping) or set(raw)!={f.name for f in fields(ReferenceSnapshot)}:
        fail('REFERENCE_SCHEMA')
    expected=normalize_reference(raw['response'],source_id=raw['source_id'],policy=raw['policy'])
    if canonical(asdict(expected))!=canonical(raw):
        fail('REFERENCE_DIGEST')
    return expected
