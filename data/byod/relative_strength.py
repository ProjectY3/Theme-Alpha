"""Pure shared-date comparison of normalized stock close and index levels."""
import math

from .analytics_models import (ComparisonStatus, MetricFact, RelativePoint, RelativeStrength,
                               SourceLineage, StockOnlyPoint)
from .models import (MarketBenchmarkPoint, NormalizedDataset, StockHistoryPoint, ThemeHistoryPoint)
from .validation import fail, iso_date, parse_manifest, safe_text
from .analytics_input import (AnalyticsInput, validate_input, metadata_for, cutoff_of,
                              truth_reasons, calendar_dates)

METHOD_VERSION = 'relative-strength.v1'
CAVEAT = 'RESEARCH_INDEX_NOT_INVESTABLE_RETURN'


def _finite(value):
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _known(metadata, entity_id, kind):
    safe_text(entity_id, identifier=True)
    kinds = {entity.kind for entity in metadata.entities if entity.code == entity_id}
    if kinds and kind not in kinds:
        fail('WRONG_ENTITY_KIND')
    return kind in kinds


def _series(dataset, entity_id, kind, as_of, metadata):
    classes = {'STOCK': StockHistoryPoint, 'RESEARCH_THEME': ThemeHistoryPoint,
               'MARKET_BENCHMARK': MarketBenchmarkPoint}
    result = {}
    previous = None
    for point in dataset.points:
        if not isinstance(point, classes[kind]) or point.entity_id != entity_id:
            continue
        day = iso_date(point.date)
        if day > as_of:
            continue
        if previous is not None and day <= previous:
            fail('INVALID_CHRONOLOGY')
        previous = day
        value = point.close if kind == 'STOCK' else point.level
        if not _finite(value) or value <= 0 or point.source_id != metadata.source_id:
            fail('INVALID_NORMALIZED_POINT')
        if kind == 'STOCK' and point.adjustment != metadata.adjustment:
            fail('INVALID_NORMALIZED_POINT')
        result[day] = value
    return result


def _status(available, dates, required, lineage, as_of, reasons=()):
    stale = bool(dates and dates[-1] != as_of)
    completeness = 'EMPTY' if not dates else 'COMPLETE' if len(dates) >= required else 'PARTIAL'
    marker = truth_reasons(lineage.source_kind)
    if not available:
        quality = 'NOT_CONNECTED'
    elif lineage.source_kind == 'SYNTHETIC':
        quality = 'PROTOTYPE'
    else:
        quality = 'REAL' if completeness == 'COMPLETE' and not stale else 'PARTIAL'
    if completeness == 'PARTIAL':
        reasons += ('PARTIAL_WINDOW',)
    if stale:
        reasons += ('STALE_COMMON_DATE',)
    return ComparisonStatus(available, quality, completeness, len(dates), required,
                             dates[0] if dates else None, dates[-1] if dates else None,
                             stale, marker + (CAVEAT,) + reasons, lineage, METHOD_VERSION)


def _fact(name, value, unit, dates, required, lineage, as_of, reasons=()):
    if value is not None and not _finite(value):
        value, reasons = None, reasons + ('NUMERIC_RANGE',)
    status = _status(value is not None, dates, required, lineage, as_of, reasons)
    return MetricFact(name, value, unit, status.available, status.quality, status.window_completeness,
                      status.observed_count, required, status.start_date, status.end_date,
                      status.reasons, lineage, METHOD_VERSION)


def _rebased_points(dates, stock, theme, benchmark, use_benchmark):
    base = dates[0]
    points = []
    for day in dates:
        a = stock[day] / stock[base] * 100
        b = theme[day] / theme[base] * 100 if theme else None
        c = benchmark[day] / benchmark[base] * 100 if use_benchmark else None
        gap = a - b if b is not None else None
        benchmark_gap = a - c if c is not None else None
        if not all(_finite(value) for value in (a, b, gap) if value is not None) or (c is not None and not all(_finite(v) for v in (c, benchmark_gap))):
            return None
        points.append(RelativePoint(day, stock[day], theme[day] if theme else None, benchmark[day] if use_benchmark else None,
                                     a, b, c, gap, benchmark_gap))
    return tuple(points)


def relative_strength(dataset: NormalizedDataset, stock_code: str, theme_id: str,
                      as_of: str, *, benchmark_id: str | None = None) -> RelativeStrength:
    """Choose full-history intersection first, then truncate the chosen date basis."""
    validate_input(dataset)
    if not isinstance(dataset.points, tuple) or len(dataset.points) > 100_000:
        fail('INVALID_DATASET')
    metadata = metadata_for(dataset,stock_code)
    registry = dataset if isinstance(dataset,AnalyticsInput) else metadata
    iso_date(as_of)
    if as_of > cutoff_of(dataset):
        fail('QUERY_BEYOND_DATASET')
    stock_known = _known(registry, stock_code, 'STOCK')
    theme_known = _known(registry, theme_id, 'RESEARCH_THEME') if theme_id is not None else False
    benchmark_known = _known(registry, benchmark_id, 'MARKET_BENCHMARK') if benchmark_id is not None else False
    stock = _series(dataset, stock_code, 'STOCK', as_of, metadata) if stock_known else {}
    theme = _series(dataset, theme_id, 'RESEARCH_THEME', as_of, metadata_for(dataset,theme_id,'RESEARCH_THEME') if isinstance(dataset,AnalyticsInput) else metadata) if theme_known else {}
    benchmark = _series(dataset, benchmark_id, 'MARKET_BENCHMARK', as_of, metadata_for(dataset,benchmark_id,'MARKET_BENCHMARK') if isinstance(dataset,AnalyticsInput) else metadata) if benchmark_known else {}
    pair_dates = tuple(sorted(stock.keys() & theme.keys()))
    all_dates = tuple(sorted(stock.keys() & theme.keys() & benchmark.keys()))
    market_dates=tuple(sorted(stock.keys() & benchmark.keys()))
    market_only=not theme and len(market_dates)>=2
    use_benchmark = benchmark_id is not None and (len(all_dates) >= 2 or market_only)
    dates = (market_dates if market_only else all_dates if use_benchmark else pair_dates)[-60:]
    if not stock_known:
        pair_reason = ('UNKNOWN_STOCK',)
    elif not theme_known:
        pair_reason = ('UNKNOWN_THEME',)
    elif not stock:
        pair_reason = ('NO_STOCK_OBSERVATIONS',)
    elif not theme:
        pair_reason = ('NO_THEME_OBSERVATIONS',)
    elif len(dates) < 2:
        pair_reason = ('INSUFFICIENT_PAIR_INTERSECTION',)
    else:
        pair_reason = ()
    if benchmark_id is None:
        benchmark_reason = ('BENCHMARK_NOT_SELECTED',)
    elif not benchmark_known:
        benchmark_reason = ('UNKNOWN_BENCHMARK',)
    elif not benchmark:
        benchmark_reason = ('NO_BENCHMARK_OBSERVATIONS',)
    elif not use_benchmark:
        benchmark_reason = ('INSUFFICIENT_BENCHMARK_INTERSECTION',)
    else:
        benchmark_reason = ()
    lineage = SourceLineage(metadata.dataset_id, metadata.source_id, metadata.source_name,
                            metadata.source_kind, metadata.as_of, metadata.updated_at,
                            metadata.source_updated_at, metadata.adjustment, metadata.adjustment_vintage)
    points = ()
    if not pair_reason or market_only and stock_known:
        points = _rebased_points(dates, stock, theme, benchmark, use_benchmark)
        if points is None:
            points, pair_reason = (), ('NUMERIC_RANGE',)
            if use_benchmark:
                benchmark_reason = ('NUMERIC_RANGE',)
    available = bool(points)
    benchmark_available = available and use_benchmark
    pair_status = _status(available and not market_only, dates if not market_only else (), 60, lineage, as_of, pair_reason)
    benchmark_dates = dates if use_benchmark else all_dates[-60:]
    benchmark_status = _status(benchmark_available, benchmark_dates, 60, lineage, as_of, benchmark_reason)
    current_reason = pair_reason or (() if dates and dates[-1] == as_of else ('EXACT_COMMON_DATE_MISSING',))
    current_benchmark_reason = benchmark_reason or (() if dates and dates[-1]==as_of else ('EXACT_COMMON_DATE_MISSING',))
    current = points[-1] if points and dates[-1] == as_of else None
    gap = _fact('stock_theme_gap', current.stock_theme_gap if current else None, 'INDEX_POINTS',
                dates, 60, lineage, as_of, current_reason)
    benchmark_gap = _fact('stock_benchmark_gap', current.stock_benchmark_gap if current and benchmark_available else None,
                          'INDEX_POINTS', benchmark_dates, 60, lineage, as_of, current_benchmark_reason)
    endpoints = dates[-21:]
    sessions=calendar_dates(dataset,as_of)
    if sessions is not None:
        endpoints=sessions[-21:] if as_of in sessions else ()
    changes = []
    for name, comparator, usable, reason in [('theme_change_20', theme, available and not market_only, current_reason),
                                             ('benchmark_change_20', benchmark, benchmark_available, current_benchmark_reason)]:
        value = None
        if not reason and usable and len(endpoints) == 21:
            start, end = endpoints[0], endpoints[-1]
            if all(d in stock and d in comparator for d in (start,end)):
                value = (stock[end] / stock[start] - 1) - (comparator[end] / comparator[start] - 1)
            else:reason=('EXACT_SESSION_ENDPOINT_MISSING',)
        elif not reason:
            reason = ('INSUFFICIENT_OBSERVATIONS',)
        fact_dates = endpoints if name == 'theme_change_20' or use_benchmark else benchmark_dates[-21:]
        changes.append(_fact(name, value, 'FRACTION_CHANGE_DIFFERENCE', fact_dates, 21, lineage, as_of, reason))
    basis = 'STOCK_MARKET_COMMON_V2' if market_only else 'ALL_THREE_COMMON_V1' if use_benchmark else 'PAIR_COMMON_V1' if len(dates) >= 2 else 'STOCK_ONLY_V1'
    fallback = tuple(StockOnlyPoint(day, stock[day], metadata.source_id) for day in sorted(stock)[-60:]) if not available else ()
    return RelativeStrength(stock_code, theme_id, benchmark_id, as_of, basis, dates,
                             dates[0] if available else None, dates[-1] if dates else None,
                             bool(dates and dates[-1] != as_of), points, fallback, pair_status,
                             benchmark_status, gap, benchmark_gap, changes[0], changes[1],
                             dataset.content_digest, METHOD_VERSION,
                             dataset.provenance if isinstance(dataset,AnalyticsInput) else ())
