"""Bounded provider-only page projections. No acquisition, storage or formulas."""
from dataclasses import asdict
from .analytics_input import projection_generation
from .stock_metrics import stock_metrics
from .position_activity import position_activity
from .relative_strength import relative_strength
from .relationship_factors import relationship_factors
from .provider_page_contract import encode_response
from .validation import fail, iso_date

FACT_FIELDS = ('name','value','unit','available','quality','window_completeness',
               'observed_count','required_count','start_date','end_date','method_version','reasons')
STATUS_FIELDS = ('available','quality','window_completeness','observed_count','required_count',
                 'start_date','end_date','stale','method_version','reasons')
PRICE_FIELDS = ('date','open','high','low','close','volume','amount','turnover_rate')


def _fact(fact, source_ids, status=False):
    return dict(**{k:getattr(fact,k) for k in (STATUS_FIELDS if status else FACT_FIELDS)},source_ids=list(source_ids))


def _sources(bundle):
    return [dict(id='series:'+p.code,code=p.code,kind=p.kind,source_id=p.source_id,
                 source_kind=p.source_kind,adjustment=p.adjustment,fetched_at=list(p.fetched_at),
                 adjustment_vintages=list(p.captured_vintages),actual_cutoffs=list(p.cutoffs))
            for p in bundle.provenance]


def _reference_sources(bundle):
    refs=(() if bundle.calendar is None else (bundle.calendar,))+bundle.classifications
    return [dict(id='reference:'+s.source_id,source_id=s.source_id,kind=s.response.kind,
                 provider=s.response.provider,origin=s.response.origin,requested_date=s.response.requested_date,
                 source_updated_dates=sorted({m.source_date for m in s.memberships}),
                 fetched_at=s.response.fetched_at,window_start=s.response.requested_start,window_end=s.response.requested_end)
            for s in refs]


def _calendar_ids(bundle):
    return ['reference:'+bundle.calendar.source_id] if bundle.calendar else []


def _missing_fact(original):
    result=dict(original)
    result.update(value=None,available=False,quality='NOT_CONNECTED',window_completeness='EMPTY',
                  observed_count=0,start_date=None,end_date=None,reasons=['EXACT_DATE_MISSING'])
    return result


def _check_config(generation, config):
    if not 1 <= len(config.symbols) <= 128 or len(generation.entities) != len(config.symbols):
        fail('GENERATION_CONFIG_MISMATCH')
    expected={s.symbol:s for s in config.symbols}
    for entry in generation.entities:
        s=expected.get(entry.symbol)
        if s is None:
            fail('GENERATION_CONFIG_MISMATCH')
        for segment in entry.segments:
            m=segment.manifest;r=segment.source_receipt.response
            if ((m.entities[0].code,m.entities[0].name,m.entities[0].kind)!=(s.symbol[3:],s.name,s.kind)
                or m.adjustment != ('RAW' if s.kind=='MARKET_BENCHMARK' else config.adjustment)
                or r.adjustment_vintage != config.adjustment_vintage):
                fail('GENERATION_CONFIG_MISMATCH')


def _dates(bundle, requested):
    if requested is not None:
        iso_date(requested)
    actual=max(p.date for p in bundle.points)
    return min(requested,actual) if requested else actual


def _date_fact(bundle, code, benchmark, day):
    pa=position_activity(bundle,code,day)
    rs=relative_strength(bundle,code,None,day,benchmark_id=benchmark)
    own=['series:'+code];pair=own+(['series:'+benchmark] if benchmark else [])+_calendar_ids(bundle)
    return dict(date=day,observation_date=day if pa.last_observed_date==day else None,
        position={k:_fact(getattr(pa,k),own) for k in ('high_60','low_60','position_60','distance_high_60','distance_low_60')},
        activity=dict(baseline=_fact(pa.activity.baseline,own),ratio=_fact(pa.activity.ratio,own),
                      selected_amount=pa.activity.selected_amount,numeric_count=pa.activity.numeric_count,category=pa.activity.category),
        relative=dict(theme_id=None,benchmark_id=benchmark,base_date=rs.base_date,last_common_date=rs.last_common_date,
                      stale=rs.stale,date_basis_version=rs.date_basis_version,
                      **{k:_fact(getattr(rs,k),pair) for k in ('current_theme_gap','current_benchmark_gap','theme_change_20','benchmark_change_20')},
                      pair_status=_fact(rs.pair_status,own,True),benchmark_status=_fact(rs.benchmark_status,pair,True)))


def _graph(bundle, code, day, requested, comparisons):
    entities={e.code:e for e in bundle.entities}
    nodes=[dict(id='stock:'+code,entity_id=code,type='STOCK',name=entities[code].name,selected=True)]
    edges=[];details=[];ranks=[]
    # Classification is requested-date-only. A later query cannot reuse a
    # classification attached to the older effective price cutoff.
    if requested is not None and requested != day:
        return dict(center_id='stock:'+code,nodes=nodes,edges=[],considered_count=len(comparisons),
                    displayed_count=0,truncated=False,scope='PROVIDER_CONFIGURED_COMPARISON_SET',
                    reasons=['REQUESTED_DATE_CLASSIFICATION_UNAVAILABLE']),[]
    for other in comparisons:
        if other==code:
            continue
        r=relationship_factors(bundle,code,other,day)
        detail=dict(id=code+':'+other,stock_a=code,stock_b=other,as_of=day,method_version=r.method_version,
                    raw_weighted=r.raw_weighted,coverage_percent=r.coverage_percent,coverage_fraction=r.coverage_fraction,
                    normalized_score=r.normalized_score,quality=r.quality,reasons=r.reasons,
                    contributions=[asdict(c) for c in r.contributions],
                    factors={k:dict(**asdict(getattr(r,k.lower())),source_ids=(
                        sorted({'reference:'+s.source_id for s in r.membership_sources}) if k=='A' else
                        ['series:'+code,'series:'+other]+(_calendar_ids(bundle) if k=='B' else []) if k in ('B','C') else [])) for k in 'ABCD'},
                    source_ids=['series:'+code,'series:'+other],calendar_verified=r.calendar_verified,
                    coverage_interpretation='AVAILABLE_WEIGHT_NOT_CONFIDENCE')
        details.append(detail)
        if r.normalized_score is not None or r.a.available and r.a.value>0:
            ranks.append((other,r))
    ranks.sort(key=lambda item: (-(item[1].normalized_score if item[1].normalized_score is not None else -1),item[0]))
    chosen=ranks[:8];displayed={code}|{c for c,_ in chosen}
    for c,r in chosen:
        nodes.append(dict(id='stock:'+c,entity_id=c,type='STOCK',name=entities[c].name,selected=False))
        if r.normalized_score is not None:
            edges.append(dict(source='stock:'+code,target='stock:'+c,type='STOCK_RELATIONSHIP',
                              coefficient=r.normalized_score,quality=r.quality,detail_id=code+':'+c))
    memberships=[(m,s) for s in bundle.classifications for m in s.memberships_at(day) if m.stock_code in displayed]
    industries=sorted({(m.classification,m.industry) for m,_ in memberships})[:3]
    for index,(classification,industry) in enumerate(industries):
        node_id='industry:'+str(index)
        nodes.append(dict(id=node_id,entity_id=industry,type='INDUSTRY',name=industry,classification=classification,selected=False))
        for m,s in memberships:
            if (m.classification,m.industry)==(classification,industry):
                edges.append(dict(source='stock:'+m.stock_code,target=node_id,type='INDUSTRY_MEMBERSHIP',
                    requested_date=m.requested_date,source_updated_date=m.source_date,
                    source_id=m.source_id,fetched_at=s.response.fetched_at,source_kind=s.response.origin,
                    specificity='COARSE',quality='PROTOTYPE' if s.response.origin=='SYNTHETIC' else 'PARTIAL',
                    interpretation='BROAD_INDUSTRY_NOT_RESEARCH_THEME'))
    return dict(center_id='stock:'+code,nodes=nodes,edges=edges,considered_count=len(comparisons),
                displayed_count=len(chosen),truncated=len(ranks)>8,scope='PROVIDER_CONFIGURED_COMPARISON_SET',
                reasons=[] if edges else ['NO_AVAILABLE_CONNECTIONS']),details


def _stock(bundle,generation,config,code,as_of,comparison_codes):
    stocks={e.code:e for e in bundle.entities if e.kind=='STOCK'}
    if code not in stocks:
        fail('UNKNOWN_STOCK')
    comparisons=tuple(c for c in stocks if c!=code)[:16] if comparison_codes is None else comparison_codes
    if not isinstance(comparisons,(tuple,list)) or len(comparisons)>16:
        fail('COMPARISON_LIMIT')
    if len(set(comparisons))!=len(comparisons) or any(c not in stocks for c in comparisons):
        fail('UNKNOWN_COMPARISON')
    subject_cutoff=max(p.date for p in bundle.points if p.kind=='STOCK' and p.entity_id==code)
    day=_dates(bundle,as_of) if as_of is not None else subject_cutoff
    benchmark=next((e for e in bundle.entities if e.kind=='MARKET_BENCHMARK'),None)
    benchmark_id=benchmark.code if benchmark else None
    metrics=stock_metrics(bundle,code,day)
    history=[p for p in bundle.points if p.kind=='STOCK' and p.entity_id==code and p.date<=day][-120:]
    relative=relative_strength(bundle,code,None,day,benchmark_id=benchmark_id)
    targets=sorted({p.date for p in history}|{p.date for p in relative.points}|{day})
    if len(targets)>181:
        fail('DATE_PROJECTION_LIMIT')
    facts={d:_date_fact(bundle,code,benchmark_id,d) for d in targets}
    graph,details=_graph(bundle,code,day,as_of,comparisons)
    own=['series:'+code];pair=own+(['series:'+benchmark_id] if benchmark else [])
    snapshot={k:getattr(metrics.snapshot,k) for k in ('available','observation_date','open','high','low','close','volume','amount','turnover_rate','quality','reasons')}
    value=dict(schema_version='provider-workspace.v1',generation_id=generation.generation_id,
        subject=dict(code=code,name=stocks[code].name),theme=None,theme_status='NOT_CONNECTED',
        requested_as_of=as_of,as_of=day,actual_data_cutoff=max(p.date for p in bundle.points),subject_data_cutoff=subject_cutoff,
        sources=_sources(bundle),reference_sources=_reference_sources(bundle),rights=dict(display_enabled=True,rights_status=config.policy.rights_status,restricted=False),
        freshness=dict(stale=bool(as_of and as_of>day),update_failed=False),
        units=dict(price='CNY',amount='CNY',volume='SHARES',turnover_rate='PERCENT'),
        history=[{k:getattr(p,k) for k in PRICE_FIELDS} for p in history],snapshot=snapshot,
        last_observed_date=metrics.last_observed_date,
        metrics=dict(returns=[_fact(f,own+_calendar_ids(bundle)) for f in metrics.returns]),facts_by_date=facts,
        requested_facts_date=as_of or day,requested_facts=dict(kind='date-facts-ref',date=day),graph=graph,factor_details=details,
        known_symbols=[dict(code=e.code,name=e.name) for e in stocks.values()],
        relative_plot=dict(schema_version='provider-relative-plot.v1',requested_date=as_of or day,effective_date=day,
            comparator=dict(kind=benchmark.kind,id=benchmark.code,name=benchmark.name) if benchmark else None,
            theme=None,base_date=relative.base_date,last_common_date=relative.last_common_date,
            stale=relative.stale or bool(as_of and as_of>day),date_basis_version=relative.date_basis_version,
            status=_fact(relative.benchmark_status,pair,True),source_ids=pair,
            points=[dict(date=p.date,stock_index=p.stock_rebased,comparator_index=p.benchmark_rebased,
                         index_point_gap=p.stock_benchmark_gap) for p in relative.points]),
        missing=dict(theme='NOT_CONNECTED',news='NOT_CONNECTED',fund_flow='NOT_CONNECTED',business='NOT_CONNECTED'))
    if as_of is not None and as_of>day:
        value['as_of']=as_of
        value['requested_facts']=dict(kind='missing-date',date=as_of,facts=None,reason='BEYOND_AVAILABLE_DATA')
        value['snapshot']={k:None for k in ('observation_date','open','high','low','close','volume','amount','turnover_rate')}
        value['snapshot'].update(available=False,quality='NOT_CONNECTED',reasons=['EXACT_DATE_MISSING'])
        value['metrics']['returns']=[_missing_fact(f) for f in value['metrics']['returns']]
    encode_response(value)
    return value


def project_stock(generation,config,code,as_of=None,*,comparison_codes=None):
    _check_config(generation,config)
    with projection_generation(generation,policy=config.policy) as bundle:
        return _stock(bundle,generation,config,code,as_of,comparison_codes)


def project_homepage(generation,config,as_of=None):
    _check_config(generation,config)
    with projection_generation(generation,policy=config.policy) as bundle:
        day=_dates(bundle,as_of)
        stocks=[e for e in bundle.entities if e.kind=='STOCK']
        rows=[]
        for e in stocks:
            m=stock_metrics(bundle,e.code,day)
            rows.append(dict(code=e.code,name=e.name,available=m.snapshot.available,close=m.snapshot.close,
                             observation_date=m.snapshot.observation_date,quality=m.snapshot.quality,
                             return_1=_fact(m.returns[0],['series:'+e.code]+_calendar_ids(bundle))))
        graph,details=_graph(bundle,stocks[0].code,day,as_of,[e.code for e in stocks[1:17]]) if stocks else (None,[])
        value=dict(schema_version='provider-homepage.v1',generation_id=generation.generation_id,
            requested_as_of=as_of,as_of=day,actual_data_cutoff=max(p.date for p in bundle.points),
            stocks=rows,theme=None,theme_status='NOT_CONNECTED',graph=graph,factor_details=details,
            sources=_sources(bundle),reference_sources=_reference_sources(bundle),scope='PROVIDER_CONFIGURED_SYMBOLS_NOT_MARKET_WIDE',
            rights=dict(display_enabled=True,rights_status=config.policy.rights_status,restricted=False),
            freshness=dict(stale=bool(as_of and as_of>day),update_failed=False),
            missing=dict(theme='NOT_CONNECTED',news='NOT_CONNECTED',fund_flow='NOT_CONNECTED',business='NOT_CONNECTED'))
        if as_of is not None and as_of>day:
            value['as_of']=as_of
            for row in value['stocks']:
                row.update(available=False,close=None,observation_date=None,quality='NOT_CONNECTED',return_1=_missing_fact(row['return_1']))
        encode_response(value)
        return value
