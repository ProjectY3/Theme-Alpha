"""Pure observed-interval stock facts. No I/O, clock, provider or UI logic."""
import math
from dataclasses import replace

from .analytics_models import MetricFact, SourceLineage, StockMetrics, StockSnapshot
from .models import NormalizedDataset, StockHistoryPoint
from .validation import fail, iso_date, parse_manifest, safe_text
from .analytics_input import AnalyticsInput, validate_input, metadata_for, entities_of, cutoff_of, calendar_dates, truth_reasons

METHOD_VERSION = 'stock-metrics.v1'


def _finite(value):
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _history(dataset, code, as_of, metadata):
    """Validate only the relevant as-of prefix; no future value enters a metric."""
    if not isinstance(dataset.points, tuple) or len(dataset.points) > 100_000:
        fail('INVALID_DATASET')
    history = []
    previous_date = None
    for point in dataset.points:
        if not isinstance(point, StockHistoryPoint) or point.entity_id != code:
            continue
        day = iso_date(point.date)
        if day > as_of:
            continue
        if previous_date is not None and day <= previous_date:
            fail('INVALID_CHRONOLOGY')
        previous_date = day
        for key in ('open', 'high', 'low', 'close'):
            value = getattr(point, key)
            if not _finite(value) or value <= 0:
                fail('INVALID_NORMALIZED_POINT')
        for key in ('volume', 'amount', 'turnover_rate'):
            value = getattr(point, key)
            if value is not None and (not _finite(value) or value < 0):
                fail('INVALID_NORMALIZED_POINT')
        if not point.low <= min(point.open, point.close) <= max(point.open, point.close) <= point.high:
            fail('INVALID_NORMALIZED_POINT')
        if point.source_id != metadata.source_id or point.adjustment != metadata.adjustment:
            fail('INVALID_NORMALIZED_POINT')
        history.append(point)
    return tuple(history)


def _status(value, count, required, lineage, reasons=(), *, exact=True):
    completeness = 'EMPTY' if count == 0 else 'COMPLETE' if count >= required and exact else 'PARTIAL'
    lineage_reasons = truth_reasons(lineage.source_kind)
    if value is None:
        quality = 'NOT_CONNECTED'
    elif lineage.source_kind == 'SYNTHETIC':
        quality = 'PROTOTYPE'
    else:
        quality = 'REAL' if completeness == 'COMPLETE' else 'PARTIAL'
    if completeness == 'PARTIAL':
        reasons = reasons + ('PARTIAL_WINDOW',)
    return quality, completeness, lineage_reasons + reasons


def _fact(name, value, unit, window, required, lineage, reasons=(), *, exact=True):
    if value is not None and not _finite(value):
        value, reasons = None, reasons + ('NUMERIC_RANGE',)
    quality, completeness, reasons = _status(value, len(window), required, lineage, reasons, exact=exact)
    return MetricFact(name, value, unit, value is not None, quality, completeness,
                      len(window), required, window[0].date if window else None,
                      window[-1].date if window else None, reasons, lineage, METHOD_VERSION)


def stock_metrics(dataset: NormalizedDataset, code: str, as_of: str) -> StockMetrics:
    """Exact selected date only; absent selected observations never borrow stale values."""
    validate_input(dataset)
    metadata = metadata_for(dataset,code)
    safe_text(code, identifier=True)
    iso_date(as_of)
    if as_of > cutoff_of(dataset):
        fail('QUERY_BEYOND_DATASET')
    lineage = SourceLineage(metadata.dataset_id, metadata.source_id, metadata.source_name,
                            metadata.source_kind, metadata.as_of, metadata.updated_at,
                            metadata.source_updated_at, metadata.adjustment, metadata.adjustment_vintage)
    known = any(e.kind == 'STOCK' and e.code == code for e in (entities_of(dataset) if isinstance(dataset,AnalyticsInput) else metadata.entities))
    history = _history(dataset, code, as_of, metadata) if known else ()
    selected = history[-1] if history and history[-1].date == as_of else None
    reason = 'UNKNOWN_STOCK' if not known else 'NO_OBSERVATIONS' if not history else 'EXACT_DATE_MISSING'
    missing = () if selected is not None else (reason,)
    quality, completeness, reasons = _status(1 if selected is not None else None,
                                            int(selected is not None), 1, lineage, missing)
    snapshot = StockSnapshot(
        selected.date if selected else None,
        *(getattr(selected, key) if selected else None for key in ('open', 'high', 'low', 'close', 'volume', 'amount', 'turnover_rate')),
        'CNY', 'SHARES', 'CNY', 'PERCENT', selected is not None, quality, completeness,
        int(selected is not None), 1, selected.date if selected else None, selected.date if selected else None,
        reasons, lineage, METHOD_VERSION)
    returns = []
    sessions=calendar_dates(dataset,as_of)
    by_date={p.date:p for p in history}
    for intervals in (1, 5, 20, 60):
        required = intervals + 1
        window = history[-required:]
        value = None
        unavailable = missing or (('INSUFFICIENT_OBSERVATIONS',) if len(window) < required else ())
        endpoints=None
        if sessions is not None:
            days=sessions[-required:] if as_of in sessions else ()
            endpoints=(by_date.get(days[0]),by_date.get(days[-1])) if len(days)==required else None
            window=tuple(by_date[d] for d in days if d in by_date)
            unavailable=missing or (('EXACT_SESSION_ENDPOINT_MISSING',) if not endpoints or any(p is None for p in endpoints) else ())
        if selected is not None and (not unavailable if sessions is not None else len(window) == required):
            try:
                value = selected.close / (endpoints[0].close if endpoints else window[0].close) - 1
            except (ArithmeticError, OverflowError):
                unavailable = ('NUMERIC_RANGE',)
        fact=_fact(f'return_{intervals}', value, 'FRACTION', window, required,
                   lineage, unavailable, exact=selected is not None)
        if sessions is not None:
            if value is not None and len(window)<required:
                fact=replace(fact,reasons=fact.reasons+('INTERVENING_SESSION_GAPS',))
            fact=replace(fact,start_date=days[0] if days else None,end_date=days[-1] if days else None,
                         method_version='stock-metrics.v2-calendar')
        returns.append(fact)
    window = history[-60:]
    complete = selected is not None and len(window) == 60
    window_reason = missing or (() if complete else ('INSUFFICIENT_OBSERVATIONS',))
    high = _fact('high_60', max(p.high for p in window) if complete else None, 'CNY',
                 window, 60, lineage, window_reason, exact=selected is not None)
    low = _fact('low_60', min(p.low for p in window) if complete else None, 'CNY',
                window, 60, lineage, window_reason, exact=selected is not None)
    current = maximum = None
    drawdown_reason = missing or (('INSUFFICIENT_OBSERVATIONS',) if len(window) < 2 else ())
    if selected is not None and len(window) >= 2:
        peak = window[0].close
        maximum = 0.0
        for point in window:
            peak = max(peak, point.close)
            maximum = max(maximum, 1 - point.close / peak)
        current = 1 - selected.close / peak
    return StockMetrics(code, as_of, history[-1].date if history else None, snapshot, tuple(returns),
                         high, low,
                         _fact('current_drawdown', current, 'FRACTION', window, 60, lineage,
                               drawdown_reason, exact=selected is not None),
                         _fact('maximum_drawdown', maximum, 'FRACTION', window, 60, lineage,
                               drawdown_reason, exact=selected is not None), METHOD_VERSION)
