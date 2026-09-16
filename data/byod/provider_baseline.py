"""Small read-only pre-event gate over the documented offline checkpoint.

Does not copy, restore, initialize, repair or start anything. Snapshot custody and
the completeness of the operator's declared authority inventory remain external.
"""
from dataclasses import asdict
import hashlib
from pathlib import Path
import time

from .provider_publication import canonical, config_value, digest, strict_json
from .provider_run_store import PublicationRunStore
from .provider_update_task import _safe_path
from .validation import fail
from .provider_config import require_writer


def file_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def records(generation):
    prices={}; provenance={}; references={}
    for entity in generation.entities:
        basis=entity.segments[0].manifest.adjustment
        for point in entity.points:
            key=canonical([entity.symbol,point.date,'daily',basis])
            if key in prices:fail('BASELINE_DUPLICATE_KEY')
            prices[key]=digest({name:getattr(point,name,None) for name in
                ('open','high','low','close','level','volume','amount','turnover_rate')})
        provenance[entity.symbol]=digest([asdict(s.source_receipt) for s in entity.segments])
    for ref in generation.references:
        key=canonical([ref.source_id,ref.response.kind,ref.response.requested_date])
        if key in references:fail('BASELINE_DUPLICATE_REFERENCE')
        references[key]=digest(asdict(ref))
    return dict(count=len(prices),prices=dict(sorted(prices.items())),references=dict(sorted(references.items())),
                provenance=dict(sorted(provenance.items())))


def compare(before, after):
    left=before['prices'];right=after['prices'];common=left.keys() & right.keys()
    return dict(added=len(right.keys()-left.keys()),modified=sum(left[k]!=right[k] for k in common),
                deleted=len(left.keys()-right.keys()),unchanged=sum(left[k]==right[k] for k in common))


def _checkpoint(root, trusted_digest):
    root=_safe_path(root,directory=True)
    manifest=strict_json((root/'manifest.json').read_text(encoding='utf8'))
    if digest(manifest)!=trusted_digest or not manifest.get('files') or not manifest.get('source_id'):
        fail('BASELINE_CHECKPOINT')
    for relative,expected in manifest['files'].items():
        path=_safe_path(root/relative)
        if root not in path.parents or path.stat().st_size!=expected['bytes'] or file_hash(path)!=expected['sha256']:
            fail('BASELINE_CHECKPOINT')
    observed={p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}
    if observed!=set(manifest['files'])|{'manifest.json'}:fail('BASELINE_CHECKPOINT')
    return manifest


def prepare(config, checkpoint_root, checkpoint_digest, source_files, event, *, clock=time.time):
    require_writer(config)
    manifest=_checkpoint(checkpoint_root,checkpoint_digest)
    if not source_files or not event:fail('BASELINE_IDENTITY')
    sources={str(Path(p).resolve()):file_hash(_safe_path(p,denied_root=True)) for p in source_files}
    owner=PublicationRunStore(config,clock=clock)
    if any(owner.path.with_name(owner.path.name+s).exists() for s in ('-wal','-shm','-journal')):
        fail('BASELINE_SIDECAR')
    with owner._connection(False,management=True) as (state,now):
        if state['active'] is not None:fail('BASELINE_ACTIVE_WRITER')
        publication=owner._snapshot(state,now).publication
        if publication is None:fail('BASELINE_PUBLICATION_REQUIRED')
    if manifest['source_roots'][0]!=str(config.data_root) or file_hash(owner.path)!=manifest['files']['store/provider-state.db']['sha256']:
        fail('BASELINE_CURRENT_STORE_CHANGED')
    from .provider_budget import CallBudget
    budget=CallBudget(config.budget).summary()
    return dict(schema='provider-baseline.v1',event=event,config_digest=digest(config_value(config)),
        source=sources,checkpoint_root=str(Path(checkpoint_root)),checkpoint_digest=checkpoint_digest,
        store_sha256=file_hash(owner.path),publication_digest=publication.digest,
        records=records(publication.generation),budget_seal=budget['seal'],
        latest_date=max(p.date for e in publication.generation.entities for p in e.points))


def validate(config, binding, event, *, pre_event=False, clock=time.time):
    require_writer(config)
    if type(binding) is not dict or set(binding)!={'path','sha256'}:fail('BASELINE_REQUIRED')
    path=_safe_path(binding['path'])
    if file_hash(path)!=binding['sha256']:fail('BASELINE_CHANGED')
    record=strict_json(path.read_text(encoding='utf8'))
    if (record.get('schema')!='provider-baseline.v1' or record.get('event')!=event
            or record.get('config_digest')!=digest(config_value(config)) or not record.get('source')):
        fail('BASELINE_IDENTITY')
    for source,expected in record['source'].items():
        if file_hash(_safe_path(source,denied_root=True))!=expected:fail('BASELINE_SOURCE_CHANGED')
    _checkpoint(record['checkpoint_root'],record['checkpoint_digest'])
    if pre_event:
        current=prepare(config,record['checkpoint_root'],record['checkpoint_digest'],record['source'],event,clock=clock)
        if current!=record:fail('BASELINE_STALE')
    return record
