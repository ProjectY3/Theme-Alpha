"""Explicit bounded collection; import/status/page reads never acquire."""
from dataclasses import asdict,replace
from datetime import date,datetime,timedelta,timezone
import time

from .baostock_adapter import BaoStockAdapter,policy_value
from .provider_store import EntityHealth,EntitySnapshot,ProviderGenerationStore,make_generation,price_digest
from .provider_references import normalize_reference
from .validation import ByodError,fail
from .provider_config import require_writer


class CollectionError(Exception):
    def __init__(self,reason,retryable=False):
        self.reason=reason if reason in ('CONNECT','SOCKET_TIMEOUT','WORKER_TIMEOUT','SDK_ERROR','SDK_IMPORT','WORKER_OUTPUT','PAGE_LIMIT',
            'BUDGET_REQUIRED','BUDGET_EXHAUSTED','BUDGET_REQUEST_EXHAUSTED') else 'COLLECTION_FAILURE'
        self.retryable=retryable is True
        super().__init__(self.reason)


def now(): return datetime.now(timezone.utc).isoformat()


class Collector:
    def __init__(self,config,*,transport=None,sleep=time.sleep):
        self.config=config; self.transport=transport; self.sleep=sleep

    def store(self): return ProviderGenerationStore(self.config)

    def status(self):
        require_writer(self.config)
        if not self.config.policy.display_enabled or self.config.policy.restricted or self.config.policy.rights_status=='RESTRICTED':
            return {'state':'DISABLED','rights_status':self.config.policy.rights_status,'generation_id':None}
        snapshot=self.store().read()
        if snapshot is None: return {'state':'NOT_CONNECTED','generation_id':None,'rights_status':self.config.policy.rights_status}
        return {'state':snapshot.state,'generation_id':snapshot.generation_id,'price_version':snapshot.price_version,
                'complete':snapshot.complete,'rights_status':self.config.policy.rights_status,
                'entities':[asdict(h) for h in snapshot.health]}

    def run(self,mode,*,rebuild=False):
        require_writer(self.config)
        if mode not in ('init','update') or type(rebuild) is not bool or rebuild and mode!='init': fail('COLLECTION_MODE')
        policy_value(self.config.policy)
        if self.transport is None:
            from .provider_worker import acquire
            transport=acquire
        else: transport=self.transport
        store=self.store(); sessions=0; changed=False
        with store.writer() as con:
            old=store.from_connection(con,rebuild=rebuild)
            entries={e.symbol:e for e in old.entities}; health={h.symbol:h for h in old.health}
            for symbol in self.config.symbols:
                prior=entries.get(symbol.symbol); previous_health=health.get(symbol.symbol)
                if mode=='init' and not rebuild and prior and previous_health and not previous_health.failure:
                    continue
                start=self.config.start_date
                adjustment='RAW' if symbol.kind=='MARKET_BENCHMARK' else self.config.adjustment
                if mode=='update' and prior and adjustment=='RAW':
                    cutoff=prior.segments[-1].source_receipt.source_data_cutoff
                    start=max(start,(date.fromisoformat(cutoff)-timedelta(days=self.config.lookback_days)).isoformat())
                    if self.config.end_date<cutoff: fail('INCREMENT_BEFORE_CUTOFF')
                job={**asdict(symbol),'start':start,'end':self.config.end_date,
                     'adjustment':adjustment,
                     'adjustment_vintage':self.config.adjustment_vintage,
                     'socket_timeout_seconds':self.config.socket_timeout_seconds,
                     'worker_timeout_seconds':self.config.worker_timeout_seconds,
                     'max_rows':self.config.max_rows,'max_bytes':self.config.max_bytes}
                failure=None; dataset=None; attempted=now(); changed=True
                for attempt in range(self.config.max_attempts):
                    if sessions>=self.config.max_sessions: failure='SESSION_BUDGET'; break
                    if sessions: self.sleep(self.config.min_interval_seconds)
                    sessions+=1
                    try:
                        raw=transport(job)
                        dataset=BaoStockAdapter().convert(raw,dataset_id='provider-'+symbol.symbol,source_id='baostock',policy=self.config.policy)
                        r=dataset.source_receipt.response
                        if (r.requested_symbol!=symbol.symbol or r.entity.name!=symbol.name or r.entity.kind!=symbol.kind
                                or r.requested_start!=start or r.requested_end!=self.config.end_date
                                or r.adjustment!=adjustment or r.adjustment_vintage!=self.config.adjustment_vintage): fail('COLLECTION_RECEIPT_MISMATCH')
                        failure=None; break
                    except CollectionError as exc:
                        failure=exc.reason
                        if not exc.retryable: break
                        if attempt+1<self.config.max_attempts: self.sleep(self.config.retry_backoff_seconds)
                    except ByodError:
                        failure='RESPONSE_VALIDATION'; break
                if dataset is not None and failure is None:
                    segments=() if mode=='init' or adjustment=='FORWARD' else (prior.segments if prior else ())
                    # A fully replaced earlier window need not accumulate indefinitely.
                    segments=tuple(s for s in segments if not (start<=s.source_receipt.response.requested_start
                                      and self.config.end_date>=s.source_receipt.response.requested_end))+(dataset,)
                    if len(segments)>64: failure='SEGMENT_LIMIT'
                    else:
                        entry=EntitySnapshot(symbol.symbol,prior.version if prior else 1,'',segments)
                        digest=price_digest(entry,self.config)
                        version=prior.version+(digest!=prior.price_digest) if prior else 1
                        entries[symbol.symbol]=replace(entry,version=version,price_digest=digest)
                        health[symbol.symbol]=EntityHealth(symbol.symbol,attempted,now(),
                                  dataset.source_receipt.source_data_cutoff,r.fetched_at,None,False)
                if failure is not None:
                    health[symbol.symbol]=EntityHealth(symbol.symbol,attempted,
                        previous_health.last_success if previous_health else None,
                        previous_health.cutoff if previous_health else None,
                        previous_health.fetched_at if previous_health else None,failure,True)
            references={r.source_id:r for r in old.references}
            reference_health={h.symbol:h for h in old.reference_health}
            for request in self.config.references:
                key=request.reference_id; prior=references.get(key); previous=reference_health.get(key)
                if mode=='init' and not rebuild and prior and previous and not previous.failure: continue
                changed=True; attempted=now(); failure=None; snapshot=None
                job=dict(reference_kind=request.kind,symbol=request.symbol,name=request.name,date=request.date,
                    start=self.config.start_date,end=self.config.end_date,
                    socket_timeout_seconds=self.config.socket_timeout_seconds,worker_timeout_seconds=self.config.worker_timeout_seconds,
                    max_rows=min(self.config.max_rows,1000),max_bytes=self.config.max_bytes)
                for attempt in range(self.config.max_attempts):
                    if sessions>=self.config.max_sessions: failure='SESSION_BUDGET'; break
                    if sessions: self.sleep(self.config.min_interval_seconds)
                    sessions+=1
                    try:
                        snapshot=normalize_reference(transport(job),source_id=key,policy=self.config.policy)
                        r=snapshot.response
                        if (r.kind,r.requested_symbol,r.received_name,r.requested_date,r.requested_start,r.requested_end)!=(request.kind,request.symbol,request.name,request.date,job['start'],job['end']): fail('REFERENCE_REQUEST_MISMATCH')
                        failure=None; break
                    except CollectionError as exc:
                        failure=exc.reason
                        if not exc.retryable: break
                        if attempt+1<self.config.max_attempts: self.sleep(self.config.retry_backoff_seconds)
                    except ByodError:
                        failure='RESPONSE_VALIDATION'; break
                if snapshot is not None and failure is None:
                    references[key]=snapshot
                    reference_health[key]=EntityHealth(key,attempted,now(),self.config.end_date,snapshot.response.fetched_at,None,False)
                else:
                    reference_health[key]=EntityHealth(key,attempted,previous.last_success if previous else None,
                        previous.cutoff if previous else None,previous.fetched_at if previous else None,failure,True)
            if not changed: return old
            all_health=(*health.values(),*reference_health.values())
            if (rebuild or self.config.adjustment=='FORWARD') and any(h.failure for h in all_health):
                # Raising rolls back the whole transaction; old vintage, data and
                # health remain one coherent generation, never mixed with new.
                failures=sorted({h.failure for h in all_health if h.failure})
                fail('REBUILD_FAILED_'+failures[0])
            ordered=tuple(entries[s.symbol] for s in self.config.symbols if s.symbol in entries)
            prices_changed=tuple((e.symbol,e.price_digest) for e in ordered)!=tuple((e.symbol,e.price_digest) for e in old.entities)
            generation=make_generation(old.generation_id+1,old.price_version+prices_changed,ordered,
                        tuple(health[s.symbol] for s in self.config.symbols),self.config,
                        tuple(references[r.reference_id] for r in self.config.references if r.reference_id in references),
                        tuple(reference_health[r.reference_id] for r in self.config.references))
            store.publish(con,generation)
            return generation
