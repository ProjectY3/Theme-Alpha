"""Generate invented observations through unchanged production calculators.

No SDK, sockets, acquisition, database, credentials, or user-config loading.
The adapter envelope is a schema example, NOT a provider response or license.
Every calendar day is an invented session; this is not an exchange calendar.
Only the new repository-local .demo directory is writable by this command.
"""
from dataclasses import replace
from datetime import date, timedelta
import hashlib
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / '.demo'
sys.path.insert(0, str(ROOT))

from data.byod.baostock_adapter import BaoStockAdapter, canonical
from data.byod.provider_config import CollectionConfig, Symbol, ReferenceRequest
from data.byod.provider_models import SourceUsePolicy
from data.byod.provider_store import EntitySnapshot, EntityHealth, make_generation, price_digest
from data.byod.provider_references import normalize_reference
from data.byod.provider_view import project_homepage, project_stock
from data.theme_context.membership import load_membership
from data.theme_context.price import calculate
from data.theme_context.snapshot import build_snapshot
from data.theme_context.publication import publish_snapshot

START = '2026-06-01'
DAYS = 85
CALENDAR = [(date.fromisoformat(START) + timedelta(days=i)).isoformat() for i in range(DAYS)]
END = CALENDAR[-1]
STAMP = END + 'T01:00:00+00:00'
POLICY = SourceUsePolicy(True, 'UNVERIFIED', False)
SYMBOLS = tuple(Symbol('sz.'+code, 'SYNTHETIC '+name, kind) for code, name, kind in (
    ('100001', 'A', 'STOCK'), ('100002', 'B', 'STOCK'),
    ('100003', 'C', 'STOCK'), ('100004', 'D', 'STOCK'),
    ('900001', 'Broad Comparator', 'MARKET_BENCHMARK')))
THEMES = {'AI': ('SYNTHETIC AI', ('100001','100002','100003','100004')),
          'robotics': ('SYNTHETIC Robotics', ('100001','100002','100003')),
          'semiconductor': ('SYNTHETIC Semiconductors', ('100001','100003','100004')),
          'medical': ('SYNTHETIC Medical', ('100002','100004'))}
FIELDS = ('date','code','open','high','low','close','preclose','volume','amount','adjustflag','turn','tradestatus','pctChg')


def check_new_output(target):
    target = Path(target)
    if target != OUTPUT or target.exists():
        raise ValueError('Refusing existing or non-demo output directory; nothing overwritten')
    for part in (target, *target.parents):
        if part.is_symlink() or getattr(part, 'is_junction', lambda: False)():
            raise ValueError('Demo output must not use symlinks or junctions')


def raw_response(symbol, index):
    benchmark = symbol.kind == 'MARKET_BENCHMARK'
    rows = []
    previous = 55.0 + index * 12
    for i, day in enumerate(CALENDAR):
        close = round(55 + index*12 + i*(.18 if benchmark else .22+index*.045)
                      + 2.4*math.sin(i/6+index*.2) + .6*math.sin(i/2.5), 4)
        opening = round(close*(1+.003*math.sin(i+index)), 4)
        volume = 100000 + 2500*i + int(17000*(1+math.sin(i/4+index)))
        amount = round(volume*close, 4)
        rows.append([day,symbol.symbol,str(opening),str(round(max(close,opening)+1.2,4)),
                     str(round(min(close,opening)-1.1,4)),str(close),str(previous),str(volume),
                     str(amount),'3' if benchmark else '2','1.5','1',str((close/previous-1)*100)])
        previous = close
    return dict(schema_version='baostock-response.v1',provider='BAOSTOCK',provider_version='0.9.3',
                endpoint='public-api.baostock.com:10030', origin='SYNTHETIC',
                entity=dict(code=symbol.symbol[3:],name=symbol.name,kind=symbol.kind),
                requested_symbol=symbol.symbol,received_symbol=symbol.symbol,
                received_name=symbol.name,received_kind=symbol.kind,requested_start=START,
                requested_end=END,fetched_at=STAMP,adjustment='RAW' if benchmark else 'FORWARD',
                adjustment_vintage=STAMP,response_adjustflag='',error_code='0',
                single_page_complete=True,fields=list(FIELDS),rows=rows)


def raw_reference(request):
    result = dict(schema_version='provider-reference-response.v1',provider='BAOSTOCK',
        provider_version='0.9.3',endpoint='public-api.baostock.com:10030',origin='SYNTHETIC',
        kind=request.kind,requested_symbol=request.symbol,received_symbol=request.symbol,
        received_name=request.name,requested_start=START,requested_end=END,requested_date=request.date,
        fetched_at=STAMP,error_code='0',single_page_complete=True,
        fields=['calendar_date','is_trading_day'],rows=[[d,'1'] for d in CALENDAR])
    if request.kind == 'INDUSTRY':
        result.update(fields=['updateDate','code','code_name','industry','industryClassification'],
                      rows=[[END,request.symbol,request.name,'SYNTHETIC Engineering','SYNTHETIC Classification']])
    return result


def synthetic_generation():
    refs = (ReferenceRequest('synthetic-calendar','CALENDAR','','',None),) + tuple(
        ReferenceRequest('synthetic-industry-'+s.symbol,'INDUSTRY',s.symbol,s.name,END)
        for s in SYMBOLS if s.kind == 'STOCK')
    # Inert calculation config only: no writer/collector/store is instantiated.
    # parse_config intentionally prohibits repository-local provider storage;
    # this demo never opens provider storage and does not weaken that guard.
    config = CollectionConfig('provider-collection.v1', OUTPUT/'unused-storage', (ROOT/'frontend',),
        SYMBOLS,START,END,'FORWARD',STAMP,POLICY,8,50,1,2,1,16,1000,8388608,33554432,7,.1,False,refs)
    entries, health, series = [], [], []
    for i, symbol in enumerate(SYMBOLS):
        raw = raw_response(symbol,i)
        ds = BaoStockAdapter().convert(raw,dataset_id='synthetic-'+symbol.symbol[3:],
                                      source_id='synthetic-formula',policy=POLICY)
        entry = EntitySnapshot(symbol.symbol,1,'',(ds,))
        entries.append(replace(entry,price_digest=price_digest(entry,config)))
        health.append(EntityHealth(symbol.symbol,STAMP,STAMP,END,STAMP,None,False))
        series.append(dict(code=symbol.symbol[3:],adjustment=raw['adjustment'],vintage=STAMP,
            source='SYNTHETIC',points=[dict(date=row[0],close=float(row[5]),valid=True,suspended=False) for row in raw['rows']]))
    references = [normalize_reference(raw_reference(r),source_id=r.reference_id,policy=POLICY) for r in refs]
    ref_health = [EntityHealth(r.reference_id,STAMP,STAMP,END,STAMP,None,False) for r in refs]
    generation = make_generation(1,1,entries,health,config,references,ref_health)
    return config,generation,series


def membership_bytes(theme):
    name,codes = THEMES[theme]
    names = {s.symbol[3:]:s.name for s in SYMBOLS}
    return canonical(dict(theme_name=theme,display_name=name,description='SYNTHETIC DEMO ONLY; invented membership, not research.',
        index_method='SYNTHETIC',stocks=[dict(code=code,name=names[code],market='sz') for code in codes])).encode('utf-8')


def build_payload():
    config,generation,series = synthetic_generation()
    # Only DTOs leave this function. Raw adapter envelopes remain in memory.
    latest = dict(homepage=project_homepage(generation,config), stocks={
        s.symbol[3:]:project_stock(generation,config,s.symbol[3:]) for s in SYMBOLS if s.kind=='STOCK'})
    dated = dict(homepage=project_homepage(generation,config,END), stocks={
        s.symbol[3:]:project_stock(generation,config,s.symbol[3:],END) for s in SYMBOLS if s.kind=='STOCK'})
    payload = dict(marker='SYNTHETIC_DEMO_ONLY',asOf=END,latest=latest,dated=dated)
    digest = hashlib.sha256(canonical(series).encode()).hexdigest()
    context = dict(series=series,publicationDigest=digest,events=[])
    return payload,context


def write_json(path, value):
    with path.open('x',encoding='utf-8',newline='\n') as stream:
        stream.write(canonical(value)+'\n')


def main():
    check_new_output(OUTPUT)
    print('Calculating SYNTHETIC demo observations; no network or market records.',flush=True)
    payload, context = build_payload()
    # Claim only after all expensive calculations succeed. Never overwrite.
    check_new_output(OUTPUT)
    OUTPUT.mkdir(exist_ok=False)
    (OUTPUT/'current').mkdir()
    (OUTPUT/'historical').mkdir()
    (OUTPUT/'memberships').mkdir()
    write_json(OUTPUT/'provider.json',payload)
    write_json(OUTPUT/'policy.json',{})
    descriptors = {}
    for theme in THEMES:
        raw = membership_bytes(theme)
        with (OUTPUT/'memberships'/f'{theme}.json').open('xb') as stream:
            stream.write(raw)
        member = load_membership(raw,theme,START)
        price = calculate(member,CALENDAR,context['series'][:-1],context['series'][-1],
            research_as_of=END,market_data_cutoff=END,publication_revision=1,
            publication_digest=context['publicationDigest'])
        snapshot = build_snapshot(member,price,[],{},END,published_at=END+'T12:00:00+08:00',
                                  source_health=dict(stale=False,updateFailed=False))
        publish_snapshot(OUTPUT/'current',snapshot,membership=member,source_registry={})
        descriptors[theme] = dict(path=f'memberships/{theme}.json',revision=START)
    write_json(OUTPUT/'context-reader.json',dict(schemaVersion='theme-context-reader.v1',
        currentRoot='current',historicalRoot='historical',policyPath='policy.json',memberships=descriptors))
    write_json(OUTPUT/'manifest.json',dict(marker='SYNTHETIC_DEMO_ONLY',asOf=END,observationsPerSeries=DAYS,
        subjects=[s.name for s in SYMBOLS],note='Invented sessions, prices and classifications. No actual market observations. No official events.'))
    print(f'Ready: {OUTPUT}\nTHEME_ALPHA_CONTEXT_CONFIG={OUTPUT / "context-reader.json"}',flush=True)


if __name__ == '__main__':
    main()
