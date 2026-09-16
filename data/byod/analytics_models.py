"""Small immutable public D2 facts; no private ingestion receipts."""
from dataclasses import dataclass
from typing import Literal
from .relationship_metadata import ResearchMembership, MembershipSource
from .provider_references import IndustryMembership, ReferenceLineage

Quality = Literal['REAL', 'PARTIAL', 'NOT_CONNECTED', 'PROTOTYPE']
Completeness = Literal['COMPLETE', 'PARTIAL', 'EMPTY']


@dataclass(frozen=True)
class SourceLineage:
    dataset_id: str
    source_id: str
    source_name: str
    source_kind: str
    dataset_as_of: str
    updated_at: str
    source_updated_at: str | None
    adjustment: str
    adjustment_vintage: str


@dataclass(frozen=True)
class MetricFact:
    name: str
    value: float | None
    unit: str
    available: bool
    quality: Quality
    window_completeness: Completeness
    observed_count: int
    required_count: int
    start_date: str | None
    end_date: str | None
    reasons: tuple[str, ...]
    lineage: SourceLineage
    method_version: str

    @property
    def interval_basis(self):
        return 'EXCHANGE_SESSIONS' if self.method_version=='stock-metrics.v2-calendar' else 'OBSERVED_INTERVALS'


@dataclass(frozen=True)
class StockSnapshot:
    observation_date: str | None
    open: float | None
    high: float | None
    low: float | None
    close: float | None
    volume: float | None
    amount: float | None
    turnover_rate: float | None
    price_currency: str
    volume_unit: str
    amount_unit: str
    turnover_unit: str
    available: bool
    quality: Quality
    window_completeness: Completeness
    observed_count: int
    required_count: int
    start_date: str | None
    end_date: str | None
    reasons: tuple[str, ...]
    lineage: SourceLineage
    method_version: str


@dataclass(frozen=True)
class StockMetrics:
    code: str
    as_of: str
    last_observed_date: str | None
    snapshot: StockSnapshot
    returns: tuple[MetricFact, ...]
    high_60: MetricFact
    low_60: MetricFact
    current_drawdown: MetricFact
    maximum_drawdown: MetricFact
    method_version: str

    def return_for(self, observed_intervals: int) -> MetricFact:
        if type(observed_intervals) is not int or observed_intervals not in (1, 5, 20, 60):
            raise ValueError('SUPPORTED_INTERVAL_REQUIRED')
        return next(fact for fact in self.returns if fact.name == f'return_{observed_intervals}')


@dataclass(frozen=True)
class ComparisonStatus:
    available: bool
    quality: Quality
    window_completeness: Completeness
    observed_count: int
    required_count: int
    start_date: str | None
    end_date: str | None
    stale: bool
    reasons: tuple[str, ...]
    lineage: SourceLineage
    method_version: str


@dataclass(frozen=True)
class RelativePoint:
    date: str
    stock_level: float
    theme_level: float | None
    benchmark_level: float | None
    stock_rebased: float
    theme_rebased: float | None
    benchmark_rebased: float | None
    stock_theme_gap: float | None
    stock_benchmark_gap: float | None


@dataclass(frozen=True)
class StockOnlyPoint:
    date: str
    close: float
    source_id: str


@dataclass(frozen=True)
class RelativeStrength:
    stock_code: str
    theme_id: str
    benchmark_id: str | None
    as_of: str
    date_basis_version: str
    shared_dates: tuple[str, ...]
    base_date: str | None
    last_common_date: str | None
    stale: bool
    points: tuple[RelativePoint, ...]
    stock_only: tuple[StockOnlyPoint, ...]
    pair_status: ComparisonStatus
    benchmark_status: ComparisonStatus
    current_theme_gap: MetricFact
    current_benchmark_gap: MetricFact
    theme_change_20: MetricFact
    benchmark_change_20: MetricFact
    dataset_digest: str
    method_version: str
    series_provenance: tuple = ()


@dataclass(frozen=True)
class AmountActivity:
    baseline: MetricFact
    ratio: MetricFact
    selected_amount: float | None
    numeric_count: int
    category: Literal['LOW', 'NORMAL', 'ACTIVE'] | None


@dataclass(frozen=True)
class PositionActivity:
    code: str
    as_of: str
    last_observed_date: str | None
    high_60: MetricFact
    low_60: MetricFact
    position_60: MetricFact
    distance_high_60: MetricFact
    distance_low_60: MetricFact
    activity: AmountActivity
    method_version: str


@dataclass(frozen=True)
class RelationshipFactor:
    name: str
    budget: int
    value: float | None
    correlation: float | None
    available: bool
    quality: Quality
    window_completeness: Completeness
    sample_count: int
    required_count: int
    target_count: int
    start_date: str | None
    end_date: str | None
    reasons: tuple[str, ...]
    method_version: str
    unit: str
    pair_identities: tuple[tuple[str, ...], ...] = ()


@dataclass(frozen=True)
class FactorContribution:
    name: str
    budget: int
    raw: float
    normalized: float | None


@dataclass(frozen=True)
class RelationshipAggregate:
    raw_weighted: float
    coverage_percent: int
    coverage_fraction: float
    normalized_score: float | None
    quality: Quality
    reasons: tuple[str, ...]
    contributions: tuple[FactorContribution, ...]


@dataclass(frozen=True)
class RelationshipFactors(RelationshipAggregate):
    stock_a: str
    stock_b: str
    as_of: str
    a: RelationshipFactor
    b: RelationshipFactor
    c: RelationshipFactor
    d: RelationshipFactor
    calendar_provided: bool
    calendar_verified: bool
    memberships_a: tuple['ResearchMembership', ...]
    memberships_b: tuple['ResearchMembership', ...]
    membership_sources: tuple['MembershipSource', ...]
    lineage: SourceLineage
    dataset_id: str
    dataset_digest: str
    method_version: str
    series_provenance: tuple = ()


@dataclass(frozen=True)
class IndustryRelationshipFactors(RelationshipFactors):
    """Provider industry contexts are not legacy research-theme memberships."""
    memberships_a: tuple[IndustryMembership, ...]
    memberships_b: tuple[IndustryMembership, ...]
    membership_sources: tuple[ReferenceLineage, ...]
