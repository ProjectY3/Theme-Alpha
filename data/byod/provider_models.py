"""Private, immutable provider receipts. No SDK import, filesystem or network."""
from dataclasses import dataclass

from .models import Entity, Manifest

PROVIDER_SCHEMA = 'byod.provider.v1'
ADAPTER_VERSION = 'baostock.v1'


@dataclass(frozen=True)
class SourceUsePolicy:
    display_enabled: bool
    rights_status: str
    restricted: bool


@dataclass(frozen=True)
class ProviderManifest(Manifest):
    provider: str
    provider_version: str
    display_enabled: bool
    rights_status: str
    restricted: bool
    evidence_origin: str


@dataclass(frozen=True)
class ProviderResponse:
    schema_version: str
    provider: str
    provider_version: str
    endpoint: str
    entity: Entity
    requested_symbol: str
    received_symbol: str
    received_name: str
    received_kind: str
    requested_start: str
    requested_end: str
    fetched_at: str
    adjustment: str
    adjustment_vintage: str
    response_adjustflag: str | None
    error_code: str
    origin: str
    single_page_complete: bool
    fields: tuple[str, ...]
    rows: tuple[tuple[str, ...], ...]


@dataclass(frozen=True)
class ProviderRowReason:
    ordinal: int
    date: str
    field: str
    reason: str


@dataclass(frozen=True)
class ProviderReceipt:
    schema_version: str
    response: ProviderResponse
    policy: SourceUsePolicy
    dataset_id: str
    source_id: str
    source_data_cutoff: str
    declared_units: tuple[tuple[str, str], ...]
    content_sha256: str
    exclusions: tuple[ProviderRowReason, ...]
    missing: tuple[ProviderRowReason, ...]
