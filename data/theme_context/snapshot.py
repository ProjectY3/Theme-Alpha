"""Deterministic update-time snapshots; never infer unreported event facts."""
import copy
import math
from datetime import timedelta
from .events import select_as_of
from .membership import validate_membership
from .models import canonical, digest, fields, hash_value, source_policy
from .price import VERSION, VERSION_V2
from .time import context_dates, day, timestamp

METHOD = 'theme-context.v1'
METHOD_V2 = 'theme-context.v2'
TIME_KEYS = {'researchAsOf', 'requestedMarketDataCutoff', 'marketDataAsOf'}
PRICE_KEYS = {'eligibleCount', 'availableCount', 'medianReturn20', 'outperformFraction', 'exclusions',
              'priceObservedDate', 'windowStart', 'adjustmentBasis', 'asOf', 'calculationVersion', 'source'}


def policy_digest(registry):
    if type(registry) is not dict or len(registry) > 32:
        raise ValueError('POLICY_INVALID')
    for key in registry:
        source_policy(key, registry)
    # Registry schema contains strings and arrays of strings only. UTF-8,
    # sorted object keys, no whitespace, ensure_ascii=False; no float ambiguity.
    return digest(registry)


def validate_price(price, membership, as_of):
    if type(price) is not dict or price.get('calculationVersion') not in (VERSION, VERSION_V2):
        raise ValueError('PRICE_CONTEXT')
    separated = price['calculationVersion'] == VERSION_V2
    fields(price, PRICE_KEYS | TIME_KEYS if separated else PRICE_KEYS)
    if price['asOf'] != as_of:
        raise ValueError('PRICE_CONTEXT')
    market_cutoff = as_of
    if separated:
        if price['researchAsOf'] != as_of or price['marketDataAsOf'] != price['priceObservedDate']:
            raise ValueError('PRICE_TIME_ALIAS')
        _, market_cutoff = context_dates(as_of, research_as_of=price['researchAsOf'],
                                         market_data_cutoff=price['requestedMarketDataCutoff'])
        # Persisted cutoff is required, unlike the optional function input.
        day(price['requestedMarketDataCutoff'])
    fields(price['source'], {'publicationRevision', 'publicationDigest'})
    hash_value(price['source']['publicationDigest'])
    if type(price['source']['publicationRevision']) is not int or price['source']['publicationRevision'] < 1:
        raise ValueError('PRICE_SOURCE')
    eligible = price['eligibleCount']; count = price['availableCount']
    if type(eligible) is not int or eligible != len(membership['members']) or type(count) is not int or not 0 <= count <= eligible:
        raise ValueError('PRICE_COUNTS')
    for name in ('medianReturn20', 'outperformFraction'):
        metric = price[name]
        context_keys = {'asOf', 'source', 'calculationVersion'} | (TIME_KEYS if separated else set())
        fields(metric, {'value', 'validCount'} | context_keys)
        if metric['validCount'] != count or type(metric['validCount']) is not int or any(metric[k] != price[k] for k in context_keys):
            raise ValueError('METRIC_CONTEXT')
        value = metric['value']
        if count == 0:
            if value is not None:
                raise ValueError('METRIC_MISSING')
        elif type(value) not in (float, int) or not math.isfinite(value) or (name == 'outperformFraction' and not 0 <= value <= 1) or (name == 'medianReturn20' and value <= -1):
            raise ValueError('METRIC_VALUE')
    exclusions = price['exclusions']
    reasons = {'NOT_PRESENT', 'CALENDAR_INCOMPLETE', 'ADJUSTMENT_INCOMPATIBLE', 'VINTAGE_NOT_KNOWN',
               'DUPLICATE_DATE', 'WINDOW_INCOMPLETE', 'SUSPENDED', 'QUALITY_INVALID', 'PRICE_INVALID'}
    if type(exclusions) is not list or len(exclusions) != eligible-count:
        raise ValueError('PRICE_EXCLUSIONS')
    codes = set()
    for exclusion in exclusions:
        fields(exclusion, {'code', 'reason'})
        if exclusion['code'] not in {m['code'] for m in membership['members']} or exclusion['code'] in codes or exclusion['reason'] not in reasons | {'BENCHMARK_'+r for r in reasons}:
            raise ValueError('PRICE_EXCLUSIONS')
        codes.add(exclusion['code'])
    if count:
        if not day(price['windowStart']) < day(price['priceObservedDate']) <= day(market_cutoff) or price['adjustmentBasis'] not in ('RAW', 'FORWARD'):
            raise ValueError('PRICE_WINDOW')
    elif any(price[k] is not None for k in ('windowStart', 'priceObservedDate', 'adjustmentBasis')):
        raise ValueError('PRICE_MISSING')


def build_snapshot(membership, price, records, source_registry, as_of, *, window=90, published_at, source_health=None):
    validate_membership(membership, as_of); validate_price(price, membership, as_of)
    separated = price['calculationVersion'] == VERSION_V2
    method = METHOD_V2 if separated else METHOD
    times = {key: price[key] for key in TIME_KEYS} if separated else {}
    health = dict(stale=False, updateFailed=False) if source_health is None else source_health
    fields(health, {'stale', 'updateFailed'})
    if any(type(value) is not bool for value in health.values()):
        raise ValueError('SOURCE_HEALTH')
    if type(window) is not int or window not in (30, 60, 90):
        raise ValueError('EVENT_WINDOW')
    published = timestamp(published_at)
    if published.date() < day(as_of):
        raise ValueError('PUBLICATION_BEFORE_AS_OF')
    policy = policy_digest(source_registry)
    lower = day(as_of)-timedelta(days=window-1)
    groups = select_as_of(records, as_of, source_registry=source_registry)
    chosen = []
    for group in groups:
        refs = [group['primary'], *group['supportingRefs']]
        refs = [r for r in refs if timestamp(r['knownAt']).date() >= lower and any(l['theme'] == membership['theme'] for l in r['themeLinks'])]
        if not refs:
            continue
        refs.sort(key=lambda r: (0 if r['sourceType'] == 'official' else 1, r['recordId']))
        chosen.append((group['eventKey'], refs))
    def rank(group):
        p = group[1][0]
        high = any(l['theme'] == membership['theme'] and l['relevance'] == 'HIGH' for l in p['themeLinks'])
        return (0 if p['sourceType'] == 'official' else 1, not high, -timestamp(p['knownAt']).timestamp(), p['recordId'])
    chosen.sort(key=rank)
    # Keep eligible ancestor rows required to validate immutable revision chains,
    # but never attach their replaced assertions as supporting facts.
    selected_ids = {r['recordId'] for _, refs in chosen[:3] for r in refs}
    by_id = {r['recordId']: r for r in records}
    pending = list(selected_ids)
    while pending:
        parent = by_id[pending.pop()].get('supersedes')
        if parent and parent not in selected_ids:
            selected_ids.add(parent); pending.append(parent)
    source_refs = sorted((by_id[k] for k in selected_ids), key=lambda r: r['recordId'])
    catalysts = []
    watch = []
    for key, refs in chosen[:3]:
        p = refs[0]
        fact = dict(eventKey=key, primaryRecordId=p['recordId'], supportingRecordIds=[r['recordId'] for r in refs[1:]],
                    summary=p['statements'][0]['fact'], statements=p['statements'], knownAt=p['knownAt'], eventDate=p['eventDate'],
                    asOf=as_of, calculationVersion=method, source=[r['recordId'] for r in refs])
        catalysts.append(fact)
        if p['eventDate'] is not None and day(p['eventDate']) > day(as_of):
            watch.append(dict(eventKey=key, eventDate=p['eventDate'], state='ANNOUNCED', asOf=as_of,
                              source=[p['recordId']], calculationVersion=method))
    available = price['availableCount']
    risks = []
    if available and available < price['eligibleCount']:
        risks.append(dict(kind='COVERAGE_LIMIT', availableCount=available, eligibleCount=price['eligibleCount'],
                          asOf=as_of, source=price['source'], calculationVersion=price['calculationVersion']))
    return copy.deepcopy(dict(schemaVersion=method, theme=dict(id=membership['theme'], name=membership['name']),
        requestedAsOf=as_of, snapshotAsOf=as_of, priceObservedDate=price['priceObservedDate'], publishedAt=published.isoformat(),
        sourceFreshness=dict(state='STALE' if health['stale'] or health['updateFailed'] else 'AS_OF', asOf=as_of, **health), status='PARTIAL' if available or catalysts else 'MISSING',
        membership=membership, priceParticipation=price, marketBehavior=None, catalysts=catalysts, risks=risks, watchNext=watch,
        coverage=dict(eligibleCount=price['eligibleCount'], availableCount=available, eventWindowDays=window,
                      eventWindowStart=lower.isoformat(), eventCount=len(catalysts), fundFlow='MISSING', themeIndex='MISSING',
                      news='PARTIAL' if catalysts else 'MISSING', membership='PARTIAL'),
        sourceRefs=source_refs, methodVersion=method, sourcePolicyDigest=policy, **times))


def validate_snapshot(value, membership, source_registry):
    try:
        # No missing-field inference across versions. Rebuild v1 exactly as v1;
        # v2 must carry all explicit dates and match its versioned price shape.
        versions = {METHOD: VERSION, METHOD_V2: VERSION_V2}
        if type(value) is not dict or value.get('schemaVersion') not in versions:
            raise ValueError('SNAPSHOT_SCHEMA')
        if value['priceParticipation']['calculationVersion'] != versions[value['schemaVersion']]:
            raise ValueError('SNAPSHOT_VERSION_MIX')
        if value['membership'] != membership or value['sourcePolicyDigest'] != policy_digest(source_registry):
            raise ValueError('SNAPSHOT_POLICY')
        rebuilt = build_snapshot(membership, value['priceParticipation'], value['sourceRefs'], source_registry,
                                 value['snapshotAsOf'], window=value['coverage']['eventWindowDays'], published_at=value['publishedAt'],
                                 source_health={k:value['sourceFreshness'][k] for k in ('stale', 'updateFailed')})
        if canonical(rebuilt) != canonical(value):
            raise ValueError('SNAPSHOT_SCHEMA')
    except (KeyError, TypeError, AttributeError, OverflowError, RecursionError):
        raise ValueError('SNAPSHOT_SCHEMA') from None
    return value
