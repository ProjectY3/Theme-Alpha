"""Separate public provider contract; never weakens byod-workspace.v4."""
import json
import math
import re
from .validation import fail, iso_date, timestamp, ByodError

MAX_RESPONSE_BYTES = 2 * 1024 * 1024
PRIVATE_KEYS = frozenset(('response', 'rows', 'row_locator', 'receipt_hash', 'receipt_hashes',
                         'content_sha256', 'source_ref', 'data_root', 'protected_paths', 'policy_config'))


def enum(*values):return ('enum',values)
def nullable(shape):return ('nullable',shape)
def union(*shapes):return ('union',shapes)


QUALITY=enum('REAL','PARTIAL','NOT_CONNECTED','PROTOTYPE')
COMPLETENESS=enum('EMPTY','PARTIAL','COMPLETE')
DATE=nullable('date');NUMBER=nullable('number');IDS=['text'];REASONS=['token']
FACT=dict(name='text',value=NUMBER,unit=enum('CNY','SHARES','PERCENT','FRACTION','INDEX_POINTS','FRACTION_CHANGE_DIFFERENCE','RATIO','FRACTION_OF_RANGE'),
          available='bool',quality=QUALITY,window_completeness=COMPLETENESS,observed_count='count',required_count='count',
          start_date=DATE,end_date=DATE,method_version='text',reasons=REASONS,source_ids=IDS)
STATUS={k:v for k,v in FACT.items() if k not in ('name','value','unit')}
STATUS['stale']='bool'
PRICE=dict(date='date',open='positive',high='positive',low='positive',close='positive',volume=NUMBER,amount=NUMBER,turnover_rate=NUMBER)
SNAPSHOT={k:NUMBER for k in ('open','high','low','close','volume','amount','turnover_rate')}
SNAPSHOT.update(observation_date=DATE,available='bool',quality=QUALITY,reasons=REASONS)
SUBJECT=dict(code='code',name='text')
SOURCE=dict(id='text',code='code',kind=enum('STOCK','MARKET_BENCHMARK'),source_id='text',source_kind=enum('SYNTHETIC','PROVIDER_API'),
            adjustment=enum('RAW','FORWARD'),fetched_at=['timestamp'],adjustment_vintages=['timestamp'],actual_cutoffs=['date'])
REFERENCE=dict(id='text',source_id='text',kind=enum('CALENDAR','INDUSTRY'),provider=enum('BAOSTOCK'),
               origin=enum('SYNTHETIC','OFFICIAL_SDK','OFFICIAL_SDK_REPLAY'),requested_date=DATE,
               source_updated_dates=['date'],fetched_at='timestamp',window_start='date',window_end='date')
RELATIVE_FACTS=dict(theme_id='null',benchmark_id=nullable('code'),base_date=DATE,last_common_date=DATE,stale='bool',
    date_basis_version=enum('STOCK_MARKET_COMMON_V2','STOCK_ONLY_V1','PAIR_COMMON_V1','ALL_THREE_COMMON_V1'),
    current_theme_gap=FACT,current_benchmark_gap=FACT,theme_change_20=FACT,benchmark_change_20=FACT,pair_status=STATUS,benchmark_status=STATUS)
DATE_FACT=dict(date='date',observation_date=DATE,
    position={k:FACT for k in ('high_60','low_60','position_60','distance_high_60','distance_low_60')},
    activity=dict(baseline=FACT,ratio=FACT,selected_amount=NUMBER,numeric_count='count',category=nullable(enum('LOW','NORMAL','ACTIVE'))),
    relative=RELATIVE_FACTS)
FACTOR=dict(name=enum('A','B','C','D'),budget=enum(35,30,20,15),value=NUMBER,correlation=NUMBER,available='bool',quality=QUALITY,
    window_completeness=COMPLETENESS,sample_count='count',required_count='count',target_count='count',start_date=DATE,end_date=DATE,
    reasons=REASONS,method_version='text',unit=enum('FRACTION'),pair_identities=[['date']],source_ids=IDS)
DETAIL=dict(id='text',stock_a='code',stock_b='code',as_of='date',method_version='text',raw_weighted='number',coverage_percent='count',
    coverage_fraction='number',normalized_score=NUMBER,quality=QUALITY,reasons=REASONS,
    contributions=[dict(name=enum('A','B','C','D'),budget=enum(35,30,20,15),raw='number',normalized=NUMBER)],
    factors={k:FACTOR for k in 'ABCD'},source_ids=IDS,calendar_verified='bool',coverage_interpretation=enum('AVAILABLE_WEIGHT_NOT_CONFIDENCE'))
STOCK_NODE=dict(id='text',entity_id='code',type=enum('STOCK'),name='text',selected='bool')
INDUSTRY_NODE=dict(id='text',entity_id='text',type=enum('INDUSTRY'),name='text',classification='text',selected='bool')
STOCK_EDGE=dict(source='text',target='text',type=enum('STOCK_RELATIONSHIP'),coefficient='number',quality=QUALITY,detail_id='text')
INDUSTRY_EDGE=dict(source='text',target='text',type=enum('INDUSTRY_MEMBERSHIP'),requested_date='date',source_updated_date='date',
    source_id='text',fetched_at='timestamp',source_kind=enum('SYNTHETIC','OFFICIAL_SDK','OFFICIAL_SDK_REPLAY'),
    specificity=enum('COARSE'),quality=QUALITY,interpretation=enum('BROAD_INDUSTRY_NOT_RESEARCH_THEME'))
GRAPH=dict(center_id='text',nodes=[union(STOCK_NODE,INDUSTRY_NODE)],edges=[union(STOCK_EDGE,INDUSTRY_EDGE)],
    considered_count='count',displayed_count='count',truncated='bool',scope=enum('PROVIDER_CONFIGURED_COMPARISON_SET'),reasons=REASONS)
FRESH=union(dict(stale='bool',update_failed='bool'),dict(stale='bool',update_failed='bool',reason=enum('INCOMPLETE_PUBLISHED_GENERATION')))
COMMON=dict(generation_id='count',theme='null',theme_status=enum('NOT_CONNECTED'),requested_as_of=DATE,as_of='date',actual_data_cutoff='date',
    sources=[SOURCE],reference_sources=[REFERENCE],rights=dict(display_enabled=enum(True),rights_status=enum('UNVERIFIED'),restricted=enum(False)),
    freshness=FRESH,graph=nullable(GRAPH),factor_details=[DETAIL],
    missing={k:enum('NOT_CONNECTED') for k in ('theme','news','fund_flow','business')})
WORKSPACE=dict(COMMON,schema_version=enum('provider-workspace.v1'),subject=SUBJECT,subject_data_cutoff='date',
    units=dict(price=enum('CNY'),amount=enum('CNY'),volume=enum('SHARES'),turnover_rate=enum('PERCENT')),
    history=[PRICE],snapshot=SNAPSHOT,last_observed_date=DATE,metrics=dict(returns=[FACT]),facts_by_date=('date-map',DATE_FACT),
    requested_facts_date='date',requested_facts=union(dict(kind=enum('date-facts-ref'),date='date'),
        dict(kind=enum('missing-date'),date='date',facts='null',reason=enum('BEYOND_AVAILABLE_DATA'))),known_symbols=[SUBJECT],
    relative_plot=dict(schema_version=enum('provider-relative-plot.v1'),requested_date='date',effective_date='date',
        comparator=nullable(dict(kind=enum('MARKET_BENCHMARK'),id='code',name='text')),theme='null',base_date=DATE,last_common_date=DATE,
        stale='bool',date_basis_version=RELATIVE_FACTS['date_basis_version'],status=STATUS,source_ids=IDS,
        points=[dict(date='date',stock_index='positive',comparator_index=nullable('positive'),index_point_gap=NUMBER)]))
HOMEPAGE=dict(COMMON,schema_version=enum('provider-homepage.v1'),scope=enum('PROVIDER_CONFIGURED_SYMBOLS_NOT_MARKET_WIDE'),
    stocks=[dict(SUBJECT,available='bool',close=nullable('positive'),observation_date=DATE,quality=QUALITY,return_1=FACT)])


def _typed(value,shape):
    if isinstance(shape,dict):
        if type(value) is not dict or set(value)!=set(shape):fail('PROVIDER_PAGE_FIELDS')
        for key,child in shape.items():_typed(value[key],child)
    elif isinstance(shape,list):
        if type(value) not in (list,tuple):fail('PROVIDER_PAGE_TYPE')
        for item in value:_typed(item,shape[0])
    elif isinstance(shape,tuple):
        kind,args=shape
        if kind=='nullable':
            if value is not None:_typed(value,args)
        elif kind=='enum':
            if not any(type(value) is type(v) and value==v for v in args):fail('PROVIDER_PAGE_ENUM')
        elif kind=='date-map':
            if type(value) is not dict:fail('PROVIDER_PAGE_TYPE')
            for key,item in value.items():
                iso_date(key);_typed(item,args)
                if item['date']!=key:fail('PROVIDER_PAGE_DATE')
        elif kind=='union':
            for candidate in args:
                try:_typed(value,candidate);return
                except ByodError:pass
            fail('PROVIDER_PAGE_VARIANT')
    elif shape=='null':
        if value is not None:fail('PROVIDER_PAGE_TYPE')
    elif shape=='bool':
        if type(value) is not bool:fail('PROVIDER_PAGE_TYPE')
    elif shape=='count':
        if type(value) is not int or not 0<=value<=100000:fail('PROVIDER_PAGE_NUMBER')
    elif shape in ('number','positive'):
        if type(value) not in (int,float) or not math.isfinite(value) or shape=='positive' and value<=0:fail('PROVIDER_PAGE_NUMBER')
    elif shape=='date':iso_date(value)
    elif shape=='timestamp':timestamp(value)
    elif shape in ('text','code','token'):
        if type(value) is not str or not 1<=len(value)<=256 or any(ord(c)<32 for c in value):fail('PROVIDER_PAGE_TEXT')
        if shape=='code' and not re.fullmatch(r'\d{6}',value):fail('PROVIDER_PAGE_CODE')
        if shape=='token' and not re.fullmatch(r'[A-Z0-9_]+',value):fail('PROVIDER_PAGE_ENUM')


def validate_page(value):
    _typed(value,WORKSPACE if value['schema_version']=='provider-workspace.v1' else HOMEPAGE)
    as_of=value['as_of']
    stock_ids={s['code'] for s in value['sources'] if s['kind']=='STOCK'}
    known=value.get('known_symbols',value.get('stocks',[]))
    if len({s['code'] for s in known})!=len(known) or {s['code'] for s in known}!=stock_ids:fail('PROVIDER_SUBJECT_ID')
    if value['requested_as_of'] is not None and as_of!=value['requested_as_of']:fail('PROVIDER_PAGE_DATE')
    for source in value['sources']:
        if source['id']!='series:'+source['code'] or source['kind']=='MARKET_BENCHMARK' and source['adjustment']!='RAW':fail('PROVIDER_SOURCE_ID')
        if not 1<=len(source['fetched_at'])<=64 or not 1<=len(source['actual_cutoffs'])<=64:fail('PROVIDER_SOURCE_LIMIT')
    for source in value['reference_sources']:
        if source['id']!='reference:'+source['source_id']:fail('PROVIDER_SOURCE_ID')
        if source['window_start']>source['window_end']:fail('PROVIDER_PAGE_DATE')
        if source['kind']=='INDUSTRY' and source['requested_date'] is None:fail('PROVIDER_PAGE_DATE')
        if any(d>source['requested_date'] for d in source['source_updated_dates'] if source['requested_date']):fail('PROVIDER_PAGE_DATE')
    graph=value['graph']
    if graph:
        ids={n['id'] for n in graph['nodes']}
        if len(ids)!=len(graph['nodes']) or graph['center_id'] not in ids:fail('PROVIDER_GRAPH_ID')
        for node in graph['nodes']:
            if node['type']=='STOCK' and (node['entity_id'] not in stock_ids or node['id']!='stock:'+node['entity_id']):fail('PROVIDER_GRAPH_ID')
        for edge in graph['edges']:
            if edge['source'] not in ids or edge['target'] not in ids:fail('PROVIDER_GRAPH_ID')
            if edge['type']=='INDUSTRY_MEMBERSHIP' and (edge['requested_date']!=as_of or edge['source_updated_date']>as_of):fail('PROVIDER_PAGE_DATE')
            if edge['type']=='STOCK_RELATIONSHIP' and not 0<=edge['coefficient']<=1:fail('PROVIDER_FACTOR_RANGE')
    for detail in value['factor_details']:
        if detail['stock_a'] not in stock_ids or detail['stock_b'] not in stock_ids or detail['stock_a']==detail['stock_b']:fail('PROVIDER_SUBJECT_ID')
        if not 0<=detail['coverage_percent']<=100 or not 0<=detail['coverage_fraction']<=1:fail('PROVIDER_FACTOR_RANGE')
        if detail['coverage_fraction']!=detail['coverage_percent']/100:fail('PROVIDER_FACTOR_RANGE')
        if not 0<=detail['raw_weighted']<=1 or detail['normalized_score'] is not None and not 0<=detail['normalized_score']<=1:fail('PROVIDER_FACTOR_RANGE')
        for name,budget in zip('ABCD',(35,30,20,15)):
            factor=detail['factors'][name]
            if factor['name']!=name or factor['budget']!=budget:fail('PROVIDER_FACTOR_RANGE')
            if factor['value'] is not None and not 0<=factor['value']<=1:fail('PROVIDER_FACTOR_RANGE')
            if factor['correlation'] is not None and not -1<=factor['correlation']<=1:fail('PROVIDER_FACTOR_RANGE')
    if value['schema_version']=='provider-workspace.v1':
        subject=value['subject']
        if subject not in known or graph is None or graph['center_id']!='stock:'+subject['code']:fail('PROVIDER_SUBJECT_ID')
        if value['requested_facts_date']!=as_of:fail('PROVIDER_PAGE_DATE')
        dates=[p['date'] for p in value['history']]
        if dates!=sorted(set(dates)) or any(d>as_of for d in dates):fail('PROVIDER_PAGE_DATE')
        requested=value['requested_facts']
        if requested['date']!=as_of:fail('PROVIDER_PAGE_DATE')
        if requested['kind']=='missing-date':
            if as_of<=value['actual_data_cutoff'] or value['snapshot']['available'] or any(f['available'] for f in value['metrics']['returns']):fail('PROVIDER_MISSING_DATE')
        elif as_of not in value['facts_by_date']:fail('PROVIDER_PAGE_DATE')
        if value['snapshot']['available']!=(value['snapshot']['close'] is not None):fail('PROVIDER_SNAPSHOT_STATE')
        snapshot=value['snapshot']
        for row in value['history']+([snapshot] if snapshot['available'] else []):
            if any(row[k] is None or row[k]<=0 for k in ('open','high','low','close')):fail('PROVIDER_PRICE_RANGE')
            if not row['low']<=min(row['open'],row['close'])<=max(row['open'],row['close'])<=row['high']:fail('PROVIDER_PRICE_RANGE')
            if any(row[k] is not None and row[k]<0 for k in ('volume','amount','turnover_rate')):fail('PROVIDER_PRICE_RANGE')
        if not snapshot['available'] and any(snapshot[k] is not None for k in ('open','high','low','close','volume','amount','turnover_rate')):fail('PROVIDER_SNAPSHOT_STATE')
        if value['snapshot']['observation_date'] not in (None,as_of):fail('PROVIDER_PAGE_DATE')
        plot=value['relative_plot'];dates=[p['date'] for p in plot['points']]
        if dates!=sorted(set(dates)) or any(d>as_of for d in dates) or len(dates)>60:fail('PROVIDER_PAGE_DATE')
        if dates and (plot['base_date']!=dates[0] or plot['last_common_date']!=dates[-1]):fail('PROVIDER_PAGE_DATE')
        if any(d not in value['facts_by_date'] for d in dates):fail('PROVIDER_PAGE_DATE')


def encode_response(value):
    source_ids=None
    if type(value) is not dict:
        fail('INVALID_PROJECTION')
    schema=value.get('schema_version')
    if schema not in (None,'provider-health.v1','provider-homepage.v1','provider-workspace.v1'):
        fail('PROVIDER_PAGE_SCHEMA')
    if schema in ('provider-homepage.v1','provider-workspace.v1'):
        validate_page(value)
        sources=value.get('sources')
        if type(sources) is not list or not 1<=len(sources)<=128:
            fail('PROVIDER_SOURCE_LIMIT')
        source_ids={s.get('id') for s in sources if type(s) is dict}
        if len(source_ids)!=len(sources) or any(type(s) is not str for s in source_ids):
            fail('PROVIDER_SOURCE_ID')
        refs=value.get('reference_sources',[])
        if type(refs) is not list or len(refs)>129:
            fail('PROVIDER_SOURCE_LIMIT')
        ref_ids={s.get('id') for s in refs if type(s) is dict}
        if len(ref_ids)!=len(refs) or source_ids & ref_ids:
            fail('PROVIDER_SOURCE_ID')
        source_ids|=ref_ids
        if value.get('theme') is not None:
            fail('PROVIDER_THEME_UNAVAILABLE')
        if len(value.get('history',[]))>120 or len(value.get('facts_by_date',{}))>181 or len(value.get('stocks',[]))>128:
            fail('PROVIDER_PAGE_LIMIT')
        graph=value.get('graph')
        if graph is not None and (len(graph.get('nodes',[]))>12 or graph.get('considered_count',0)>16):
            fail('PROVIDER_GRAPH_LIMIT')
    def check(item, depth=0):
        if depth > 24:
            fail('INVALID_PROJECTION')
        if isinstance(item, dict):
            if PRIVATE_KEYS.intersection(item):
                fail('PRIVATE_PROJECTION')
            if 'source_ids' in item and (source_ids is None or type(item['source_ids']) is not list
                or any(s not in source_ids for s in item['source_ids'])):
                fail('UNRESOLVED_PUBLIC_SOURCE')
            if 'available' in item and 'quality' in item:
                if item['available'] == (item['quality']=='NOT_CONNECTED'):
                    fail('PROVIDER_AVAILABILITY_STATE')
                if 'value' in item and item['available'] != (item['value'] is not None):
                    fail('PROVIDER_AVAILABILITY_STATE')
                if item['available'] and 'source_ids' in item and not item['source_ids']:
                    fail('UNRESOLVED_PUBLIC_SOURCE')
            for key, child in item.items():
                if type(key) is not str:
                    fail('INVALID_PROJECTION')
                check(child, depth+1)
        elif isinstance(item, (list, tuple)):
            if len(item) > 2048:
                fail('PROJECTION_LIMIT')
            for child in item:
                check(child, depth+1)
    check(value)
    try:
        payload = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf8')
    except (ValueError, TypeError, OverflowError):
        fail('INVALID_PROJECTION')
    if len(payload) > MAX_RESPONSE_BYTES:
        fail('RESPONSE_SIZE_LIMIT')
    return payload
