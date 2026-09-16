"""Explicit bounded management CLI. Import/status never load SDK or acquire."""
import argparse
import json
import time

from .baostock_adapter import policy_value
from .provider_config import load_config
from .provider_publication import describe
from .provider_run_store import PublicationRunStore, TERMINAL, TRANSIENT
from .validation import ByodError, fail


def execute(config_supplier, command, *, sequence=None, old_config_supplier=None,
            transport=None, sleep=time.sleep, clock=time.time, deadline_seconds=86400,
            budget_event=None, baseline=None, call_ceiling=300):
    """One invocation owns at most one durable <=16-attempt session.

    Injected transport returns the unchanged raw provider envelope, not a saved
    receipt or fabricated generation. All state transitions belong to B1.
    """
    if command not in ('init','update','resume','status','cancel','migrate'):fail('UPDATE_COMMAND')
    needs_sequence=command in ('init','update','resume','cancel')
    if needs_sequence and (type(sequence) is not int or not 1<=sequence<2**63):fail('RUN_SEQUENCE')
    if not needs_sequence and command!='status' and sequence is not None:fail('RUN_SEQUENCE')
    if (old_config_supplier is not None)!=(command=='migrate'):fail('MIGRATION_CONFIG_REQUIRED')
    initial=config_supplier()
    from .provider_config import require_writer
    require_writer(initial)
    if command=='status' and (not initial.policy.display_enabled or initial.policy.restricted or initial.policy.rights_status=='RESTRICTED'):
        return dict(state='DISABLED',invocation_attempts=0)
    policy_value(initial.policy);describe(initial)
    if initial.budget is not None and command in ('init','migrate'):fail('BOUNDED_INIT_FORBIDDEN')

    def current():
        config=config_supplier();policy_value(config.policy);describe(config)
        # Full config identity includes current limits/policy/root, not only the
        # target descriptor. A change stops this invocation before further I/O.
        if config!=initial:fail('UPDATE_CONFIG_CHANGED')
        return config

    def owner():return PublicationRunStore(current(),clock=clock)
    def summary(*,state=None,attempts=0):
        result=owner().management_summary(sequence)
        result=dict(state='NOT_CONNECTED') if result is None else result
        if state is not None:result['state']=state
        result['invocation_attempts']=attempts
        current()  # Post-policy/config before management egress.
        return result

    if command=='status':return summary()
    store=owner()
    if command=='migrate':
        old=old_config_supplier();current();store.initialize();current();owner().migrate(old)
        return summary()
    if command=='init':store.initialize()
    elif store.management_summary() is None:fail('PUBLICATION_STORE_MISSING')
    if command=='cancel':owner().cancel(sequence);return summary()
    if initial.budget is not None:
        if command not in ('update','resume') or not budget_event:fail('BUDGET_EVENT_REQUIRED')
        from .provider_baseline import validate
        from .provider_budget import CallBudget
        from .provider_publication import digest
        metadata=owner().management_summary()
        new=CallBudget(initial.budget).event_status(budget_event) is None
        validate(current(),baseline,budget_event,pre_event=new,clock=clock)
        CallBudget(initial.budget).register_event(budget_event,digest(dict(sequence=sequence,target=describe(initial).digest,baseline=baseline)),ceiling=call_ceiling)
    if command in ('init','update'):
        status=owner().begin_new(sequence,describe(current()).digest,deadline_seconds=deadline_seconds)
    else:
        status=owner().status(sequence)
        if status.target_digest!=describe(current()).digest:fail('RUN_TARGET_CHANGED')
        if status.state=='PARTIAL' and initial.budget is not None:
            deferred=next((j for j in owner().management_summary(sequence)['outcomes']['jobs']
                if j['state']=='DEFERRED'),None)
            if deferred is not None:
                cost=4 if deferred['id'].startswith('price:') else 3
                if CallBudget(initial.budget).event_status(budget_event)['remaining']<cost:
                    return summary()
            if owner().reopen_partial(sequence):status=owner().status(sequence)
    if status.state in TERMINAL:
        if status.state=='PUBLISHED' and owner().management_summary(sequence)['target_digest']!=describe(current()).digest:
            fail('RUN_TARGET_CHANGED')
        return summary(state='IDEMPOTENT' if status.state=='PUBLISHED' else None)
    status=owner().recover(sequence)
    if status.state in TERMINAL:return summary()
    session=owner().open_session(sequence)
    if session is None:return summary()
    attempts=0;backoff=False
    def ready(status):
        return status.successes==status.jobs or (initial.budget is not None and
            owner().management_summary(sequence)['outcomes']['pending']==0)
    while attempts<min(16,initial.max_sessions):
        status=owner().status(sequence)
        if status.state in TERMINAL:return summary(attempts=attempts)
        if ready(status):
            owner().publish(sequence)
            return summary(attempts=attempts)
        config=current()
        if initial.budget is not None:
            planned=owner().management_summary(sequence)['outcomes']['jobs']
            next_job=next(j for j in planned if j['state']=='WAITING')
            cost=4 if next_job['id'].startswith('price:') else 3
            if CallBudget(initial.budget).event_status(budget_event)['remaining']<cost:
                owner().defer_remaining(sequence);owner().publish(sequence)
                return summary(attempts=attempts)
        # Pacing happens before reservation, outside any SQLite transaction.
        sleep(max(config.min_interval_seconds,config.retry_backoff_seconds if backoff else 0))
        reservation=owner().reserve(sequence,session)
        if reservation is None:return summary(attempts=attempts)
        attempts+=1;config=current();job=reservation.request
        remaining=reservation.expires_at-clock()-1.0  # Explicit 1s safety margin.
        worker=min(job['worker_timeout_seconds'],config.worker_timeout_seconds,remaining)
        socket_limit=min(job['socket_timeout_seconds'],config.socket_timeout_seconds)
        if worker<1 or worker<=socket_limit:
            # Reservation is spent, and remains recoverable after expiry.
            return summary(state='PAUSED_LEASE',attempts=attempts)
        job['worker_timeout_seconds']=worker;job['socket_timeout_seconds']=socket_limit
        if initial.budget is not None:
            from .provider_publication import config_value
            job.update(budget=initial.budget,budget_event=budget_event,budget_sequence=sequence,
                budget_config=config_value(config),baseline=baseline)
        if transport is None:
            from .provider_worker import acquire
            call=acquire
        else:call=transport
        from .provider_collection import CollectionError
        from .baostock_adapter import BaoStockAdapter
        from .provider_references import normalize_reference
        try:
            raw=call(job);config=current()
            if 'reference_kind' in job:
                receipt=normalize_reference(raw,source_id=reservation.job_id[len('reference:'):],policy=config.policy)
            else:
                receipt=BaoStockAdapter().convert(raw,dataset_id='provider-'+job['symbol'],source_id='baostock',policy=config.policy)
            current();status=owner().complete(sequence,reservation.token,receipt)
            backoff=False
        except CollectionError as exc:
            current()
            reason=exc.reason if exc.reason in (*TRANSIENT,'SDK_ERROR','SDK_IMPORT','WORKER_OUTPUT','PAGE_LIMIT',
                'BUDGET_REQUIRED','BUDGET_EXHAUSTED','BUDGET_REQUEST_EXHAUSTED') else 'WORKER_OUTPUT'
            backoff=reason in TRANSIENT and exc.retryable
            status=owner().fail(sequence,reservation.token,reason,retryable=backoff)
            if initial.budget is not None and reason=='BUDGET_REQUIRED':return summary(state='BUDGET_BLOCKED',attempts=attempts)
            if initial.budget is not None and reason=='BUDGET_EXHAUSTED':
                owner().defer_remaining(sequence);owner().publish(sequence)
                return summary(attempts=attempts)
        except ByodError:
            # Policy/config revocation must not be written with restored rights.
            current()
            status=owner().fail(sequence,reservation.token,'VALIDATION')
        except Exception:
            # Unexpected provider/decoder exceptions are never retry authority,
            # and their text is never part of the management result.
            current();status=owner().fail(sequence,reservation.token,'WORKER_OUTPUT')
        if status.state in TERMINAL:return summary(attempts=attempts)
    status=owner().status(sequence)
    if ready(status):
        owner().publish(sequence);return summary(attempts=attempts)
    return summary(state='PENDING_RESUME_REQUIRED',attempts=attempts)


class _Parser(argparse.ArgumentParser):
    def error(self,message):raise ValueError('INVALID_ARGUMENTS')


def main(argv=None):
    parser=_Parser(description='Explicit private publication update; no scheduling.')
    parser.add_argument('--config',required=True)
    parser.add_argument('command',choices=('init','update','resume','status','cancel','migrate'))
    parser.add_argument('--sequence',type=int)
    parser.add_argument('--old-config')
    try:
        args=parser.parse_args(argv)
        result=execute(lambda:load_config(args.config),args.command,sequence=args.sequence,
            old_config_supplier=(lambda:load_config(args.old_config)) if args.old_config else None)
        print(json.dumps(result,separators=(',',':')),flush=True)
        return 0 if result['state'] not in ('FAILED','EXPIRED','CANCELLED','DISABLED') else 2
    except KeyboardInterrupt:
        result=dict(state='INTERRUPTED',reason='RESUME_AFTER_LEASE');code=130
    except Exception:
        result=dict(state='REJECTED',reason='INVALID_CONFIG_COMMAND_OR_STATE');code=2
    print(json.dumps(result,separators=(',',':')),flush=True)
    return code


if __name__=='__main__':raise SystemExit(main())
