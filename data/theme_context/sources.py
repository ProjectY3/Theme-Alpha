"""Finite official-page ingestion. No network, files or threads on import."""
from datetime import datetime
import copy
from email.utils import parsedate_to_datetime
import hashlib
import http.client
from html.parser import HTMLParser
import ipaddress
from pathlib import Path
import queue
import re
import socket
import sqlite3
import ssl
import threading
import time
from urllib.parse import urlsplit
from .events import normalize_event, checked_records
from .membership import strict_json
from .models import fields, text, canonical, digest, url_origin
from .time import day, research_cutoff, SHANGHAI

PAGES = frozenset((
    'https://www.nda.gov.cn/sjj/zwgk/zcfb/0708/20260708133949899211227_pc.html',
    'https://scjss.mofcom.gov.cn/zlgh/zcfb/art/2026/art_e24c3760c5e3453199d2701febe7abbc.html',
))
ROBOTS = frozenset(url_origin(u)+'/robots.txt' for u in PAGES)
USER_AGENT = 'ThemeAlphaContext/1.0'
BODY_LIMIT = 2 * 1024 * 1024
TIMEOUT = 10


def validate_descriptors(descriptors):
    if type(descriptors) is not list or not 1 <= len(descriptors) <= 2:
        raise ValueError('SOURCE_PLAN')
    seen = set(); ids = set()
    for d in descriptors:
        fields(d, {'sourceId', 'sourceName', 'url', 'eventKey', 'originalTitle', 'publishedAt', 'dateAnchor', 'mappingReason', 'facts', 'rightsStatus'})
        if d['url'] not in PAGES or d['url'] in seen or d['sourceId'] in ids or d['rightsStatus'] != 'UNVERIFIED':
            raise ValueError('SOURCE_PLAN')
        seen.add(d['url']); ids.add(d['sourceId'])
        for key in ('sourceId', 'sourceName', 'eventKey', 'originalTitle', 'dateAnchor', 'mappingReason'):
            text(d[key], 80 if key == 'sourceId' else 240 if key == 'mappingReason' else 300)
        day(d['publishedAt'])
        anchor=d['dateAnchor']
        if not re.fullmatch(r'\d{4}[-.]\d{2}[-.]\d{2}',anchor) or anchor[4]!=anchor[7] or anchor.replace('.','-')!=d['publishedAt']:
            raise ValueError('PUBLICATION_DATE_ANCHOR')
        if type(d['facts']) is not list or len(d['facts']) != 5:
            raise ValueError('SOURCE_FACTS')
        for fact in d['facts']:
            fields(fact, {'anchor', 'fact'}); text(fact['anchor'], 300); text(fact['fact'], 240)
    return descriptors


def source_registry(descriptors):
    return {d['sourceId']: dict(name=d['sourceName'], type='official', origins=[url_origin(d['url'])], rightsStatus='UNVERIFIED')
            for d in validate_descriptors(descriptors)}


class RequestLedger:
    """One explicit eight-request authority, immutable plan and append-only attempts."""
    def __init__(self, path, descriptors):
        self.path = Path(path)
        if not self.path.is_absolute():
            raise ValueError('LEDGER_PATH')
        plan = validate_descriptors(descriptors)
        self.descriptors=copy.deepcopy(plan)
        self.plan = digest(plan)
        self.urls = frozenset(d['url'] for d in plan) | frozenset(url_origin(d['url'])+'/robots.txt' for d in plan)

    def _connect(self, write=False):
        if not self.path.is_file() or self.path.is_symlink():
            raise ValueError('LEDGER_MISSING')
        con = sqlite3.connect(self.path.as_uri()+('?mode=rw' if write else '?mode=ro'), uri=True, timeout=5)
        try:
            if con.execute('SELECT plan,ceiling FROM authority').fetchall() != [(self.plan, 8)]:
                raise ValueError('LEDGER_IDENTITY')
            rows = con.execute('SELECT id,url,state FROM attempts ORDER BY id').fetchall()
            if len(rows) > 8 or [r[0] for r in rows] != list(range(1,len(rows)+1)) or any(r[1] not in self.urls or r[2] not in ('RESERVED','RETURNED','FAILED') for r in rows):
                raise ValueError('LEDGER_CORRUPT')
            return con
        except BaseException:
            con.close(); raise

    def initialize(self):
        if self.path.exists(): raise ValueError('LEDGER_EXISTS')
        with self.path.open('xb'): pass
        con = sqlite3.connect(self.path)
        try:
            with con:
                con.execute('CREATE TABLE authority (plan TEXT NOT NULL, ceiling INTEGER NOT NULL)')
                con.execute('INSERT INTO authority VALUES (?,8)',(self.plan,))
                con.execute('CREATE TABLE attempts (id INTEGER PRIMARY KEY, url TEXT NOT NULL, state TEXT NOT NULL, status INTEGER, bytes INTEGER, hash TEXT, error TEXT)')
                con.execute('CREATE TABLE ingested (source_id TEXT PRIMARY KEY, record_id TEXT NOT NULL)')
        finally: con.close()

    def read(self):
        con = self._connect()
        try:
            return [dict(zip(('id','url','state','status','bytes','hash','error'), r)) for r in con.execute('SELECT * FROM attempts ORDER BY id')]
        finally: con.close()

    def reserve(self, url):
        if url not in self.urls: raise ValueError('UNPLANNED_REQUEST')
        con = self._connect(True)
        try:
            with con:
                con.execute('BEGIN IMMEDIATE')
                count = con.execute('SELECT COUNT(*) FROM attempts').fetchone()[0]
                if count >= 8: raise ValueError('REQUEST_BUDGET_EXHAUSTED')
                token = count+1
                con.execute('INSERT INTO attempts(id,url,state) VALUES (?,?,?)',(token,url,'RESERVED'))
            return token
        finally: con.close()

    def finish(self, token, *, status, body_bytes, body_hash, error=None):
        if type(token) is not int or (body_bytes is not None and (type(body_bytes) is not int or body_bytes < 0)) or error not in (None,'FAILED'):
            raise ValueError('LEDGER_RESULT')
        con = self._connect(True)
        try:
            with con:
                changed=con.execute('UPDATE attempts SET state=?,status=?,bytes=?,hash=?,error=? WHERE id=? AND state=?',
                                    ('FAILED' if error else 'RETURNED',status,body_bytes,body_hash,error,token,'RESERVED'))
                if changed.rowcount != 1: raise ValueError('LEDGER_RESULT')
        finally: con.close()

    def reject(self, token):
        """Retain HTTP evidence when robots/content validation subsequently fails."""
        con=self._connect(True)
        try:
            with con: con.execute("UPDATE attempts SET state='FAILED',error='FAILED' WHERE id=? AND state='RETURNED'",(token,))
        finally:con.close()

    def _committed_candidates(self, records, rows):
        checked=checked_records(records,source_registry(self.descriptors))
        by_url={r['url']:r for r in rows if r['state']=='RETURNED' and r['status']==200}
        result={}
        for descriptor in self.descriptors:
            receipt=by_url.get(descriptor['url'])
            if receipt is None:continue
            for record in checked:
                if record['sourceId']==descriptor['sourceId'] and record==normalized_descriptor(descriptor,receipt['hash'],record['retrievedAt']):
                    result[descriptor['sourceId']]=record['recordId']
        return result

    def mark_ingested(self, records):
        """Caller supplies EventStore readback only after successful commit."""
        candidates=self._committed_candidates(records,self.read())
        con=self._connect(True)
        try:
            with con:
                for source,record in candidates.items():
                    prior=con.execute('SELECT record_id FROM ingested WHERE source_id=?',(source,)).fetchone()
                    if prior is not None and prior!=(record,):raise ValueError('INGEST_PROOF_CONFLICT')
                    con.execute('INSERT OR IGNORE INTO ingested VALUES (?,?)',(source,record))
        finally:con.close()

    def health(self, *, records=None):
        rows=self.read()
        successful={r['url'] for r in rows if r['state']=='RETURNED'}
        failed=any(r['state']!='RETURNED' for r in rows) or not self.urls <= successful
        candidates=self._committed_candidates([] if records is None else records,rows)
        con=self._connect()
        try:proof=dict(con.execute('SELECT source_id,record_id FROM ingested').fetchall())
        finally:con.close()
        expected={d['sourceId'] for d in self.descriptors}
        failed=failed or set(candidates)!=expected or proof!=candidates
        return dict(stale=failed,updateFailed=failed)


def public_addresses(addresses):
    if not addresses: raise ValueError('DNS_EMPTY')
    result = []
    for value in addresses:
        if '%' in value: raise ValueError('DNS_AMBIGUOUS_SCOPE')
        address = ipaddress.ip_address(value)
        if not address.is_global or address.is_multicast or address.is_reserved or address.is_unspecified or address.is_loopback or address.is_link_local or address.is_private:
            raise ValueError('DNS_NOT_PUBLIC')
        if value not in result: result.append(value)
    return result


def resolve_public(host, timeout=TIMEOUT):
    # Platform DNS can block beyond socket timeouts. Bound our wait; the daemon
    # resolver cannot dispatch HTTP or deliver results after this call expires.
    results = queue.Queue(maxsize=1)
    def resolve():
        try: results.put(socket.getaddrinfo(host,443,type=socket.SOCK_STREAM))
        except OSError: results.put(None)
    threading.Thread(target=resolve,daemon=True).start()
    try: rows=results.get(timeout=timeout)
    except queue.Empty: raise ValueError('DNS_TIMEOUT') from None
    if not rows: raise ValueError('DNS_FAILURE')
    return public_addresses([row[4][0] for row in rows])


def fetch_https(url):
    if url not in PAGES | ROBOTS: raise ValueError('UNPLANNED_REQUEST')
    parsed=urlsplit(url); start=time.monotonic(); addresses=resolve_public(parsed.hostname)
    remaining=TIMEOUT-(time.monotonic()-start)
    if remaining <= 0: raise ValueError('HTTP_TIMEOUT')
    ip=addresses[0]; wire=socket.socket(socket.AF_INET6 if ':' in ip else socket.AF_INET,socket.SOCK_STREAM)
    tls=None; timer=None
    try:
        wire.settimeout(remaining)
        wire.connect((ip,443))  # Literal validated address: no hostname resolution.
        context=ssl.create_default_context()
        tls=context.wrap_socket(wire,server_hostname=parsed.hostname,do_handshake_on_connect=False)
        remaining=TIMEOUT-(time.monotonic()-start)
        if remaining <= 0: raise ValueError('HTTP_TIMEOUT')
        tls.settimeout(remaining);tls.do_handshake()
        def expire():
            try: tls.shutdown(socket.SHUT_RDWR)
            except OSError: pass
            tls.close()
        remaining=TIMEOUT-(time.monotonic()-start)
        if remaining <= 0: raise ValueError('HTTP_TIMEOUT')
        timer=threading.Timer(remaining,expire);timer.daemon=True;timer.start()
        tls.sendall((f'GET {parsed.path} HTTP/1.1\r\nHost: {parsed.hostname}\r\nUser-Agent: {USER_AGENT}\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n').encode('ascii'))
        response=http.client.HTTPResponse(tls);response.begin()
        headers={}
        for k,v in response.getheaders():
            k=k.lower()
            if k in headers: raise ValueError('DUPLICATE_HEADER')
            headers[k]=v
        if sum(len(k)+len(v) for k,v in headers.items()) > 32768: raise ValueError('HEADER_LIMIT')
        if headers.get('content-encoding','identity').lower() != 'identity': raise ValueError('HTTP_ENCODING')
        chunks=[]; size=0
        while True:
            remaining=TIMEOUT-(time.monotonic()-start)
            if remaining <= 0: raise ValueError('HTTP_TIMEOUT')
            tls.settimeout(remaining)
            chunk=response.read1(min(65536,BODY_LIMIT+1-size))
            if not chunk: break
            chunks.append(chunk);size+=len(chunk)
            if size > BODY_LIMIT: raise ValueError('HTTP_SIZE')
        return dict(status=response.status,headers=headers,body=b''.join(chunks))
    finally:
        if timer is not None: timer.cancel()
        if tls is not None: tls.close()
        wire.close()


def decoded(response, *, robots=False):
    fields(response, {'status','headers','body'})
    body=response['body']; headers=response['headers']
    if type(body) is not bytes or len(body)>BODY_LIMIT or type(headers) is not dict or type(response['status']) is not int:
        raise ValueError('HTTP_RESPONSE')
    if response['status'] != 200 or headers.get('content-encoding','identity').lower() != 'identity':
        raise ValueError('HTTP_STATUS_ENCODING')
    content=headers.get('content-type','').lower()
    media=content.split(';')[0].strip()
    if media not in (('text/plain',) if robots else ('text/html','application/xhtml+xml')):
        raise ValueError('HTTP_CONTENT_TYPE')
    charset='utf-8'
    for part in content.split(';')[1:]:
        if part.strip().startswith('charset='): charset=part.strip()[8:].strip('"\'')
    if charset not in (('utf-8',) if robots else ('utf-8','gb18030','gbk')):
        raise ValueError('HTTP_CHARSET')
    if any(term in headers.get('x-robots-tag','').lower() for term in ('noai','nosnippet','noarchive')):
        raise ValueError('SOURCE_RESTRICTED')
    try: return body.decode(charset).lstrip('\ufeff')
    except UnicodeError: raise ValueError('HTTP_DECODE') from None


def robots_allow(response, article_url):
    if article_url not in PAGES:raise ValueError('UNPLANNED_REQUEST')
    fields(response, {'status','headers','body'})
    if type(response['body']) is not bytes or len(response['body'])>BODY_LIMIT or type(response['headers']) is not dict:
        raise ValueError('ROBOTS_UNRESOLVED')
    if response['status'] == 404:
        # Only explicit missing robots, never authentication/rate-limit/challenge.
        if response['headers'].get('www-authenticate') or response['headers'].get('retry-after') or any(s in response['body'].lower() for s in (b'captcha',b'challenge',b'verify you',b'access denied',b'rate limit',b'authentication required')):
            raise ValueError('ROBOTS_UNRESOLVED')
        try: response['body'].decode('utf-8')
        except UnicodeError: raise ValueError('ROBOTS_UNRESOLVED') from None
        return True
    value=decoded(response,robots=True)
    groups=[];agents=[];rules=[]
    for line in value.splitlines():
        line=line.split('#',1)[0].strip()
        if not line: continue
        if ':' not in line: raise ValueError('ROBOTS_MALFORMED')
        key,data=line.split(':',1); key=key.strip().lower();data=data.strip()
        if key not in ('user-agent','allow','disallow','sitemap'): raise ValueError('ROBOTS_UNSUPPORTED')
        if key=='user-agent':
            if data!='*' and not re.fullmatch(r'[A-Za-z_-]+',data):raise ValueError('ROBOTS_UNSUPPORTED')
            if rules:
                groups.append((agents,rules));agents=[];rules=[]
            agents.append(data.lower())
        if key in ('allow','disallow'):
            if not agents:raise ValueError('ROBOTS_MALFORMED')
            # Deliberately supported subset: literal ASCII path prefixes only.
            # Percent encodings, wildcards and end anchors need more semantics;
            # reject them rather than incorrectly granting access.
            if data and (not data.startswith('/') or any(ord(c)>127 or c in '*$%\\' or c.isspace() for c in data)):
                raise ValueError('ROBOTS_UNSUPPORTED')
            rules.append((data,key=='allow'))
    if agents:groups.append((agents,rules))
    product=USER_AGENT.split('/',1)[0].lower()
    specific=[r for a,r in groups if product in a]
    applicable=specific if specific else [r for a,r in groups if '*' in a]
    path=urlsplit(article_url).path
    matches=[(len(prefix.encode('ascii')),allowed) for group in applicable for prefix,allowed in group if prefix and path.startswith(prefix)]
    # Merge all applicable groups; longest rule wins, Allow wins equal length.
    return max(matches,default=(0,True))[1]


class _Text(HTMLParser):
    def __init__(self): super().__init__(convert_charrefs=True);self.hidden=0;self.parts=[]
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style'): self.hidden+=1
    def handle_endtag(self,tag):
        if tag in ('script','style') and self.hidden: self.hidden-=1
    def handle_data(self,data):
        if not self.hidden:self.parts.append(data)


def event_from_response(descriptor,response,retrieved_at):
    validate_descriptors([descriptor]);html=decoded(response)
    parser=_Text();parser.feed(html);visible=''.join(''.join(parser.parts).split())
    anchors=[descriptor['originalTitle'],descriptor['dateAnchor'],*[f['anchor'] for f in descriptor['facts']]]
    if any(''.join(anchor.split()) not in visible for anchor in anchors): raise ValueError('SOURCE_CHANGED')
    modified=response['headers'].get('last-modified')
    if modified:
        try:
            changed=parsedate_to_datetime(modified)
            if changed.tzinfo is None or changed > research_cutoff(descriptor['publishedAt']):
                raise ValueError('LATER_REVISION_UNVERIFIED')
        except (TypeError,ValueError,OverflowError):
            raise ValueError('LATER_REVISION_UNVERIFIED') from None
    for changed in re.findall(r'(?:更新时间|修订日期|更新日期|修订时间)[：:]?(\d{4}-\d{2}-\d{2})',visible):
        if day(changed)>day(descriptor['publishedAt']):raise ValueError('LATER_REVISION_UNVERIFIED')
    if any(s in visible for s in ('禁止转载','不得转载','禁止采集','禁止抓取')): raise ValueError('SOURCE_RESTRICTED')
    return normalized_descriptor(descriptor,hashlib.sha256(response['body']).hexdigest(),retrieved_at)


def normalized_descriptor(descriptor,content_hash,retrieved_at):
    d=descriptor
    return normalize_event(dict(eventKey=d['eventKey'],sourceId=d['sourceId'],url=d['url'],originalTitle=d['originalTitle'],
        publishedAt=d['publishedAt'],precision='date',knownAt=research_cutoff(d['publishedAt']).isoformat(),retrievedAt=retrieved_at,eventDate=None,
        entities=[dict(type='theme',code='AI',name='AI')],themeLinks=[dict(theme='AI',mappingReason=d['mappingReason'],relevance='MEDIUM')],
        statements=[dict(fact=f['fact'],sourceRef=d['url']) for f in d['facts']],sourceContentHash=content_hash),source_registry([d]))


def collect(descriptors, ledger, *, transport=None, retrieved_at=None):
    validate_descriptors(descriptors)
    if ledger.plan != digest(descriptors):raise ValueError('LEDGER_IDENTITY')
    transport=fetch_https if transport is None else transport
    retrieved_at=retrieved_at or (lambda:datetime.now(SHANGHAI).isoformat())
    events=[];outcomes=[]
    last_token=None
    def request(url):
        nonlocal last_token
        token=ledger.reserve(url)
        last_token=token
        try:
            response=transport(url)
            body=response['body']
            ledger.finish(token,status=response['status'],body_bytes=len(body),body_hash=hashlib.sha256(body).hexdigest())
            return response
        except Exception:
            ledger.finish(token,status=None,body_bytes=None,body_hash=None,error='FAILED')
            raise
    for d in descriptors:
        last_token=None
        article=d['url'];robots=url_origin(article)+'/robots.txt'
        if any(r['url'] in (article,robots) for r in ledger.read()):
            outcomes.append(dict(sourceId=d['sourceId'],status='ALREADY_ATTEMPTED'));continue
        try:
            if not robots_allow(request(robots),article): raise ValueError('ROBOTS_DENIED')
            event=event_from_response(d,request(article),retrieved_at())
            events.append(event);outcomes.append(dict(sourceId=d['sourceId'],status='SUCCESS'))
        except Exception:
            if last_token is not None:ledger.reject(last_token)
            outcomes.append(dict(sourceId=d['sourceId'],status='PARTIAL'))
    return dict(events=events,outcomes=outcomes)
