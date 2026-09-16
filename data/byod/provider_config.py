"""Explicit, closed collection config. No source discovery or startup scheduling."""
from dataclasses import dataclass, fields
from datetime import date
import json
from pathlib import Path

from .provider_models import SourceUsePolicy
from .validation import fail, guard_path, iso_date, protected_set, safe_text, timestamp


@dataclass(frozen=True)
class Symbol:
    symbol: str
    name: str
    kind: str


@dataclass(frozen=True)
class ReferenceRequest:
    reference_id: str
    kind: str
    symbol: str
    name: str
    date: str | None


@dataclass(frozen=True)
class HistoricalBudget:
    """Inert source identity, deliberately not a CallBudget constructor input."""
    goal_id: str
    ledger_path: str
    cutoff: str


@dataclass(frozen=True)
class CollectionConfig:
    schema_version: str
    data_root: Path
    protected_paths: tuple[Path, ...]
    symbols: tuple[Symbol, ...]
    start_date: str
    end_date: str
    adjustment: str
    adjustment_vintage: str
    policy: SourceUsePolicy
    socket_timeout_seconds: float
    worker_timeout_seconds: float
    max_attempts: int
    retry_backoff_seconds: float
    min_interval_seconds: float
    max_sessions: int
    max_rows: int
    max_bytes: int
    max_generation_bytes: int
    lookback_days: int
    lock_timeout_seconds: float
    scheduling_enabled: bool
    references: tuple[ReferenceRequest, ...] = ()
    budget: dict | HistoricalBudget | None = None
    serving_only: bool = False

    def __post_init__(self):
        if type(self.serving_only) is not bool:fail('COLLECTION_CONFIG')
        if self.serving_only and type(self.budget) is dict:
            object.__setattr__(self,'budget',HistoricalBudget(**self.budget))


def require_writer(config):
    if config.serving_only:fail('SERVING_ONLY')


def _historical_budget(binding):
    """Portable lexical identity only; never construct/probe a historical path."""
    import re
    if type(binding) is not dict or set(binding)!={'goal_id','ledger_path','cutoff'}:
        fail('BUDGET_BINDING')
    if type(binding['goal_id']) is not str or not 1<=len(binding['goal_id'])<=64:
        fail('BUDGET_BINDING')
    iso_date(binding['cutoff'])
    value=binding['ledger_path']
    if type(value) is not str or not 1<=len(value)<=2048 or '\x00' in value:
        fail('BUDGET_BINDING')
    if re.match(r'^[A-Za-z]:[\\/]',value):
        parts=re.split(r'[\\/]',value[3:])
    elif value.startswith('/') and not value.startswith('//') and '\\' not in value:
        parts=value[1:].split('/')
    else:
        fail('BUDGET_BINDING')
    # Require named components (including the ledger filename), not a root,
    # traversal, device/stream aliases or ambiguous portable filenames.
    for part in parts:
        if (not part or part in ('.','..') or part.endswith((' ','.'))
                or re.search(r'[\x00-\x1f<>:"|?*]',part)
                or re.fullmatch(r'(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?',part,re.IGNORECASE)):
            fail('BUDGET_BINDING')
    return dict(binding)  # Preserve case, separators and Unicode exactly.


def unaliased(path):
    path = Path(path)
    if not path.is_absolute() or '..' in path.parts:
        fail('UNSAFE_COLLECTION_PATH')
    for part in (path, *path.parents):
        if part.is_symlink() or getattr(part, 'is_junction', lambda: False)():
            fail('COLLECTION_LINK')
    return path.resolve()


def parse_config(raw):
    import re
    names={f.name for f in fields(CollectionConfig)}
    if type(raw) is not dict or not names-{'references','budget','serving_only'} <= set(raw) <= names:
        fail('COLLECTION_CONFIG')
    raw = dict(raw)
    if type(raw.get('serving_only',False)) is not bool:fail('COLLECTION_CONFIG')
    if raw['schema_version'] != 'provider-collection.v1' or raw['adjustment'] not in ('RAW','FORWARD') or raw['scheduling_enabled'] is not False:
        fail('COLLECTION_CONFIG')
    raw['start_date'] = iso_date(raw['start_date']); raw['end_date'] = iso_date(raw['end_date'])
    span = (date.fromisoformat(raw['end_date'])-date.fromisoformat(raw['start_date'])).days
    if not 0 <= span <= 366:
        fail('UNSUPPORTED_WINDOW')
    raw['adjustment_vintage'] = timestamp(raw['adjustment_vintage'])
    bounds = {'socket_timeout_seconds': (0.1,30), 'worker_timeout_seconds': (1,120),
              'max_attempts': (1,2), 'retry_backoff_seconds': (1,10), 'min_interval_seconds': (1,60),
              'max_sessions': (1,16), 'max_rows': (1,1999), 'max_bytes': (1024,64*1024*1024),
              'max_generation_bytes': (1024,64*1024*1024), 'lookback_days': (1,60), 'lock_timeout_seconds': (0.01,5)}
    integers = {'max_attempts','max_sessions','max_rows','max_bytes','max_generation_bytes','lookback_days'}
    for name,(lo,hi) in bounds.items():
        value = raw[name]
        if type(value) not in ((int,) if name in integers else (int,float)) or not lo <= value <= hi:
            fail('COLLECTION_LIMIT')
    if raw['worker_timeout_seconds'] <= raw['socket_timeout_seconds']:
        fail('COLLECTION_LIMIT')
    policy = raw['policy']
    if (type(policy) is not dict or set(policy) != {'display_enabled','rights_status','restricted'}
            or type(policy['display_enabled']) is not bool or type(policy['restricted']) is not bool
            or policy['rights_status'] not in ('UNVERIFIED','RESTRICTED')):
        fail('PROVIDER_POLICY')
    raw['policy'] = SourceUsePolicy(**policy)
    protected = protected_set(raw['protected_paths']); root = unaliased(raw['data_root'])
    guard_path(root, protected)
    if not root.is_dir() or any((p/'.git').exists() for p in (root,*root.parents)):
        fail('UNSAFE_COLLECTION_ROOT')
    raw['data_root'] = root; raw['protected_paths'] = protected
    binding=raw.get('budget')
    if binding is not None:
        if raw.get('serving_only',False):
            _historical_budget(binding)
        else:
            from .provider_budget import CallBudget
            checked=CallBudget(binding)
            guard_path(unaliased(checked.path),protected)
            if checked.path.parent!=root:fail('BUDGET_BINDING')
        if binding['cutoff']!=raw['end_date']:
            fail('BUDGET_BINDING')
        raw['budget']=dict(binding)
    symbols = raw['symbols']
    if type(symbols) is not list or not 1 <= len(symbols) <= 128:
        fail('COLLECTION_SYMBOLS')
    parsed=[]; seen=set()
    for item in symbols:
        if type(item) is not dict or set(item) != {'symbol','name','kind'}:
            fail('COLLECTION_SYMBOLS')
        symbol=item['symbol']
        if type(symbol) is not str or not re.fullmatch(r'(sz|sh)\.\d{6}',symbol) or symbol in seen:
            fail('COLLECTION_SYMBOLS')
        safe_text(item['name'])
        if item['kind'] not in ('STOCK','MARKET_BENCHMARK'): fail('COLLECTION_SYMBOLS')
        seen.add(symbol); parsed.append(Symbol(**item))
    raw['symbols']=tuple(parsed)
    references=raw.get('references',[])
    if type(references) is not list or len(references)>128: fail('COLLECTION_REFERENCES')
    refs=[]; seen=set(); configured={s.symbol:s for s in parsed}
    for item in references:
        if type(item) is not dict or set(item)!={f.name for f in fields(ReferenceRequest)}: fail('COLLECTION_REFERENCES')
        key=safe_text(item['reference_id'])
        if key in seen or item['kind'] not in ('CALENDAR','INDUSTRY'): fail('COLLECTION_REFERENCES')
        if item['kind']=='CALENDAR':
            if item['symbol']!='' or item['name']!='' or item['date'] is not None: fail('COLLECTION_REFERENCES')
        else:
            s=configured.get(item['symbol'])
            if s is None or s.kind!='STOCK' or s.name!=item['name']: fail('COLLECTION_REFERENCES')
            if not raw['start_date']<=iso_date(item['date'])<=raw['end_date']: fail('COLLECTION_REFERENCES')
        seen.add(key); refs.append(ReferenceRequest(**item))
    raw['references']=tuple(refs)
    return CollectionConfig(**raw)


def load_config(path):
    path=unaliased(path)
    if path.suffix.lower() != '.json' or not path.is_file() or path.stat().st_nlink != 1 or path.stat().st_size > 262144:
        fail('COLLECTION_CONFIG_FILE')
    def unique(pairs):
        result={}
        for key,value in pairs:
            if key in result: fail('COLLECTION_CONFIG')
            result[key]=value
        return result
    try:
        return parse_config(json.loads(path.read_text(encoding='utf-8-sig'),object_pairs_hook=unique))
    except (OSError, UnicodeError, ValueError, TypeError):
        fail('COLLECTION_CONFIG')
