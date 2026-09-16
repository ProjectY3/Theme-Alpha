"""Pure stock-stock observations; no causal, supply-chain or daily-calendar claim."""
import math

from .analytics_models import (FactorContribution, RelationshipAggregate, RelationshipFactor, IndustryRelationshipFactors,
                               RelationshipFactors)
from .models import StockHistoryPoint
from .position_activity import amount_median_20, amount_ratio, prior_amount_window
from .relationship_metadata import parse_relationship_metadata
from .stock_metrics import stock_metrics
from .validation import fail, iso_date
from .analytics_input import AnalyticsInput, entities_of, calendar_dates, truth_reasons

METHOD_VERSION = 'relationship-factors.v2-prior20'
BUDGETS = (35, 30, 20, 15)


def _pearson(xs, ys):
    """Scale before centering; the 1e-12 span guard is numerical, not a signal."""
    if len(xs) != len(ys) or len(xs) < 2:
        return None, ('INSUFFICIENT_OBSERVATIONS',)
    vectors = []
    for values in (xs, ys):
        if any(type(v) not in (int, float) or not math.isfinite(v) for v in values):
            return None, ('NUMERIC_RANGE',)
        scale = max(1, max(abs(v) for v in values))
        scaled = tuple(v / scale for v in values)
        if max(scaled) - min(scaled) <= 1e-12:
            return None, ('NEGLIGIBLE_VARIATION',)
        mean = math.fsum(scaled) / len(scaled)
        vectors.append(tuple(v - mean for v in scaled))
    x, y = vectors
    xx = math.fsum(v * v for v in x)
    yy = math.fsum(v * v for v in y)
    r = math.fsum(a * b for a, b in zip(x, y)) / (math.sqrt(xx) * math.sqrt(yy))
    if not math.isfinite(r) or abs(r) > 1 + 1e-12:
        return None, ('NUMERIC_RANGE',)
    return min(1.0, max(-1.0, r)), ()


def _factor(name, value, source_kind, *, correlation=None, identities=(), required=40,
            target=60, reasons=(), method='', partial=False):
    count = len(identities)
    complete = 'EMPTY' if not count else 'COMPLETE' if count >= target else 'PARTIAL'
    quality = ('NOT_CONNECTED' if value is None else 'PROTOTYPE' if source_kind == 'SYNTHETIC'
               else 'PARTIAL' if partial or complete != 'COMPLETE' else 'REAL')
    truth = truth_reasons(source_kind)
    if complete == 'PARTIAL':
        reasons += ('PARTIAL_WINDOW',)
    return RelationshipFactor(name, BUDGETS['ABCD'.index(name)], value, correlation,
                               value is not None, quality, complete, count, required, target,
                               identities[0][0] if identities else None,
                               identities[-1][-1] if identities else None,
                               truth + reasons, method, 'FRACTION', identities)


def _correlation_factor(name, candidates, left, right, as_of, source_kind, method):
    chosen = []
    failure = ()
    skipped = set()
    # Paired identities are known BEFORE evaluating any arithmetic. Only examined
    # candidates can fail this selected window; unmatched/older errors cannot enter it.
    for identity in reversed(candidates):
        x, xr = left(identity)
        y, yr = right(identity)
        if 'NUMERIC_RANGE' in xr + yr:
            failure = ('NUMERIC_RANGE',)
            break
        if x is None or y is None:
            skipped.update(xr + yr)
            continue
        chosen.append((identity, x, y))
        if len(chosen) == 60:
            break
    chosen.reverse()
    identities = tuple(p[0] for p in chosen)
    reasons = failure
    if not identities or identities[-1][-1] != as_of:
        reasons += ('CURRENT_PAIR_MISSING',)
    if len(chosen) < 40:
        reasons += ('INSUFFICIENT_OBSERVATIONS',)
    if skipped:
        reasons += tuple(sorted(skipped))
    correlation = None
    if not failure and identities and identities[-1][-1] == as_of and len(chosen) >= 40:
        correlation, numeric_reason = _pearson(tuple(p[1] for p in chosen), tuple(p[2] for p in chosen))
        reasons += numeric_reason
    return _factor(name, max(0.0, correlation) if correlation is not None else None,
                   source_kind, correlation=correlation, identities=identities,
                   reasons=reasons, method=method)


def _aggregate(factors):
    coverage = sum(f.budget for f in factors if f.available)
    raw = math.fsum(f.value * f.budget / 100 for f in factors if f.available)
    eligible = factors[0].available and factors[1].available and factors[1].sample_count >= 40 and coverage >= 65
    score = raw / (coverage / 100) if eligible else None
    used = tuple(f for f in factors if f.available)
    quality = ('NOT_CONNECTED' if not eligible else 'PROTOTYPE' if any(f.quality == 'PROTOTYPE' for f in used)
               else 'PARTIAL' if any(f.quality == 'PARTIAL' for f in used) else 'REAL')
    reasons = () if eligible else ('A_AND_B_MINIMUM_COVERAGE_REQUIRED',)
    if eligible and quality != 'PROTOTYPE':
        reasons += (('PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION',) if any(
            'PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION' in f.reasons for f in used) else ('LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',))
    if quality == 'PROTOTYPE':
        reasons += ('SYNTHETIC_EXAMPLE',)
    contributions = tuple(FactorContribution(f.name, f.budget,
                         f.value * f.budget / 100 if f.available else 0.0,
                         f.value * f.budget / coverage if eligible and f.available else None) for f in factors)
    return RelationshipAggregate(raw, coverage, coverage / 100, score, quality, reasons, contributions)


def _synthetic_aggregate(values):
    """Internal formula fixture only. Production never accepts numeric D or weights."""
    if not isinstance(values, tuple) or len(values) != 4 or any(
            v is not None and (type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1) for v in values):
        fail('INVALID_SYNTHETIC_FACTOR')
    identities = tuple((str(i),) for i in range(60))
    return _aggregate(tuple(_factor(name, value, 'SYNTHETIC', identities=identities,
                                    method='synthetic-formula-only.v1') for name, value in zip('ABCD', values)))


def relationship_factors(dataset, stock_a, stock_b, as_of, *, metadata=None, session_calendar=None):
    """Two distinct declared stocks. Caller order retained; numeric results symmetric."""
    a_stock = stock_metrics(dataset, stock_a, as_of)
    stock_metrics(dataset, stock_b, as_of)
    known = {e.code for e in entities_of(dataset) if e.kind == 'STOCK'}
    if stock_a == stock_b or stock_a not in known or stock_b not in known:
        fail('DISTINCT_KNOWN_STOCKS_REQUIRED')
    histories = [tuple(p for p in dataset.points if isinstance(p, StockHistoryPoint)
                        and p.entity_id == code and p.date <= as_of) for code in (stock_a, stock_b)]
    calendar = None
    verified_days=calendar_dates(dataset,as_of)
    if verified_days is not None:
        if session_calendar is not None and tuple(session_calendar)!=verified_days:
            fail('CONFLICTING_SESSION_CALENDAR')
        session_calendar=verified_days
    if session_calendar is not None:
        if not isinstance(session_calendar, (tuple, list)) or len(session_calendar) > 100_000:
            fail('INVALID_SESSION_CALENDAR')
        days = tuple(iso_date(d) for d in session_calendar)
        if any(a >= b for a, b in zip(days, days[1:])):
            fail('INVALID_SESSION_CALENDAR')
        calendar = {d: i for i, d in enumerate(days)}
        if any(p.date not in calendar for history in histories for p in history):
            fail('INCOMPLETE_SESSION_CALENDAR')
    source_kind = a_stock.snapshot.lineage.source_kind
    if isinstance(dataset,AnalyticsInput) and metadata is not None:
        fail('PROVIDER_CLASSIFICATION_ENTRY')
    parsed = parse_relationship_metadata(metadata, dataset) if metadata is not None else None
    eligible = tuple(tuple(m for m in parsed.memberships if m.stock_code == code and m.source_date <= as_of
                           and m.effective_from <= as_of and (m.effective_to is None or as_of <= m.effective_to))
                     if parsed else () for code in (stock_a, stock_b))
    used_source_ids = {m.source_id for group in eligible for m in group}
    used_sources = tuple(s for s in parsed.sources if s.source_id in used_source_ids) if parsed else ()
    if isinstance(dataset,AnalyticsInput):
        eligible=tuple(tuple(m for s in dataset.classifications for m in s.memberships_at(as_of)
                             if m.stock_code==code) for code in (stock_a,stock_b))
        used_sources=tuple(s for s in dataset.classifications if any(m in eligible[0]+eligible[1] for m in s.memberships))
    a_kind = 'SYNTHETIC' if source_kind == 'SYNTHETIC' or any(
        (s.response.origin=='SYNTHETIC' if isinstance(dataset,AnalyticsInput) else s.source_kind=='SYNTHETIC') for s in used_sources) else source_kind
    sets = tuple({(m.classification,m.industry) if isinstance(dataset,AnalyticsInput) else m.theme_id for m in group} for group in eligible)
    a_value = len(sets[0] & sets[1]) / len(sets[0] | sets[1]) if all(sets) else None
    configured = any(m.specificity == 'LOW' for group in eligible for m in group)
    a_reasons = ('MEMBERSHIP_MISSING',) if a_value is None else ()
    if configured:
        a_reasons += ('CONFIGURED_LOW_SPECIFICITY',)
    industry=isinstance(dataset,AnalyticsInput)
    if industry and a_value is not None:a_reasons+=('COARSE_INDUSTRY_CLASSIFICATION','REQUESTED_DATE_SNAPSHOT_ONLY')
    a_factor = _factor('A', a_value, a_kind,
                       identities=tuple(sorted((min(m.source_date for m in group),) for group in eligible)) if all(sets) else (),
                       required=2, target=2, reasons=a_reasons,
                       method='industry-snapshot-jaccard.v1' if industry else 'theme-membership-jaccard.v1', partial=configured or industry)
    interval_maps = []
    activity_maps = []
    for history in histories:
        interval_maps.append({(p.date, q.date): (p.close, q.close) for p, q in zip(history, history[1:])
                              if calendar is None or calendar[q.date] - calendar[p.date] == 1})
        activity_maps.append({(p.date,): i for i, p in enumerate(history)})

    def returns(mapping):
        def calculate(identity):
            previous, current = mapping[identity]
            ratio = current / previous
            if not math.isfinite(ratio) or ratio == 0:
                return None, ('NUMERIC_RANGE',)
            return ratio - 1, ()
        return calculate

    def activities(mapping, history):
        def calculate(identity):
            i = mapping[identity]
            amounts = tuple(p.amount for p in prior_amount_window(history,i))
            baseline, reason = amount_median_20(amounts)
            if baseline is None or baseline == 0:
                return None, reason
            return amount_ratio(history[i].amount, baseline)
        return calculate

    b_method = ('official-calendar-adjacent-return-correlation.v2' if verified_days is not None else
                'matched-observed-interval-return-correlation.v1' if calendar is None
                else 'supplied-calendar-adjacent-return-correlation.v1')
    b_factor = _correlation_factor('B', sorted(interval_maps[0].keys() & interval_maps[1].keys()),
                                   returns(interval_maps[0]), returns(interval_maps[1]), as_of, source_kind, b_method)
    c_factor = _correlation_factor('C', sorted(activity_maps[0].keys() & activity_maps[1].keys()),
                                   activities(activity_maps[0], histories[0]), activities(activity_maps[1], histories[1]),
                                   as_of, source_kind, 'matched-prior20-amount-activity-correlation.v2')
    d_factor = _factor('D', None, source_kind, required=1, target=1,
                       reasons=('BUSINESS_SOURCE_AND_RULE_MISSING',), method='business-rule-unavailable.v1')
    aggregate = _aggregate((a_factor, b_factor, c_factor, d_factor))
    if isinstance(dataset,AnalyticsInput):used_sources=tuple(s.lineage for s in used_sources)
    # Keep dataclass instances (not recursively mutable asdict representations).
    result_type=IndustryRelationshipFactors if industry else RelationshipFactors
    return result_type(aggregate.raw_weighted, aggregate.coverage_percent, aggregate.coverage_fraction,
                                aggregate.normalized_score, aggregate.quality, aggregate.reasons, aggregate.contributions,
                                stock_a, stock_b, as_of, a_factor, b_factor, c_factor, d_factor,
                                session_calendar is not None, verified_days is not None, eligible[0], eligible[1], used_sources,
                                a_stock.snapshot.lineage, a_stock.snapshot.lineage.dataset_id, dataset.content_digest, METHOD_VERSION,
                                dataset.provenance if isinstance(dataset,AnalyticsInput) else ())
