"""One owned SDK subprocess per explicit request. Not started on import."""
import json
import subprocess
import sys
import threading
import time

from .provider_collection import CollectionError

HISTORY_FIELDS='date,code,open,high,low,close,preclose,volume,amount,adjustflag,turn,tradestatus,pctChg'


def request_identity(job,method):
    request=dict(method=method)
    if method in ('login','logout'):return request
    request.update(provider='BAOSTOCK',version='0.9.3',endpoint='public-api.baostock.com:10030')
    if method=='query_stock_basic':request.update(code=job['symbol'])
    elif method=='query_stock_industry':request.update(code=job['symbol'],date=job['date'])
    elif method=='query_trade_dates':request.update(start_date=job['start'],end_date=job['end'])
    elif method=='query_history_k_data_plus':
        request.update(code=job['symbol'],fields=HISTORY_FIELDS,start_date=job['start'],end_date=job['end'],
            frequency='d',adjustflag='2' if job.get('adjustment','RAW')=='FORWARD' else '3')
    else:
        from .validation import fail
        fail('BUDGET_REQUEST')
    return request


def validate_request(job,config):
    from .provider_config import require_writer
    require_writer(config)
    from .provider_publication import describe,required_jobs
    from .validation import fail
    limits={'socket_timeout_seconds','worker_timeout_seconds','max_rows','max_bytes'}
    semantics=('symbol','name','kind','start','end','adjustment','adjustment_vintage','reference_kind','date')
    expected=next((r for _,r in required_jobs(describe(config),config)
        if all(job.get(k)==r.get(k) for k in semantics)),None)
    if expected is None:fail('BUDGET_REQUEST_BINDING')
    if any(type(job.get(k)) not in (int,float) or not 0<job[k]<=expected[k] for k in limits):fail('BUDGET_REQUEST_BINDING')
    if job['socket_timeout_seconds']>=job['worker_timeout_seconds']:fail('BUDGET_REQUEST_BINDING')


def acquire(job):
    if job.get('serving_only') or job.get('budget_config',{}).get('serving_only'):
        raise CollectionError('BUDGET_REQUIRED')
    encoded=json.dumps(job).encode('utf8')
    if len(encoded)>16384: raise CollectionError('WORKER_OUTPUT')
    command=[sys.executable,'-B','-m','data.byod.provider_worker']
    process=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    output=bytearray(); done=threading.Event(); errors=[]
    deadline=time.monotonic()+job['worker_timeout_seconds']
    def read_output():
        try:
            while len(output)<=job['max_bytes']:
                chunk=process.stdout.read1(min(8192,job['max_bytes']+1-len(output)))
                if not chunk: break
                output.extend(chunk)
        except (OSError,ValueError): errors.append('WORKER_OUTPUT')
        finally: done.set()
    def send_input():
        try:
            process.stdin.write(encoded); process.stdin.close()
        except (OSError,ValueError): pass  # Exit/output validation handles early close.
    reader=threading.Thread(target=read_output,daemon=True)
    writer=threading.Thread(target=send_input,daemon=True)
    try:
        reader.start(); writer.start()
        if not done.wait(max(0,deadline-time.monotonic())):
            raise CollectionError('WORKER_TIMEOUT',retryable=True)
        if errors or len(output)>job['max_bytes']: raise CollectionError('WORKER_OUTPUT')
        try: process.wait(timeout=max(0,deadline-time.monotonic()))
        except subprocess.TimeoutExpired: raise CollectionError('WORKER_TIMEOUT',retryable=True) from None
        if process.returncode: raise CollectionError('WORKER_OUTPUT')
    finally:
        # Includes KeyboardInterrupt and other caller failures, not only timeout.
        if process.poll() is None: process.kill()
        process.wait(timeout=5)
        for thread in (reader,writer):
            if thread.ident is not None: thread.join(timeout=5)
        process.stdin.close(); process.stdout.close()
    try: result=json.loads(output)
    except (ValueError,UnicodeError): raise CollectionError('WORKER_OUTPUT') from None
    if 'failure' in result: raise CollectionError(result['failure'],retryable=result.get('retryable',False))
    return result


def execute(job):
    # Fail before SDK import: a standalone worker is not an unbudgeted bypass.
    if job.get('serving_only') or not job.get('budget') or not job.get('budget_event'):
        return {'failure':'BUDGET_REQUIRED'}
    from .provider_budget import CallBudget
    from .validation import ByodError
    try:
        budget=CallBudget(job['budget'])
        if job.get('end')!=job['budget']['cutoff']: return {'failure':'BUDGET_REQUIRED'}
        from .provider_config import parse_config
        from .provider_baseline import validate
        config=parse_config(job['budget_config'])
        if config.budget!=job['budget']:return {'failure':'BUDGET_REQUIRED'}
        validate_request(job,config)
        validate(config,job['baseline'],job['budget_event'])
        from .provider_publication import describe,digest
        sequence=job['budget_sequence']
        if type(sequence) is not int or not 1<=sequence<2**63:return {'failure':'BUDGET_REQUIRED'}
        registered=budget.event_status(job['budget_event'])
        identity=digest(dict(sequence=sequence,target=describe(config).digest,baseline=job['baseline']))
        if registered is None or registered['identity']!=identity:return {'failure':'BUDGET_REQUIRED'}
        session=budget.open_session(job['budget_event'])
    except (ByodError,KeyError,TypeError): return {'failure':'BUDGET_REQUIRED'}
    def counted(method, function):
        return budget.call(job['budget_event'],session,request_identity(job,method),function)
    import importlib.metadata
    import socket
    from contextlib import redirect_stdout
    from datetime import datetime,timezone
    class Discard:
        def write(self,value): return len(value)
        def flush(self): pass
    socket.setdefaulttimeout(job['socket_timeout_seconds'])
    try:
        import baostock as bs
        import baostock.common.context as context
        import baostock.common.contants as constants
        if importlib.metadata.version('baostock')!='0.9.3': return {'failure':'SDK_IMPORT'}
    except ImportError: return {'failure':'SDK_IMPORT'}
    logged=False; result={'failure':'SDK_ERROR'}
    def checked(rs):
        if rs.error_code!='0':
            if rs.error_code in ('10002002','10002003','10002007','10002008'): raise CollectionError('CONNECT',True)
            raise CollectionError('SDK_ERROR')
        return rs
    def collect(rs,limit):
        checked(rs)
        count=len(rs.data)
        if count>=2000 or count>limit: raise CollectionError('PAGE_LIMIT')
        rows=[]
        while rs.next():
            row=list(rs.get_row_data())
            if len(row)!=len(rs.fields) or len(rows)>=limit: raise CollectionError('WORKER_OUTPUT')
            rows.append(row)
        checked(rs)
        if len(rows)!=count: raise CollectionError('WORKER_OUTPUT')
        return rows
    with redirect_stdout(Discard()):
        try:
            if constants.BAOSTOCK_SERVER_IP!='public-api.baostock.com' or constants.BAOSTOCK_SERVER_PORT!=10030:
                raise CollectionError('SDK_ERROR')
            checked(counted('login',bs.login)); logged=True
            if job.get('reference_kind'):
                refkind=job['reference_kind']
                if refkind=='CALENDAR':
                    rs=counted('query_trade_dates',lambda:bs.query_trade_dates(start_date=job['start'],end_date=job['end']))
                elif refkind=='INDUSTRY':
                    rs=counted('query_stock_industry',lambda:bs.query_stock_industry(code=job['symbol'],date=job['date']))
                else: raise CollectionError('WORKER_OUTPUT')
                rows=collect(rs,min(job['max_rows'],1000))
                result=dict(schema_version='provider-reference-response.v1',provider='BAOSTOCK',provider_version='0.9.3',
                    endpoint='public-api.baostock.com:10030',origin='OFFICIAL_SDK',kind=refkind,
                    requested_symbol=job['symbol'],received_symbol=job['symbol'],received_name=job['name'],
                    requested_start=job['start'],requested_end=job['end'],requested_date=job['date'],
                    fetched_at=datetime.now(timezone.utc).isoformat(),error_code=rs.error_code,single_page_complete=True,
                    fields=list(rs.fields),rows=rows)
            else:
                basic=counted('query_stock_basic',lambda:bs.query_stock_basic(code=job['symbol'])); rows=collect(basic,1)
                if len(rows)!=1: raise CollectionError('SDK_ERROR')
                identity=dict(zip(basic.fields,rows[0]))
                kind={'1':'STOCK','2':'MARKET_BENCHMARK'}.get(identity.get('type'))
                if identity.get('code')!=job['symbol'] or identity.get('code_name')!=job['name'] or kind!=job['kind']:
                    raise CollectionError('SDK_ERROR')
                names=HISTORY_FIELDS
                adjustment=job.get('adjustment','RAW')
                if adjustment not in ('RAW','FORWARD') or kind=='MARKET_BENCHMARK' and adjustment!='RAW': raise CollectionError('WORKER_OUTPUT')
                history=counted('query_history_k_data_plus',lambda:bs.query_history_k_data_plus(job['symbol'],names,start_date=job['start'],end_date=job['end'],frequency='d',adjustflag='2' if adjustment=='FORWARD' else '3'))
                rows=collect(history,job['max_rows'])
                result=dict(schema_version='baostock-response.v1',provider='BAOSTOCK',provider_version='0.9.3',
                    endpoint='public-api.baostock.com:10030',entity=dict(code=job['symbol'][3:],name=job['name'],kind=job['kind']),
                    requested_symbol=job['symbol'],received_symbol=history.code,received_name=identity['code_name'],received_kind=kind,
                    requested_start=job['start'],requested_end=job['end'],fetched_at=datetime.now(timezone.utc).isoformat(),
                    adjustment=adjustment,adjustment_vintage=job['adjustment_vintage'],response_adjustflag=history.adjustflag,
                    error_code=history.error_code,origin='OFFICIAL_SDK',single_page_complete=True,fields=list(history.fields),rows=rows)
        except CollectionError as exc: result={'failure':exc.reason,'retryable':exc.retryable}
        except ByodError as exc: result={'failure':exc.reason if exc.reason in ('BUDGET_EXHAUSTED','BUDGET_REQUEST_EXHAUSTED') else 'BUDGET_REQUIRED'}
        except (OSError,ValueError,TypeError,AttributeError): result={'failure':'SDK_ERROR'}
        finally:
            try:
                if logged: checked(counted('logout',bs.logout))
            except Exception: result={'failure':'SDK_ERROR'}
            finally:
                sock=getattr(context,'default_socket',None)
                if sock is not None: sock.close()
    return result


def main():
    try:
        raw=sys.stdin.buffer.read(16385)
        if len(raw)>16384: raise ValueError()
        job=json.loads(raw); result=execute(job)
        output=json.dumps(result,ensure_ascii=False,allow_nan=False).encode('utf8')
        if len(output)>job['max_bytes']: output=b'{"failure":"WORKER_OUTPUT"}'
    except Exception: output=b'{"failure":"WORKER_OUTPUT"}'
    sys.stdout.buffer.write(output)


if __name__=='__main__': main()
