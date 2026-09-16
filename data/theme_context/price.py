"""Update-time common-calendar cross-section, no acquisition or persistence."""
import math
import statistics
from .membership import validate_membership
from .models import fields, hash_value
from .time import context_dates, day, timestamp, research_cutoff

VERSION = 'theme-cross-section.v1'
VERSION_V2 = 'theme-cross-section.v2'


def _window(series, expected, cutoff):
    if series is None:
        return None, 'NOT_PRESENT'
    if series['adjustment'] not in ('RAW', 'FORWARD'):
        return None, 'ADJUSTMENT_INCOMPATIBLE'
    if series['adjustment'] == 'FORWARD' and timestamp(series['vintage']) > cutoff:
        return None, 'VINTAGE_NOT_KNOWN'
    rows = {}
    for p in series['points']:
        if p['date'] not in expected:
            continue
        if p['date'] in rows:
            return None, 'DUPLICATE_DATE'
        rows[p['date']] = p
    if set(rows) != set(expected):
        return None, 'WINDOW_INCOMPLETE'
    for p in rows.values():
        if p['suspended'] is not False:
            return None, 'SUSPENDED'
        if p['valid'] is not True:
            return None, 'QUALITY_INVALID'
        if type(p['close']) not in (int, float) or not math.isfinite(p['close']) or p['close'] <= 0:
            return None, 'PRICE_INVALID'
    value = rows[expected[-1]]['close'] / rows[expected[0]]['close'] - 1
    return (value, None) if math.isfinite(value) else (None, 'PRICE_INVALID')


def calculate(membership, calendar, series, benchmark, as_of=None, *, publication_revision, publication_digest,
              research_as_of=None, market_data_cutoff=None):
    separated = research_as_of is not None or market_data_cutoff is not None
    as_of, market_cutoff = context_dates(as_of, research_as_of=research_as_of, market_data_cutoff=market_data_cutoff)
    validate_membership(membership, as_of); cutoff = research_cutoff(as_of); hash_value(publication_digest)
    if type(publication_revision) is not int or publication_revision < 1:
        raise ValueError('PUBLICATION_REVISION')
    if type(calendar) is not list or len(calendar) > 10000 or type(series) is not list or len(series) > 128:
        raise ValueError('PRICE_INPUT_LIMIT')
    dates = [d for d in calendar if day(d) <= day(market_cutoff)]
    if len(set(dates)) != len(dates) or dates != sorted(dates):
        raise ValueError('CALENDAR_INVALID')
    by_code = {}
    for s in series + ([] if benchmark is None else [benchmark]):
        fields(s, {'code', 'adjustment', 'vintage', 'source', 'points'})
        if type(s['points']) is not list or len(s['points']) > 10000:
            raise ValueError('PRICE_INPUT_LIMIT')
        timestamp(s['vintage'])
        for p in s['points']:
            fields(p, {'date', 'close', 'valid', 'suspended'}); day(p['date'])
        if s in series:
            if s['code'] in by_code:
                raise ValueError('DUPLICATE_SERIES')
            by_code[s['code']] = s
    expected = dates[-21:]
    context = dict(asOf=as_of, calculationVersion=VERSION_V2 if separated else VERSION,
                   source=dict(publicationRevision=publication_revision, publicationDigest=publication_digest))
    excluded = []
    returns = []
    bases = set()
    benchmark_return, bench_reason = _window(benchmark, expected, cutoff) if len(expected) == 21 else (None, 'CALENDAR_INCOMPLETE')
    for member in membership['members']:
        own = by_code.get(member['code'])
        value, reason = _window(own, expected, cutoff) if len(expected) == 21 else (None, 'CALENDAR_INCOMPLETE')
        if reason is None and bench_reason is not None:
            reason = 'BENCHMARK_' + bench_reason
        if reason is not None:
            excluded.append(dict(code=member['code'], reason=reason))
        else:
            returns.append(value); bases.add(own['adjustment'])
    # A cross-section cannot silently mix different member adjustment bases.
    if len(bases) > 1:
        returns = []
        excluded = [dict(code=m['code'], reason='ADJUSTMENT_INCOMPATIBLE') for m in membership['members']]
    count = len(returns)
    if separated:
        context.update(researchAsOf=as_of, requestedMarketDataCutoff=market_cutoff,
                       marketDataAsOf=expected[-1] if count else None)
    metric = lambda value: dict(value=value, validCount=count, **context)
    return dict(eligibleCount=len(membership['members']), availableCount=count,
                medianReturn20=metric(statistics.median(returns) if returns else None),
                outperformFraction=metric(sum(r > benchmark_return for r in returns)/count if count else None),
                exclusions=excluded, priceObservedDate=expected[-1] if count else None,
                windowStart=expected[0] if count else None, adjustmentBasis=next(iter(bases)) if count else None, **context)


def from_publication(publication, config, membership, as_of=None, *, research_as_of=None, market_data_cutoff=None):
    """Accept only the real validated provider projection; no store writes."""
    # Reject conflicting/future requested dates before touching the projection.
    context_dates(as_of, research_as_of=research_as_of, market_data_cutoff=market_data_cutoff)
    from ..byod.analytics_input import projection_generation
    from ..byod.provider_publication import config_for
    projection_config = config_for(publication.descriptor, config)
    with projection_generation(publication.generation, policy=projection_config.policy) as bundle:
        series = []
        benchmark = None
        for entry in bundle.series:
            manifest = entry.segments[-1].manifest
            entity = manifest.entities[0]
            rows = []
            for p in entry.points:
                rows.append(dict(date=p.date, close=getattr(p, 'close', getattr(p, 'level', None)),
                                 valid=True, suspended=False))
            # Receipt exclusions (including suspended trading) never become a
            # fabricated valid observation; missing normalized dates fail window.
            item = dict(code=entity.code, adjustment=manifest.adjustment,
                        vintage=manifest.adjustment_vintage, source=manifest.source_id, points=rows)
            if entity.kind == 'MARKET_BENCHMARK':
                if benchmark is not None:
                    raise ValueError('AMBIGUOUS_BENCHMARK')
                benchmark = item
            elif entity.kind == 'STOCK':
                series.append(item)
        calendar = list(bundle.calendar.trading_dates) if bundle.calendar else []
        return calculate(membership, calendar, series, benchmark, as_of,
                         publication_revision=publication.revision, publication_digest=publication.digest,
                         research_as_of=research_as_of, market_data_cutoff=market_data_cutoff)
