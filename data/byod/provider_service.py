"""Closed read-only provider HTTP transport; import never starts a listener."""
from collections import deque, OrderedDict
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
import hashlib
import ipaddress
import json
import re
import threading
import time
from urllib.parse import parse_qsl, urlsplit

from .baostock_adapter import policy_value
from .provider_store import ProviderGenerationStore, Generation, encode_generation
from .provider_view import project_stock, project_homepage
from .provider_page_contract import encode_response
from .validation import ByodError, fail, iso_date
from ._read_validation import request_scope, config_key


def _identity(config):
    # Private identity never leaves the service. Includes source root, complete
    # config and current policy, not just generation ID or caller-selected date.
    return hashlib.sha256(repr(config).encode('utf8')).hexdigest()


@dataclass(frozen=True)
class _LastGood:
    identity: str
    generation: Generation
    digest: str


class _ResponseCache:
    """Service-lock-owned LRU of immutable, already validated public bytes."""
    def __init__(self):
        self.entries=OrderedDict();self.byte_count=0

    def clear(self):
        self.entries.clear();self.byte_count=0

    def get(self,key):
        value=self.entries.get(key)
        if value is not None:self.entries.move_to_end(key)
        return value

    def put(self,key,value):
        if type(value) is not bytes or len(value)>2*1024*1024:
            raise ValueError('CACHE_RESPONSE_LIMIT')
        old=self.entries.pop(key,None)
        if old is not None:self.byte_count-=len(old)
        self.entries[key]=value;self.byte_count+=len(value)
        while len(self.entries)>16 or self.byte_count>16*1024*1024:
            _,removed=self.entries.popitem(last=False);self.byte_count-=len(removed)


class ProviderService:
    def __init__(self, config_supplier, *, reader=None, store='legacy', publication_reader=None,
                 rate_limit=60, clock=time.monotonic):
        if type(rate_limit) is not int or not 1<=rate_limit<=300:
            fail('READ_RATE_LIMIT')
        if store not in ('legacy','publication') or (store=='publication' and reader is not None) or (store=='legacy' and publication_reader is not None):
            fail('READ_STORE_SELECTION')
        self._config_supplier=config_supplier
        self._reader=reader or (lambda config:ProviderGenerationStore(config).read())
        self._store=store;self._publication_reader=publication_reader;self._publication_seen=None
        self._publication_cache_identity=None
        self._owned_publication_store=None;self._owned_publication_config=None
        self._rate_limit=rate_limit;self._clock=clock
        self._requests=deque();self._lock=threading.Lock();self._last_good=None
        self._cache=_ResponseCache()

    def _invalidate(self):
        self._last_good=None;self._cache.clear()
        self._publication_cache_identity=None
        self._owned_publication_store=None;self._owned_publication_config=None

    def _read_publication(self,config):
        from .provider_run_store import PublicationRunStore,ReadSnapshot
        from .provider_publication import decode_publication,config_for
        owned=self._publication_reader is None
        if owned:
            typed_config=config_key(config)
            if typed_config!=self._owned_publication_config:
                self._owned_publication_store=PublicationRunStore(config)
                self._owned_publication_config=typed_config
            snapshot=self._owned_publication_store.read()
        else:snapshot=self._publication_reader(config)
        # Exactly one atomic read, including hits. Only our own store provides
        # validated contents; the injected-reader branch always revalidates.
        if type(snapshot) is not ReadSnapshot or snapshot.publication is None:
            fail('GENERATION_UNAVAILABLE')
        publication=snapshot.publication if owned else decode_publication(snapshot.publication.to_dict(),config)
        generation=publication.generation;projection_config=config_for(publication.descriptor,config)
        if type(snapshot.health_revision) is not int or snapshot.health_revision<0 or type(snapshot.stale) is not bool or type(snapshot.update_failed) is not bool:
            fail('PUBLICATION_HEALTH')
        source=str(config.data_root)
        revision=(publication.revision,publication.digest,generation.generation_id,snapshot.health_revision)
        prior=self._publication_seen
        if prior and prior[0]==source:
            old=prior[1]
            if (revision[0]<old[0] or revision[2]<old[2] or revision[3]<old[3] or
                revision[0]==old[0] and revision[1]!=old[1]):fail('GENERATION_REVISION_CONFLICT')
        return snapshot,publication,projection_config,source,revision

    @request_scope
    def prepare_publication(self):
        """Explicit startup only: validate shared proof, never project or acquire.

        Construction stays inert. The portable publication runtime calls this
        before binding. Subsequent requests still atomically recheck contents,
        configuration, policy and dynamic health through the same owned store.
        """
        with self._lock:
            try:
                if self._store!='publication' or self._publication_reader is not None:
                    fail('READ_STORE_SELECTION')
                config=self._config_supplier();policy_value(config.policy)
                identity=_identity(config)
                snapshot,publication,projection_config,source,revision=self._read_publication(config)
                # Performance readiness only, never content authority. Under
                # this lock the real owned store has just atomically read and
                # validated the publication. Future requests still recheck it.
                if self._owned_publication_store._read_cache.byte_count<=0:
                    fail('PUBLICATION_PREPARATION_NOT_RETAINED')
                current=self._config_supplier();policy_value(current.policy)
                if _identity(current)!=identity:fail('SOURCE_CONFIG_CHANGED')
                self._publication_seen=(source,revision)
            except BaseException:
                self._invalidate()
                raise

    def _published_response(self,config,identity,path,code,requested):
        snapshot,publication,projection_config,source,revision=self._read_publication(config)
        generation=publication.generation
        run=snapshot.run
        run_identity=None if run is None else (run.sequence,run.target_digest,run.state,run.attempts,run.successes,run.jobs,run.failure)
        cache_identity=(identity,publication.descriptor.digest,*revision,run_identity,snapshot.stale,snapshot.update_failed)
        if cache_identity!=self._publication_cache_identity:
            self._cache.clear()
        key=('publication',identity,publication.descriptor.digest,*revision,
             run_identity,snapshot.stale,snapshot.update_failed,path,code,requested)
        encoded=self._cache.get(key)
        if encoded is None:
            value=(project_stock(generation,projection_config,code,requested) if code else
                   project_homepage(generation,projection_config,requested))
            # Requested-date staleness and pending-run health are independent.
            value['freshness']['stale']|=snapshot.stale
            value['freshness']['update_failed']|=snapshot.update_failed
            encoded=encode_response(value)
        current=self._config_supplier();policy_value(current.policy)
        if _identity(current)!=identity:fail('SOURCE_CONFIG_CHANGED')
        self._publication_seen=(source,revision)
        self._publication_cache_identity=cache_identity
        self._cache.put(key,encoded)
        return 200,json.loads(encoded)

    @request_scope
    def request(self, method, target, *, body=b''):
        # One bounded queue per service, no per-client unbounded dictionary.
        with self._lock:
            now=self._clock()
            while self._requests and self._requests[0]<=now-60:
                self._requests.popleft()
            if len(self._requests)>=self._rate_limit:
                return 429,dict(error='READ_RATE_LIMIT')
            self._requests.append(now)
            if method!='GET':
                return 405,dict(error='METHOD_NOT_ALLOWED')
            if body or type(target) is not str or len(target.encode('utf8'))>2048:
                return 400,dict(error='INVALID_REQUEST')
            try:
                parts=urlsplit(target)
                if parts.scheme or parts.netloc or parts.fragment or '%' in parts.path:
                    fail('INVALID_REQUEST')
                pairs=parse_qsl(parts.query,keep_blank_values=True,strict_parsing=True,max_num_fields=1)
                if any(k!='as_of' for k,v in pairs) or len({k for k,v in pairs})!=len(pairs):
                    fail('INVALID_QUERY')
                requested=iso_date(pairs[0][1]) if pairs else None
                match=re.fullmatch(r'/api/provider/stocks/(\d{6})',parts.path)
                if parts.path not in ('/api/provider/health','/api/provider/homepage') and not match:
                    return 404,dict(error='NOT_FOUND')
                if parts.path=='/api/provider/health' and pairs:
                    fail('INVALID_QUERY')
            except (ByodError,ValueError,UnicodeError):
                return 400,dict(error='INVALID_QUERY')
            try:
                config=self._config_supplier()
                if config.serving_only and self._store!='publication':fail('PUBLICATION_REQUIRED')
                policy_value(config.policy)
            except (ByodError,OSError,ValueError,TypeError,AttributeError):
                self._invalidate()
                return 403,dict(error='SOURCE_DISPLAY_DISABLED')
            identity=_identity(config)
            if self._last_good and self._last_good.identity!=identity:
                self._invalidate()
            if match and match[1] not in {s.symbol[3:] for s in config.symbols if s.kind=='STOCK'}:
                return 404,dict(error='UNKNOWN_STOCK')
            if parts.path=='/api/provider/health':
                return 200,dict(schema_version='provider-health.v1',state='READ_ONLY',display_enabled=True,
                                rights_status=config.policy.rights_status,acquisition_on_read=False)
            try:
                if self._store=='publication':
                    return self._published_response(config,identity,parts.path,match[1] if match else None,requested)
                generation=self._reader(config)  # Exactly one atomic store read.
                if type(generation) is not Generation:
                    fail('GENERATION_UNAVAILABLE')
                # Revalidate complete published contents even on a cache hit or
                # partial fallback: health/reference-only changes are identities.
                payload=encode_generation(generation,config)
                published_digest=hashlib.sha256(payload.encode('utf8')).hexdigest()
                prior=self._last_good
                if prior and (generation.generation_id<prior.generation.generation_id or
                    generation.generation_id==prior.generation.generation_id and published_digest!=prior.digest):
                    fail('GENERATION_REVISION_CONFLICT')
                stale=not generation.complete
                if stale:
                    if self._last_good is None:
                        fail('GENERATION_UNAVAILABLE')
                    generation=self._last_good.generation
                    digest=self._last_good.digest
                else:
                    digest=published_digest
                    if prior and prior.digest!=digest:self._cache.clear()
                version='provider-workspace.v1' if match else 'provider-homepage.v1'
                key=(version,identity,generation.generation_id,digest,published_digest,
                     parts.path,requested,stale)
                encoded=self._cache.get(key)
                if encoded is None:
                    value=(project_stock(generation,config,match[1],requested) if match else
                           project_homepage(generation,config,requested))
                    if stale:
                        value['freshness']=dict(stale=True,update_failed=True,reason='INCOMPLETE_PUBLISHED_GENERATION')
                    encoded=encode_response(value)
                # Recheck policy/config after CPU work and before returning data.
                current=self._config_supplier();policy_value(current.policy)
                if _identity(current)!=identity:
                    self._invalidate()
                    return 503,dict(error='SOURCE_CONFIG_CHANGED')
                if not stale:
                    self._last_good=_LastGood(identity,generation,digest)
                self._cache.put(key,encoded)
                # Never return the mutable object used by another request.
                return 200,json.loads(encoded)
            except ByodError as exc:
                self._invalidate()
                if exc.reason in ('SOURCE_DISABLED','PROVIDER_DISABLED','PROVIDER_RESTRICTED','PROVIDER_POLICY'):
                    return 403,dict(error='SOURCE_DISPLAY_DISABLED')
                # No demo values and no last-good fallback on corrupt replay.
                return 503,dict(error='PROVIDER_DATA_UNAVAILABLE')
            except (OSError,ValueError,TypeError,AttributeError):
                self._invalidate()
                return 503,dict(error='PROVIDER_DATA_UNAVAILABLE')


def create_server(service, *, host='127.0.0.1', port=0, allow_internal=False, timeout_seconds=5):
    """Explicit future operator entry; default loopback, no env discovery.

    Returns an unstarted server. Internal binding requires an explicit boolean
    and a private IP literal; future authenticated same-origin gateway owns use.
    """
    try:
        address=ipaddress.ip_address(host)
    except ValueError:
        fail('BIND_ADDRESS')
    if not address.is_loopback and not (allow_internal is True and address.is_private):
        fail('LOOPBACK_REQUIRED')
    if type(port) is not int or not 0<=port<=65535 or type(timeout_seconds) not in (int,float) or not 0.1<=timeout_seconds<=10:
        fail('TRANSPORT_LIMIT')

    class Handler(BaseHTTPRequestHandler):
        protocol_version='HTTP/1.0'

        def setup(self):
            self.request.settimeout(timeout_seconds)
            super().setup()

        def log_message(self,*args):
            pass  # No raw URLs, caller data or private paths in logs.

        def do_GET(self):
            hosts=self.headers.get_all('Host',[])
            lengths=self.headers.get_all('Content-Length',[])
            allowed_hosts={host+':'+str(self.server.server_address[1])}
            invalid=(len(hosts)!=1 or hosts[0] not in allowed_hosts or self.headers.get('Origin') is not None
                     or len(lengths)>1 or self.headers.get('Transfer-Encoding') is not None
                     or lengths and lengths!=['0'] or sum(len(k)+len(v) for k,v in self.headers.items())>16384)
            status,value=(400,dict(error='INVALID_REQUEST')) if invalid else service.request('GET',self.path)
            payload=encode_response(value)
            self.send_response(status)
            self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Content-Length',str(len(payload)))
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Connection','close')
            self.end_headers();self.wfile.write(payload)

    server=HTTPServer((host,port),Handler,bind_and_activate=False)
    server.timeout=timeout_seconds
    return server
