"""Immutable startup registry and bounded, public-safe local workspace projection."""
from dataclasses import asdict, dataclass
import hashlib
import json

from .models import NormalizedDataset, StockHistoryPoint
from .relationship_metadata import RelationshipMetadata, parse_relationship_metadata
from .relationship_factors import relationship_factors
from .stock_metrics import stock_metrics
from .local_relative import project_workspace_analytics
from .store import check_dataset
from .validation import fail, safe_text

MAX_RESPONSE_BYTES = 2 * 1024 * 1024


@dataclass(frozen=True)
class RegistryEntry:
    id: str
    dataset: NormalizedDataset
    metadata: RelationshipMetadata | None
    theme_id: str
    benchmark_id: str | None
    comparison_codes: tuple[str, ...]
    revision: str


@dataclass(frozen=True)
class Registry:
    entries: tuple[RegistryEntry, ...]


def prepare_entry(opaque_id, dataset, *, metadata, theme_id, benchmark_id, comparison_codes):
    safe_text(opaque_id, identifier=True)
    check_dataset(dataset)
    entities = {(e.kind, e.code) for e in dataset.manifest.entities}
    stocks = {e.code for e in dataset.manifest.entities if e.kind == 'STOCK'}
    if len(stocks) > 128:
        fail('LOCAL_STOCK_LIMIT')
    safe_text(theme_id, identifier=True)
    if ('RESEARCH_THEME', theme_id) not in entities:
        fail('UNKNOWN_THEME')
    if benchmark_id is not None:
        safe_text(benchmark_id, identifier=True)
        if ('MARKET_BENCHMARK', benchmark_id) not in entities:
            fail('UNKNOWN_BENCHMARK')
    if not isinstance(comparison_codes, (list, tuple)) or len(comparison_codes) > 16:
        fail('COMPARISON_LIMIT')
    for code in comparison_codes:
        safe_text(code, identifier=True)
        if code not in stocks:
            fail('UNKNOWN_STOCK')
    if len(set(comparison_codes)) != len(comparison_codes):
        fail('DUPLICATE_COMPARISON')
    parsed = parse_relationship_metadata(metadata, dataset) if metadata is not None else None
    codes = tuple(sorted(comparison_codes))
    identity = dict(version='local-revision.v2', dataset_digest=dataset.content_digest,
                    metadata=asdict(parsed) if parsed else None, theme_id=theme_id,
                    benchmark_id=benchmark_id, comparison_codes=codes)
    revision = hashlib.sha256(json.dumps(identity, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()
    return RegistryEntry(opaque_id, dataset, parsed, theme_id, benchmark_id, codes, revision)


def prepare_registry(entries):
    if not isinstance(entries, tuple) or not 1 <= len(entries) <= 4 or any(not isinstance(e, RegistryEntry) for e in entries):
        fail('REGISTRY_LIMIT')
    if len({e.id for e in entries}) != len(entries):
        fail('DUPLICATE_DATASET_ID')
    for entry in entries:
        validated = prepare_entry(entry.id, entry.dataset, metadata=entry.metadata, theme_id=entry.theme_id,
                                  benchmark_id=entry.benchmark_id, comparison_codes=entry.comparison_codes)
        if validated != entry:
            fail('UNPREPARED_REGISTRY')
    return Registry(tuple(sorted(entries, key=lambda e: e.id)))


def encode_response(value):
    try:
        payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    except (ValueError, TypeError, OverflowError):
        fail('INVALID_PROJECTION')
    if len(payload) > MAX_RESPONSE_BYTES:
        fail('RESPONSE_SIZE_LIMIT')
    return payload


def _membership(m):
    return {key: getattr(m, key) for key in ('stock_code', 'theme_id', 'effective_from', 'effective_to',
            'source_date', 'source_id', 'source_ref', 'membership_basis', 'specificity')}


def _detail(result):
    return dict(stock_a=result.stock_a, stock_b=result.stock_b, as_of=result.as_of,
                method_version=result.method_version, quality=result.quality, reasons=list(result.reasons),
                raw_weighted=result.raw_weighted, coverage_percent=result.coverage_percent,
                coverage_fraction=result.coverage_fraction, normalized_score=result.normalized_score,
                contributions=[asdict(c) for c in result.contributions],
                factors={name: asdict(getattr(result, name.lower())) for name in 'ABCD'},
                memberships_a=[_membership(m) for m in result.memberships_a],
                memberships_b=[_membership(m) for m in result.memberships_b],
                sources=[dict(source_id=s.source_id, source_name=s.source_name, source_kind=s.source_kind)
                         for s in result.membership_sources], calendar_provided=result.calendar_provided,
                calendar_verified=result.calendar_verified)


def project(entry: RegistryEntry, code: str, as_of=None):
    """One request owns one finite pair memo; nothing survives in a global cache."""
    if not isinstance(entry, RegistryEntry):
        fail('INVALID_REGISTRY')
    dataset = entry.dataset
    resolved = dataset.manifest.as_of if as_of is None else as_of
    facts = stock_metrics(dataset, code, resolved)
    entities = {(e.kind, e.code): e for e in dataset.manifest.entities}
    if ('STOCK', code) not in entities:
        fail('UNKNOWN_STOCK')
    memo = {}

    def pair(a, b):
        a, b = sorted((a, b))
        key = (entry.revision, resolved, a, b)
        if key not in memo:
            memo[key] = relationship_factors(dataset, a, b, resolved, metadata=entry.metadata)
        return memo[key]

    candidates = [c for c in entry.comparison_codes if c != code]
    compared = [(c, pair(code, c)) for c in candidates]
    ranked = sorted(((c, r) for c, r in compared if r.normalized_score is not None),
                    key=lambda item: (-item[1].normalized_score, item[0]))
    chosen = [c for c, _ in ranked[:8]]
    for c, r in sorted(compared):
        if len(chosen) == 8:
            break
        if c not in chosen and r.a.available and r.a.value > 0:
            chosen.append(c)
    displayed = [code] + chosen
    eligible_memberships = tuple(m for m in entry.metadata.memberships if m.stock_code in displayed
                                 and m.source_date <= resolved and m.effective_from <= resolved
                                 and (m.effective_to is None or resolved <= m.effective_to)) if entry.metadata else ()
    all_themes = sorted({m.theme_id for m in eligible_memberships})
    themes = all_themes[:3]
    nodes = [dict(id='stock:' + c, entity_id=c, type='STOCK', name=entities['STOCK', c].name,
                  selected=c == code) for c in displayed]
    nodes += [dict(id='theme:' + t, entity_id=t, type='RESEARCH_THEME', name=entities['RESEARCH_THEME', t].name,
                   selected=False) for t in themes]
    edges = []
    for i, a in enumerate(displayed):
        for b in displayed[i + 1:]:
            r = pair(a, b)
            if r.normalized_score is not None:
                edges.append(dict(source='stock:' + r.stock_a, target='stock:' + r.stock_b,
                                  type='STOCK_RELATIONSHIP', coefficient=r.normalized_score,
                                  quality=r.quality, detail_id=r.stock_a + ':' + r.stock_b))
    membership_sources = {s.source_id: s for s in entry.metadata.sources} if entry.metadata else {}
    for m in eligible_memberships:
        if m.theme_id in themes:
            membership_source = membership_sources[m.source_id]
            quality = ('PROTOTYPE' if dataset.manifest.source_kind == 'SYNTHETIC' or membership_source.source_kind == 'SYNTHETIC'
                       else 'PARTIAL' if m.specificity == 'LOW' else 'REAL')
            edges.append(dict(source='stock:' + m.stock_code, target='theme:' + m.theme_id,
                              type='RESEARCH_MEMBERSHIP', provenance=_membership(m), quality=quality,
                              source_provenance=dict(source_id=membership_source.source_id,
                                  source_name=membership_source.source_name, source_kind=membership_source.source_kind)))
    reachable = {'stock:' + code}
    frontier = list(reachable)
    adjacency = {node['id']: set() for node in nodes}
    for edge in edges:
        adjacency[edge['source']].add(edge['target'])
        adjacency[edge['target']].add(edge['source'])
    while frontier:
        for neighbor in adjacency[frontier.pop()] - reachable:
            reachable.add(neighbor)
            frontier.append(neighbor)
    disconnected = len(reachable) < len(nodes)
    nodes = [node for node in nodes if node['id'] in reachable]
    edges = [edge for edge in edges if edge['source'] in reachable and edge['target'] in reachable]
    displayed_count = sum(node['type'] == 'STOCK' and node['entity_id'] != code for node in nodes)
    graph_reasons = ['CONNECTIONS_OUTSIDE_THEME_LIMIT'] if disconnected else []
    if not edges:
        graph_reasons.append('NO_AVAILABLE_CONNECTIONS')
    source = dataset.manifest
    history = [p for p in dataset.points if isinstance(p, StockHistoryPoint) and p.entity_id == code and p.date <= resolved][-120:]
    snapshot = {key: getattr(facts.snapshot, key) for key in ('available', 'observation_date', 'open', 'high', 'low', 'close',
                'volume', 'amount', 'turnover_rate', 'quality', 'reasons')}
    analytics, relative_plot = project_workspace_analytics(dataset, code, entry.theme_id, resolved, benchmark_id=entry.benchmark_id)
    value = dict(schema_version='byod-workspace.v5', dataset_id=entry.id, revision=entry.revision,
                 subject=dict(code=code, name=entities['STOCK', code].name),
                 theme=dict(id=entry.theme_id, name=entities['RESEARCH_THEME', entry.theme_id].name),
                 benchmark_id=entry.benchmark_id, requested_as_of=as_of, as_of=resolved,
                 source=dict(source_id=source.source_id, source_name=source.source_name, source_kind=source.source_kind,
                             quality=facts.snapshot.quality, reasons=facts.snapshot.reasons),
                 units=dict(price='CNY', amount='CNY', volume='SHARES', turnover_rate='PERCENT'),
                 observation_range=dict(start_date=history[0].date if history else None, end_date=history[-1].date if history else None,
                                        displayed_count=len(history)),
                 history=[{k: getattr(p, k) for k in ('date', 'open', 'high', 'low', 'close', 'volume', 'amount', 'turnover_rate')} for p in history],
                 snapshot=snapshot, last_observed_date=facts.last_observed_date,
                 known_symbols=[dict(code=e.code, name=e.name, source_name=source.source_name)
                                for e in sorted(dataset.manifest.entities, key=lambda e: e.code) if e.kind == 'STOCK'],
                 graph=dict(center_id='stock:' + code, nodes=nodes, edges=edges, considered_count=len(candidates),
                            displayed_count=displayed_count, truncated=disconnected or sum(r.normalized_score is not None or
                                (r.a.available and r.a.value > 0) for _, r in compared) > 8 or len(all_themes) > 3,
                            scope='LOCAL_CONFIGURED_COMPARISON_SET', reasons=graph_reasons),
                 factor_details=[dict(id=r.stock_a + ':' + r.stock_b, **_detail(r)) for _, r in sorted(memo.items())],
                 analytics=analytics, relative_plot=relative_plot, deferred_stages=[])
    encode_response(value)
    return value
