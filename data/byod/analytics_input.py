"""Validated multi-series analytics input, never a forged combined manifest.

Each series retains its original segments/receipts. No I/O, acquisition or formulas.
"""
from dataclasses import asdict, dataclass, fields, is_dataclass
from contextlib import contextmanager
from contextvars import ContextVar
import threading
import hashlib

from .baostock_adapter import canonical, check_provider_dataset, policy_value
from .models import NormalizedDataset
from .provider_references import ReferenceSnapshot, validate_reference
from .validation import fail, parse_manifest

_projection = ContextVar('provider_projection', default=None)


def _lease_for(dataset):
    lease = _projection.get()
    return lease if (lease is not None and lease.active and lease.dataset is dataset
                     and lease.thread == threading.get_ident()) else None


class _ProjectionLease:
    def __init__(self, dataset):
        self.dataset = dataset
        self.thread = threading.get_ident()
        self.active = True
        self.points = tuple(p for entry in dataset.series for p in entry.points)


def _immutable(value, depth=0):
    if depth>20:
        fail('MUTABLE_PROJECTION_INPUT')
    if type(value) in (str,int,float,bool,type(None)):
        return
    if type(value) is tuple:
        for child in value:
            _immutable(child,depth+1)
        return
    if is_dataclass(value) and value.__dataclass_params__.frozen:
        for field in fields(value):
            _immutable(getattr(value,field.name),depth+1)
        return
    fail('MUTABLE_PROJECTION_INPUT')


@contextmanager
def projection_generation(generation, *, policy):
    """One fully validated immutable generation; trust expires on scope exit.

    No flag on public inputs, no digest-keyed trust, no persistence. Copies and
    ordinary callers still traverse strict validation. Synchronous callers only.
    """
    _immutable(generation)
    dataset = compose_generation(generation, policy=policy)
    lease = _ProjectionLease(dataset)
    token = _projection.set(lease)
    try:
        yield dataset
    finally:
        lease.active = False
        _projection.reset(token)


@dataclass(frozen=True)
class SeriesProvenance:
    code: str
    kind: str
    source_id: str
    source_kind: str
    adjustment: str
    fetched_at: tuple[str, ...]
    captured_vintages: tuple[str, ...]
    cutoffs: tuple[str, ...]
    receipt_hashes: tuple[str, ...]
    request_windows: tuple[tuple[str, str], ...]


@dataclass(frozen=True)
class AnalyticsInput:
    series: tuple
    calendar: ReferenceSnapshot | None
    classifications: tuple[ReferenceSnapshot, ...]
    content_digest: str

    @property
    def points(self):
        lease = _lease_for(self)
        if lease is not None:
            return lease.points
        return tuple(p for e in self.series for p in e.points)

    @property
    def entities(self):
        return tuple(e.segments[-1].manifest.entities[0] for e in self.series)

    @property
    def as_of(self):
        return max(s.source_receipt.source_data_cutoff for e in self.series for s in e.segments)

    @property
    def provenance(self):
        result=[]
        for entry in self.series:
            last=entry.segments[-1].manifest
            result.append(SeriesProvenance(last.entities[0].code,last.entities[0].kind,last.source_id,last.source_kind,
                last.adjustment,tuple(s.source_receipt.response.fetched_at for s in entry.segments),
                tuple(s.manifest.adjustment_vintage for s in entry.segments),
                tuple(s.source_receipt.source_data_cutoff for s in entry.segments),
                tuple(s.source_receipt.content_sha256 for s in entry.segments),
                tuple((s.source_receipt.response.requested_start,s.source_receipt.response.requested_end) for s in entry.segments)))
        return tuple(result)


def compose_analytics(series, *, calendar=None, classifications=()):
    from .provider_store import EntitySnapshot
    if type(series) is not tuple or not 1<=len(series)<=128 or type(classifications) is not tuple or len(classifications)>256:
        fail('ANALYTICS_INPUT_LIMIT')
    seen=set();stock_codes=set();total=0;truths=set()
    for entry in series:
        if type(entry) is not EntitySnapshot or type(entry.segments) is not tuple or not 1<=len(entry.segments)<=64:
            fail('ANALYTICS_INPUT_SERIES')
        previous=None;identity=None
        for ds in entry.segments:
            check_provider_dataset(ds)
            m=ds.manifest;r=ds.source_receipt.response
            truths.add(m.source_kind=='SYNTHETIC')
            key=(r.requested_symbol,r.entity.code,r.entity.name,r.entity.kind,m.source_id,m.adjustment,m.source_kind,r.adjustment_vintage)
            if r.requested_symbol!=entry.symbol or identity is not None and key!=identity:
                fail('ANALYTICS_INPUT_IDENTITY')
            identity=key
            if previous is not None and r.requested_end<previous:
                fail('ANALYTICS_INPUT_CHRONOLOGY')
            previous=r.requested_end
            if m.adjustment=='FORWARD' and len(entry.segments)!=1:
                fail('ADJUSTED_FRAGMENT_MIX')
        entity=entry.segments[-1].manifest.entities[0]
        if entity.code in seen:
            fail('ANALYTICS_INPUT_DUPLICATE')
        seen.add(entity.code)
        if entity.kind=='STOCK':stock_codes.add(entity.code)
        total+=len(entry.points)
        if total>100_000:fail('ANALYTICS_INPUT_LIMIT')
    if calendar is not None:
        validate_reference(calendar)
        truths.add(calendar.response.origin=='SYNTHETIC')
        if calendar.response.kind!='CALENDAR':fail('REFERENCE_KIND')
        sessions=set(calendar.trading_dates)
        if any(p.date not in sessions for e in series for p in e.points):
            fail('INCOMPLETE_SESSION_CALENDAR')
    keys=set()
    for snapshot in classifications:
        validate_reference(snapshot)
        truths.add(snapshot.response.origin=='SYNTHETIC')
        r=snapshot.response
        if r.kind!='INDUSTRY' or r.requested_symbol[3:] not in stock_codes:
            fail('REFERENCE_IDENTITY')
        key=(r.requested_symbol,r.requested_date)
        if key in keys:fail('DUPLICATE_CLASSIFICATION_CONTEXT')
        keys.add(key)
    if len(truths)!=1:fail('MIXED_SYNTHETIC_PROVIDER_TRUTH')
    payload=dict(series=[dict(symbol=e.symbol,segments=[s.content_digest for s in e.segments],
        receipts=[s.source_receipt.content_sha256 for s in e.segments]) for e in series],
        calendar=asdict(calendar) if calendar else None,classifications=[asdict(s) for s in classifications])
    digest=hashlib.sha256(canonical(payload).encode('utf8')).hexdigest()
    return AnalyticsInput(series,calendar,classifications,digest)


def compose_generation(generation, *, policy):
    """Current server policy checked at each use, not just at acquisition time."""
    from .provider_store import Generation
    policy_value(policy)
    if (type(generation) is not Generation or not generation.complete or not generation.entities
            or any(h.stale or h.failure for h in (*generation.health,*generation.reference_health))):
        fail('INCOMPLETE_ANALYTICS_GENERATION')
    calendars=tuple(r for r in generation.references if r.response.kind=='CALENDAR')
    if len(calendars)>1:fail('CONFLICTING_SESSION_CALENDAR')
    return compose_analytics(generation.entities,calendar=calendars[0] if calendars else None,
        classifications=tuple(r for r in generation.references if r.response.kind=='INDUSTRY'))


def validate_input(dataset):
    if _lease_for(dataset) is not None:
        return dataset
    if isinstance(dataset,AnalyticsInput):
        expected=compose_analytics(dataset.series,calendar=dataset.calendar,classifications=dataset.classifications)
        if expected.content_digest!=dataset.content_digest:fail('ANALYTICS_INPUT_DIGEST')
    elif isinstance(dataset,NormalizedDataset):
        # Legacy callers validate once via metadata_for, preserving bounded scans.
        pass
    else:fail('INVALID_DATASET')
    return dataset


def entities_of(dataset):
    return dataset.entities if isinstance(dataset,AnalyticsInput) else dataset.manifest.entities


def metadata_for(dataset,code,kind='STOCK'):
    if isinstance(dataset,AnalyticsInput):
        for entry in dataset.series:
            m=entry.segments[-1].manifest
            if m.entities[0].code==code and m.entities[0].kind==kind:return m
        return dataset.series[0].segments[-1].manifest
    return parse_manifest(dataset.manifest)


def cutoff_of(dataset):
    return dataset.as_of if isinstance(dataset,AnalyticsInput) else dataset.manifest.as_of


def calendar_dates(dataset,as_of):
    if isinstance(dataset,AnalyticsInput) and dataset.calendar is not None:
        return tuple(d for d in dataset.calendar.trading_dates if d<=as_of)
    return None


def truth_reasons(source_kind):
    if source_kind=='SYNTHETIC':return ('SYNTHETIC_EXAMPLE',)
    if source_kind=='PROVIDER_API':return ('PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION',)
    return ('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',)
