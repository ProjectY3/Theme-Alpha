"""Immutable, provider-neutral D1 records. No application initialization."""
from dataclasses import dataclass, field
from typing import Literal
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .provider_models import ProviderReceipt

SCHEMA_VERSION = 'byod.v1'
CONVERSION_VERSION = 'declared-units.v1'


@dataclass(frozen=True)
class Limits:
    max_bytes: int = 64 * 1024 * 1024
    max_rows: int = 100_000
    max_columns: int = 32
    max_cell_chars: int = 4096


@dataclass(frozen=True)
class Entity:
    code: str
    name: str
    kind: Literal['STOCK', 'RESEARCH_THEME', 'MARKET_BENCHMARK']


@dataclass(frozen=True)
class Manifest:
    schema_version: str
    dataset_id: str
    source_id: str
    source_name: str
    source_kind: str
    local_use_attested: bool
    redistribution: str
    as_of: str
    updated_at: str
    source_updated_at: str | None
    adjustment: str
    adjustment_vintage: str
    price_currency: str
    volume_unit: str
    amount_unit: str
    turnover_unit: str
    entities: tuple[Entity, ...]


@dataclass(frozen=True)
class StockHistoryPoint:
    entity_id: str
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float | None
    amount: float | None
    turnover_rate: float | None
    source_id: str
    adjustment: str
    row_locator: str
    kind: str = field(default='STOCK', init=False)

    @property
    def code(self) -> str:
        return self.entity_id


@dataclass(frozen=True)
class ThemeHistoryPoint:
    entity_id: str
    date: str
    level: float
    source_id: str
    row_locator: str
    kind: str = field(default='RESEARCH_THEME', init=False)


@dataclass(frozen=True)
class MarketBenchmarkPoint:
    entity_id: str
    date: str
    level: float
    source_id: str
    row_locator: str
    kind: str = field(default='MARKET_BENCHMARK', init=False)


HistoryPoint = StockHistoryPoint | ThemeHistoryPoint | MarketBenchmarkPoint


@dataclass(frozen=True)
class DataCapabilityState:
    state: Literal['REAL', 'PARTIAL', 'NOT_CONNECTED', 'PROTOTYPE']
    reasons: tuple[str, ...]
    observed_count: int
    required_count: int
    start_date: str | None
    end_date: str | None


@dataclass(frozen=True)
class SourceReceipt:
    """Opaque filesystem identity, never a private source path."""
    device: int
    inode: int
    size: int
    modified_ns: int
    sha256: str


@dataclass(frozen=True)
class NormalizedDataset:
    manifest: Manifest
    points: tuple[HistoryPoint, ...]
    capability: DataCapabilityState
    content_digest: str
    imported_at: str
    adapter_version: str
    conversion_version: str
    source_receipt: 'SourceReceipt | ProviderReceipt'
