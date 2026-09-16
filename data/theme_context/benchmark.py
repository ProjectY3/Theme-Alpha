"""Optional B1 companion, derived offline from validated private provider inputs.

No acquisition, persistence or request-time arithmetic. Original snapshots are
validated and preserved; a mismatched provider projection cannot annotate them.
"""
import hashlib
import json

from .price import from_publication as price_from_publication, _window
from .snapshot import validate_snapshot
from .time import research_cutoff


def from_publication(publication, config, snapshot_bytes, membership, registry):
    from ..byod.analytics_input import projection_generation
    from ..byod.provider_publication import config_for

    if type(snapshot_bytes) is not bytes or len(snapshot_bytes) > 262144:
        raise ValueError('SNAPSHOT_BYTES')
    def unique(pairs):
        out = {}
        for key, value in pairs:
            if key in out:
                raise ValueError('DUPLICATE_KEY')
            out[key] = value
        return out
    value = json.loads(snapshot_bytes.decode('utf-8'), object_pairs_hook=unique)
    validate_snapshot(value, membership, registry)
    if value['schemaVersion'] != 'theme-context.v2':
        raise ValueError('EXPLICIT_TIME_REQUIRED')
    price = value['priceParticipation']
    expected = price_from_publication(publication, config, membership,
                                      research_as_of=value['researchAsOf'],
                                      market_data_cutoff=value['requestedMarketDataCutoff'])
    if price != expected or not price['availableCount']:
        raise ValueError('PROJECTION_SNAPSHOT_MISMATCH')
    with projection_generation(publication.generation, policy=config_for(publication.descriptor, config).policy) as bundle:
        benchmarks = [entry for entry in bundle.series if entry.segments[-1].manifest.entities[0].kind == 'MARKET_BENCHMARK']
        if len(benchmarks) != 1 or bundle.calendar is None:
            raise ValueError('AMBIGUOUS_BENCHMARK')
        entry = benchmarks[0]
        manifest = entry.segments[-1].manifest
        entity = manifest.entities[0]
        dates = [d for d in bundle.calendar.trading_dates if d <= value['requestedMarketDataCutoff']][-21:]
        if len(dates) != 21 or dates[0] != price['windowStart'] or dates[-1] != price['marketDataAsOf']:
            raise ValueError('BENCHMARK_WINDOW')
        result, reason = _window(dict(adjustment=manifest.adjustment, vintage=manifest.adjustment_vintage,
                                     points=[dict(date=p.date, close=getattr(p,'close',getattr(p,'level',None)),
                                                  valid=True,suspended=False) for p in entry.points]),
                                 dates, research_cutoff(value['researchAsOf']))
        if reason is not None:
            raise ValueError('BENCHMARK_UNAVAILABLE')
        benchmark = dict(code=entity.code,name=entity.name,return20=result,adjustment=manifest.adjustment,
                         vintage=manifest.adjustment_vintage if manifest.adjustment=='FORWARD' else None)
    return dict(schemaVersion='theme-context-benchmark.v1', snapshotDigest=hashlib.sha256(snapshot_bytes).hexdigest(),
                theme=membership['theme'],membershipDigest=membership['digest'],membershipRevision=membership['revisionDate'],
                publicationDigest=publication.digest,publicationRevision=publication.revision,
                researchAsOf=value['researchAsOf'],marketDataCutoff=value['requestedMarketDataCutoff'],
                marketDataAsOf=price['marketDataAsOf'],windowStart=price['windowStart'],
                calculationVersion=price['calculationVersion'],benchmark=benchmark)
