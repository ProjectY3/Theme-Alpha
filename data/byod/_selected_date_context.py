"""Request-private D7A calculation views; never digest-verified D1 imports.

Only immutable original-owner results leave this module. The original manifest
and relevant research-date prefixes must pass the owners before any reduction.
This atomic batch validation does not promise pointwise exception equivalence
for arbitrary malformed datasets. No transport, persistence, cache or I/O.
"""
from bisect import bisect_right
from dataclasses import dataclass, replace

from .analytics_models import PositionActivity, RelativeStrength
from .models import (MarketBenchmarkPoint, NormalizedDataset, StockHistoryPoint,
                     ThemeHistoryPoint)
from .position_activity import position_activity
from .relative_strength import relative_strength
from .stock_metrics import stock_metrics


@dataclass(frozen=True)
class SelectedDateResult:
    date: str
    position_activity: PositionActivity
    relative_strength: RelativeStrength


def selected_date_results(dataset: NormalizedDataset, stock_code: str,
                          theme_id: str, as_of: str, *,
                          benchmark_id: str | None = None,
                          include_comparison_dates: bool = False) -> tuple[SelectedDateResult, ...]:
    """Prepare latest120 observed stock dates plus request (default max121).

    Opt-in adds only original requested D3 point dates (max60), yielding at
    most181 sorted unique targets. Default callers keep their original dates.

    Formula owners validate the full source once each initially. Per-date views
    contain at most 61 + 2*60 + 3*60 + 3 = 364 original record references and
    a shared catalog of at most nine original entities. Views retain source
    lineage but are ephemeral adapters, never normalized imports to store/check.
    """
    stock_metrics(dataset, stock_code, as_of)
    comparison = relative_strength(dataset, stock_code, theme_id, as_of, benchmark_id=benchmark_id)
    if type(include_comparison_dates) is not bool:
        raise ValueError('BOOLEAN_COMPARISON_DATES_REQUIRED')

    requested = {stock_code, theme_id, benchmark_id}
    catalog = tuple(e for e in dataset.manifest.entities if e.code in requested)
    manifest = replace(dataset.manifest, entities=catalog)
    known = {(e.kind, e.code) for e in catalog}
    specs = ((StockHistoryPoint, 'STOCK', stock_code),
             (ThemeHistoryPoint, 'RESEARCH_THEME', theme_id),
             (MarketBenchmarkPoint, 'MARKET_BENCHMARK', benchmark_id))
    series = ({}, {}, {})
    # A single indexing scan, retaining original ordinals and identities. Only
    # owner-known series participate; unknown entities must remain unknown.
    for ordinal, point in enumerate(dataset.points):
        for index, (point_type, kind, code) in enumerate(specs):
            if ((kind, code) in known and isinstance(point, point_type)
                    and point.entity_id == code and point.date <= as_of):
                series[index][point.date] = (ordinal, point)
                break
    stock, theme, benchmark = series
    series_dates = tuple(tuple(s) for s in series)
    # Relevant chronology was validated above, so stock traversal is already
    # ordered. Intersections are independent and never use the display cutoff.
    pair_dates = tuple(d for d in stock if d in theme)
    all_dates = tuple(d for d in pair_dates if d in benchmark)
    dates = tuple(sorted(set(series_dates[0][-120:]) | {as_of} |
                         ({p.date for p in comparison.points} if include_comparison_dates else set())))
    results = []
    for selected_date in dates:
        references = {}
        stock_end = bisect_right(series_dates[0], selected_date)
        for day in series_dates[0][max(0, stock_end - 61):stock_end]:
            ordinal, point = stock[day]
            references[ordinal] = point
        for common_dates, members in ((pair_dates, series[:2]), (all_dates, series)):
            end = bisect_right(common_dates, selected_date)
            for day in common_dates[max(0, end - 60):end]:
                for member in members:
                    ordinal, point = member[day]
                    references[ordinal] = point
        # Presence sentinels distinguish empty histories from disjoint histories.
        for member, member_dates in zip(series, series_dates):
            end = bisect_right(member_dates, selected_date)
            if end:
                ordinal, point = member[member_dates[end - 1]]
                references[ordinal] = point
        view = replace(dataset, manifest=manifest,
                       points=tuple(references[i] for i in sorted(references)))
        results.append(SelectedDateResult(
            selected_date, position_activity(view, stock_code, selected_date),
            relative_strength(view, stock_code, theme_id, selected_date,
                              benchmark_id=benchmark_id)))
    return tuple(results)
