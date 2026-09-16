"""Explicit update CLI, inert on import; no acquisition or provider writes."""
import argparse
import sys
from pathlib import Path
from .membership import load_membership, strict_json
from .price import from_publication
from .publication import publish_snapshot
from .snapshot import build_snapshot
from .store import EventStore
from .time import context_dates, day


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] == 'ingest':
        return ingest_main(argv[1:])
    parser = argparse.ArgumentParser(description='Publish a bounded Theme Context snapshot from existing inputs')
    for flag in ('context-root', 'source-policy', 'membership', 'membership-revision', 'provider-config', 'events', 'published-at'):
        parser.add_argument('--'+flag, required=True)
    for flag in ('as-of', 'research-as-of', 'market-data-cutoff'):
        parser.add_argument('--'+flag, action='append')
    parser.add_argument('--theme', required=True, choices=('AI', 'semiconductor', 'medical', 'robotics'))
    parser.add_argument('--window', type=int, choices=(30, 60, 90), default=90)
    parser.add_argument('--source-ledger')
    parser.add_argument('--source-descriptors')
    args = parser.parse_args(argv)
    def one_date(values):
        if values is None:
            return None
        for value in values:
            day(value)
        if len(set(values)) != 1:
            raise ValueError('DATE_ARGUMENT_CONFLICT')
        return values[0]
    try:
        legacy = one_date(args.as_of)
        research = one_date(args.research_as_of)
        market = one_date(args.market_data_cutoff)
        research_date, market_cutoff = context_dates(legacy, research_as_of=research, market_data_cutoff=market)
    except ValueError:
        parser.error('CONTEXT_TIME_INPUT')
    separated = research is not None or market is not None
    # Only the explicit command imports provider read owners. No initialization,
    # status, collector, fallback or prepare call is available here.
    from ..byod.provider_config import load_config
    from ..byod.provider_run_store import PublicationRunStore
    from ..byod._read_validation import request_scope

    @request_scope
    def execute():
        root = Path(args.context_root)
        if separated and (not root.is_absolute() or root.exists()):
            raise ValueError('CONTEXT_NEW_ROOT_REQUIRED')
        with Path(args.source_policy).open('rb') as stream:
            policy_bytes = stream.read(262145)
        if len(policy_bytes) > 262144:
            raise ValueError('POLICY_LIMIT')
        registry = strict_json(policy_bytes)
        with Path(args.membership).open('rb') as stream:
            member_bytes = stream.read(262145)
        member = load_membership(member_bytes, args.theme, args.membership_revision)
        config = load_config(Path(args.provider_config))
        if not config.serving_only:
            raise ValueError('SERVING_CONFIG_REQUIRED')
        snapshot = PublicationRunStore(config).read()
        if snapshot.publication is None:
            raise ValueError('PUBLICATION_MISSING')
        dates = dict(research_as_of=research_date, market_data_cutoff=market_cutoff) if separated else dict(as_of=research_date)
        price = from_publication(snapshot.publication, config, member, **dates)
        events = EventStore(Path(args.events), source_registry=registry, readonly=True).read()
        health = dict(stale=snapshot.stale, updateFailed=snapshot.update_failed)
        # The approved official-source stream must retain its durable failed /
        # incomplete collection health. Import is inert; this path never fetches.
        source_health=collection_health(registry,args.source_ledger,args.source_descriptors,records=events)
        health={k:health[k] or source_health[k] for k in health}
        value = build_snapshot(member, price, events, registry, research_date, window=args.window, published_at=args.published_at,
                               source_health=health)
        return publish_snapshot(root, value, membership=member, source_registry=registry, require_new_root=separated)
    try:
        print(execute())
    except Exception:
        parser.exit(1, 'CONTEXT_UPDATE_FAILED\n')


def collection_health(registry, ledger_path, descriptor_path, *, records=None):
    """Read-only collection provenance, required even when every event failed."""
    from .sources import ROBOTS, RequestLedger, source_registry
    required=any(origin+'/robots.txt' in ROBOTS for s in registry.values() for origin in s['origins'])
    if bool(ledger_path)!=bool(descriptor_path) or required and not ledger_path:
        raise ValueError('SOURCE_HEALTH_REQUIRED')
    if not ledger_path:return dict(stale=False,updateFailed=False)
    with Path(descriptor_path).open('rb') as stream:
        encoded=stream.read(262145)
    if len(encoded)>262144:raise ValueError('SOURCE_PLAN_LIMIT')
    descriptors=strict_json(encoded)
    if source_registry(descriptors)!=registry:raise ValueError('SOURCE_POLICY_MISMATCH')
    return RequestLedger(Path(ledger_path),descriptors).health(records=records)


def ingest_main(argv):
    """Separate explicit acquisition action; never reached by snapshot readers."""
    from .sources import RequestLedger, collect, source_registry, validate_descriptors
    from .models import canonical
    parser = argparse.ArgumentParser(description='Ingest only the reviewed two-source plan; existing ledger and metadata store required')
    for flag in ('descriptors', 'ledger', 'events'):
        parser.add_argument('--'+flag, required=True)
    args = parser.parse_args(argv)
    try:
        with Path(args.descriptors).open('rb') as stream:
            encoded = stream.read(262145)
        if len(encoded)>262144:raise ValueError('SOURCE_PLAN_LIMIT')
        descriptors=validate_descriptors(strict_json(encoded))
        registry=source_registry(descriptors)
        ledger=RequestLedger(Path(args.ledger),descriptors)
        store=EventStore(Path(args.events),source_registry=registry)
        # Verify existing authorities before any reserve or network attempt.
        ledger.read();store.read()
        result=collect(descriptors,ledger)
        counts=store.ingest(result['events'])
        ledger.mark_ingested(store.read())
        print(canonical(dict(**counts,outcomes=result['outcomes'],requests=len(ledger.read()))))
    except Exception:
        parser.exit(1,'CONTEXT_INGEST_FAILED\n')


if __name__ == '__main__':
    main()
