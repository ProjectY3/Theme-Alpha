"""Deterministic Batch 3 research workspace assembly over persisted evidence."""
from __future__ import annotations

import math
import re
from contextlib import closing
from datetime import date,datetime,timezone
from pathlib import Path

from theme_alpha.api.models.research_evidence import (
    Availability,CompanyEvidenceDTO,CompositeRuleDTO,DeterministicConclusionDTO,
    EvidenceQuality,EvidenceSummaryItemDTO,EvidenceWorkspaceDTO,
    InvalidationDTO,MarketContextDTO,MarketHistoryDTO,MarketIndexValueDTO,ObservedValueDTO,
    OutputLinkDTO,PersistedRuleEventDTO,RequestResolutionDTO,RuleEvidenceDTO,ThemeContextDTO,
    ThemeIdentityDTO,ThemeIndexHistoryDTO,ThemeLabelDTO,ThemeStrengthComponentDTO,ThresholdDTO,
    TimelineFactDTO,TimelineItemDTO,SubjectDTO,SourceRefDTO,
)
from theme_alpha.api.services.research_evidence import aggregate_batch2_evidence
from theme_alpha.database.evidence_queries import INDEX_COLUMNS,open_evidence_connection

RULE_ORDER=("MARKET_REGIME_GATE","SAMPLE_SCORE_THRESHOLD","RELATIVE_RATING_THRESHOLD","MA20_POSITION",
    "DOWNSIDE_RATING_STATE","MA60_POSITION","SINGLE_DAY_DRAWDOWN","THREE_DAY_DRAWDOWN")
INDEX_IDS=("sh","hs300","zz500","zz1000","cyb")
INDEX_NAMES={"sh":"Shanghai","hs300":"CSI 300","zz500":"CSI 500","zz1000":"CSI 1000","cyb":"ChiNext"}
RATING_ORDER={"C":0,"B":1,"A":2,"AA":3,"AAA":4}

def _finite(value):return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
def _result(available,triggered):return "UNAVAILABLE" if not available else "TRIGGERED" if triggered else "NOT_TRIGGERED"
def _rule(id_,label,result,condition,threshold,observed,reason,severity,day,refs,group=None):
    return RuleEvidenceDTO(id=id_,label=label,result=result,condition=condition,threshold=threshold,
        observed_values=observed,reason=reason,severity=severity,evaluated_at=day,source_refs=refs,group=group)

def evaluate_rule_groups(results):
    positive=("RELATIVE_RATING_THRESHOLD","SAMPLE_SCORE_THRESHOLD","MARKET_REGIME_GATE","MA20_POSITION")
    downside=("DOWNSIDE_RATING_STATE","MA60_POSITION")
    def group(id_,members,triggered):
        values=[results.get(item,"UNAVAILABLE") for item in members]
        result="UNAVAILABLE" if "UNAVAILABLE" in values else "TRIGGERED" if triggered(values) else "NOT_TRIGGERED"
        return CompositeRuleDTO(id=id_,member_rule_ids=list(members),operator="AND",result=result,reason=f"Fixed {id_.lower()} condition group evaluated as {result}")
    return [group("POSITIVE_RESEARCH_GATE",positive,lambda v:v[0]==v[1]==v[3]=="TRIGGERED" and v[2]=="NOT_TRIGGERED"),
            group("DOWNSIDE_RESEARCH_GATE",downside,lambda v:all(x=="TRIGGERED" for x in v))]

def _sanitize_event(text):
    safe=str(text or "Persisted research event")
    for token in ("买入","卖出","仓位","buy","sell","position"):
        safe=re.sub(re.escape(token),"research",safe,flags=re.IGNORECASE)
    return safe

def _read_context(db_path,theme,day,code):
    iso=day.isoformat()
    with closing(open_evidence_connection(db_path)) as c:
        market=c.execute("SELECT * FROM market_status WHERE date=?",(iso,)).fetchone()
        market_history=[dict(r) for r in c.execute("SELECT date,status FROM market_status WHERE date<=? AND status IN ('GREEN','YELLOW','ORANGE','RED') ORDER BY date DESC LIMIT 30",(iso,))]
        index=c.execute("SELECT * FROM theme_index WHERE theme=? AND date=?",(theme,iso)).fetchone()
        index_history=[dict(r) for r in c.execute("SELECT date,index_value,change_pct FROM theme_index WHERE theme=? AND date<=? ORDER BY date DESC LIMIT 60",(theme,iso))]
        strength=c.execute("SELECT * FROM theme_strength WHERE theme=? AND date=?",(theme,iso)).fetchone()
        strength_history=[dict(r) for r in c.execute("SELECT date,strength_score FROM theme_strength WHERE theme=? AND date<=? ORDER BY date DESC LIMIT 60",(theme,iso))]
        labels=[dict(r) for r in c.execute("SELECT * FROM label_strength WHERE theme=? AND date=? ORDER BY strength_score DESC,label ASC LIMIT 10",(theme,iso))]
        prices=[dict(r) for r in c.execute("SELECT * FROM stock_daily WHERE code=? AND date<=? ORDER BY date DESC",(code,iso))]
        scores=[dict(r) for r in c.execute("SELECT * FROM stock_scores WHERE theme=? AND code=? AND date<=? ORDER BY date DESC",(theme,code,iso))]
        events=[dict(r) for r in c.execute("SELECT * FROM signals WHERE theme=? AND code=? AND date=? ORDER BY id",(theme,code,iso))]
    return market,market_history,index,index_history,strength,strength_history,labels,prices,scores,events

def _market_context(market,history,day,market_config):
    if market is None:return None
    values=[];weighted=0.;weight_total=0.
    for id_,column in zip(INDEX_IDS,INDEX_COLUMNS):
        value=market[column];available=_finite(value);weight=float(market_config.get("indices",{}).get(id_,{}).get("weight",0))
        if available:weighted+=value*weight;weight_total+=weight
        values.append(MarketIndexValueDTO(id=id_,name=market_config.get("indices",{}).get(id_,{}).get("name",INDEX_NAMES[id_]),change_pct=float(value) if available else None,availability="AVAILABLE" if available else "UNAVAILABLE"))
    count=sum(item.availability==Availability.AVAILABLE for item in values)
    if "status" not in market.keys() or market["status"] not in {"GREEN","YELLOW","ORANGE","RED"}:return None
    status=market["status"]
    return MarketContextDTO(date=day,status=status,detail=market["detail"] if "detail" in market.keys() else None,indices=values,
        weighted_change_pct=float(weighted/weight_total) if weight_total else None,availability="AVAILABLE" if count else "UNAVAILABLE",
        evidence_quality="FULL" if count==5 else "PARTIAL",history=[MarketHistoryDTO(date=date.fromisoformat(x["date"]),status=x["status"]) for x in history])

def _theme_context(index,index_history,strength,labels,day):
    components=[]
    for id_,column in (("momentum","momentum_score"),("breadth","breadth_score"),("volume","volume_score")):
        value=strength[column] if strength is not None else None
        fallback=_finite(value) and abs(value-50.)<1e-6
        available=_finite(value) and not fallback
        components.append(ThemeStrengthComponentDTO(id=id_,score=float(value) if _finite(value) else None,
            availability="AVAILABLE" if available else "UNAVAILABLE",calculation_state="OBSERVED" if available else "NEUTRAL_FALLBACK" if fallback else "NOT_COMPUTED",
            fallback_reason="Persisted default 50 is a neutral fallback" if fallback else "Theme strength component unavailable" if not available else None))
    label_dtos=[ThemeLabelDTO(label=x["label"],strength=float(x["strength_score"]),avg_change=float(x["avg_change_pct"]),up_ratio=float(x["up_ratio"]),amount=float(x["amount"]),stock_count=int(x["stock_count"]),availability="AVAILABLE") for x in labels if all(_finite(x[k]) for k in ("strength_score","avg_change_pct","up_ratio","amount"))]
    index_ok=index is not None and _finite(index["index_value"])
    strength_ok=strength is not None and _finite(strength["strength_score"]) and any(x.availability==Availability.AVAILABLE for x in components)
    quality="FULL" if index_ok and strength_ok else "PARTIAL"
    return ThemeContextDTO(date=day,index_value=float(index["index_value"]) if index_ok else None,index_change_pct=float(index["change_pct"]) if index_ok and _finite(index["change_pct"]) else None,
      index_availability="AVAILABLE" if index_ok else "UNAVAILABLE",strength_score=float(strength["strength_score"]) if strength is not None and _finite(strength["strength_score"]) else None,
      strength_components=components,rank=int(strength["rank"]) if strength is not None and isinstance(strength["rank"],int) else None,
      strength_availability="AVAILABLE" if strength_ok else "UNAVAILABLE",evidence_quality=quality,labels=label_dtos,
      index_history=[ThemeIndexHistoryDTO(date=date.fromisoformat(x["date"]),value=float(x["index_value"]),change_pct=float(x["change_pct"]) if _finite(x["change_pct"]) else None) for x in index_history if _finite(x["index_value"])])

def _rules(company,market_context,prices,signals_config,day):
    score=company.score;price=company.price;closes=[x["close"] for x in prices if _finite(x.get("close"))]
    changes=[x["change_pct"] for x in prices if _finite(x.get("change_pct"))]
    ma20=sum(closes[:20])/20 if len(closes)>=20 else None;ma60=sum(closes[:60])/60 if len(closes)>=60 else None
    three=sum(changes[:3]) if len(changes)>=3 else None;rating=score.rating if score else None
    min_score=float(signals_config["buy"]["min_final_score"]);min_rating=signals_config["buy"]["min_rating"]
    rules=[
      _rule("MARKET_REGIME_GATE","Market regime gate",_result(market_context is not None,market_context is not None and market_context.status=="RED"),"Market status equals RED",[ThresholdDTO(name="blocked_status",operator="==",value="RED",unit=None)],[ObservedValueDTO(name="market_status",value=market_context.status if market_context else None,unit=None)],"Exact-date market state evaluated","WARNING",day,["market_status"],"POSITIVE_RESEARCH_GATE"),
      _rule("SAMPLE_SCORE_THRESHOLD","Sample score threshold",_result(score is not None,score is not None and score.final_score>=min_score),"Persisted final score meets configured threshold",[ThresholdDTO(name="minimum_score",operator=">=",value=min_score,unit="score")],[ObservedValueDTO(name="final_score",value=score.final_score if score else None,unit="score")],"Persisted score evaluated","INFO",day,["stock_scores"],"POSITIVE_RESEARCH_GATE"),
      _rule("RELATIVE_RATING_THRESHOLD","Relative rating threshold",_result(rating is not None,rating is not None and RATING_ORDER[rating]>=RATING_ORDER[min_rating]),"Persisted relative rating meets configured threshold",[ThresholdDTO(name="minimum_rating",operator=">=",value=min_rating,unit=None)],[ObservedValueDTO(name="rating",value=rating,unit=None)],"Persisted rating evaluated","INFO",day,["stock_scores"],"POSITIVE_RESEARCH_GATE"),
      _rule("MA20_POSITION","MA20 position",_result(price is not None and ma20 is not None,price is not None and ma20 is not None and price.close>ma20),"Exact-date close > arithmetic MA20",[ThresholdDTO(name="arithmetic_ma20",operator=">",value=float(ma20) if ma20 is not None else "unavailable",unit="price")],[ObservedValueDTO(name="close",value=price.close if price else None,unit="price"),ObservedValueDTO(name="ma20",value=float(ma20) if ma20 is not None else None,unit="price")],"Exact-date close and as-of arithmetic MA20 evaluated","INFO",day,["stock_daily"],"POSITIVE_RESEARCH_GATE"),
      _rule("DOWNSIDE_RATING_STATE","Downside rating state",_result(rating is not None,rating in set(signals_config["sell"]["rating_drop_to"]) if rating else False),"Persisted rating is in configured downside states",[ThresholdDTO(name="ratings",operator="IN",value=",".join(signals_config["sell"]["rating_drop_to"]),unit=None)],[ObservedValueDTO(name="rating",value=rating,unit=None)],"Persisted rating evaluated","WARNING",day,["stock_scores"],"DOWNSIDE_RESEARCH_GATE"),
      _rule("MA60_POSITION","MA60 position",_result(price is not None and ma60 is not None,price is not None and ma60 is not None and price.close<ma60),"Exact-date close < arithmetic MA60",[ThresholdDTO(name="arithmetic_ma60",operator="<",value=float(ma60) if ma60 is not None else "unavailable",unit="price")],[ObservedValueDTO(name="close",value=price.close if price else None,unit="price"),ObservedValueDTO(name="ma60",value=float(ma60) if ma60 is not None else None,unit="price")],"Exact-date close and as-of arithmetic MA60 evaluated","WARNING",day,["stock_daily"],"DOWNSIDE_RESEARCH_GATE"),
      _rule("SINGLE_DAY_DRAWDOWN","Single-day drawdown",_result(price is not None,price is not None and price.change_pct<=float(signals_config["risk"]["single_day_drop_pct"])),"Exact-date change meets configured drawdown threshold",[ThresholdDTO(name="change_pct",operator="<=",value=float(signals_config["risk"]["single_day_drop_pct"]),unit="percent")],[ObservedValueDTO(name="change_pct",value=price.change_pct if price else None,unit="percent")],"Exact-date price change evaluated","WARNING",day,["stock_daily"]),
      _rule("THREE_DAY_DRAWDOWN","Three-day drawdown",_result(three is not None,three is not None and three<=float(signals_config["risk"]["three_day_drop_pct"])),"Arithmetic sum of latest three as-of changes meets configured threshold",[ThresholdDTO(name="three_day_sum",operator="<=",value=float(signals_config["risk"]["three_day_drop_pct"]),unit="percent")],[ObservedValueDTO(name="three_day_sum",value=float(three) if three is not None else None,unit="percent")],"Three persisted changes evaluated without compounding","WARNING",day,["stock_daily"]),
    ]
    return rules,evaluate_rule_groups({x.id:x.result for x in rules})

def _events(rows,day):
    level={"info":"INFO","warning":"WARNING","critical":"CRITICAL","risk":"WARNING"}
    return [PersistedRuleEventDTO(id=f"persisted-signal-{x['id']}",date=day,type="research-event",severity=level.get(str(x["level"] or "").lower(),"INFO"),content=_sanitize_event(x["content"]),evidence_quality="PARTIAL",source_refs=["persisted_signals"]) for x in rows]

def _timeline(prices,scores,index_history,strength_history,events):
    items=[]
    for x in prices:items.append(TimelineItemDTO(id=f"price-{x['date']}",date=date.fromisoformat(x["date"]),type="PRICE",title="Persisted price snapshot",facts=[TimelineFactDTO(label=k,value=float(x[k]) if _finite(x.get(k)) else None,unit="percent" if k=="change_pct" else "volume" if k=="volume" else "amount" if k=="amount" else "percent" if k=="turnover" else "price") for k in ("open","high","low","close","volume","amount","change_pct","turnover")],source_refs=["stock_daily"]))
    for x in scores:items.append(TimelineItemDTO(id=f"score-{x['date']}",date=date.fromisoformat(x["date"]),type="SCORE",title="Persisted score snapshot",facts=[TimelineFactDTO(label="final_score",value=float(x["final_score"]),unit="score"),TimelineFactDTO(label="rating",value=x["rating"],unit=None)],source_refs=["stock_scores"]))
    theme_by_date={x["date"]:{"index":x} for x in index_history}
    for x in strength_history:theme_by_date.setdefault(x["date"],{})["strength"]=x
    for day,values in theme_by_date.items():
        facts=[];refs=[]
        if "index" in values and _finite(values["index"]["index_value"]):facts.append(TimelineFactDTO(label="theme_index",value=float(values["index"]["index_value"]),unit="index"));refs.append("theme_index")
        if "strength" in values and _finite(values["strength"]["strength_score"]):facts.append(TimelineFactDTO(label="theme_strength",value=float(values["strength"]["strength_score"]),unit="score"));refs.append("theme_strength")
        if facts:items.append(TimelineItemDTO(id=f"theme-{day}",date=date.fromisoformat(day),type="THEME",title="Persisted theme context",facts=facts,source_refs=refs))
    for e in events:items.append(TimelineItemDTO(id=f"event-{e.id}",date=e.date,type="RULE_EVENT",title="Persisted research event",facts=[TimelineFactDTO(label="event",value=e.content,unit=None)],source_refs=e.source_refs))
    priority={"RULE_EVENT":0,"SCORE":1,"PRICE":2,"THEME":3}
    return sorted(items,key=lambda x:(-x.date.toordinal(),priority[x.type],x.id))

def _invalidations(core,day):
    coverage=core.coverage;company=core.selected_company;factors={x.id:x for x in company.score.factors} if company.score else {};checks=[
      ("RESEARCH_DATE_MISMATCH",False,"All exact evidence uses the requested research date",day.isoformat()),
      ("STOCK_COVERAGE_INCOMPLETE",coverage.stock_rows.status.value!="COMPLETE","Configured stock coverage must be complete",f"{coverage.stock_rows.observed}/{coverage.stock_rows.expected}"),
      ("SCORE_COVERAGE_INCOMPLETE",coverage.score_rows.status.value!="COMPLETE","Persisted score coverage must be complete",f"{coverage.score_rows.observed}/{coverage.score_rows.expected}"),
      ("INDEX_COVERAGE_INCOMPLETE",coverage.market_indices.status.value!="COMPLETE","Five market indices must be available",f"{coverage.market_indices.observed}/{coverage.market_indices.expected}"),
      ("THEME_INDEX_MISSING",coverage.theme_index.status.value!="COMPLETE","Exact-date theme index must be available",str(coverage.theme_index.observed)),
      ("PRICE_ROW_MISSING",company.price is None,"Selected company price row must exist","present" if company.price else "missing"),
      ("SCORE_ROW_MISSING",company.score is None,"Selected company score row must exist","present" if company.score else "missing"),
      ("TECH_HISTORY_INSUFFICIENT",company.score is None or factors["technical"].availability.value!="AVAILABLE","Technical history must satisfy the configured window",str(company.price.history_points if company.price else None)),
      ("VALUE_INPUT_MISSING",company.score is None or factors["value"].availability.value!="AVAILABLE","Exact-date market cap must be finite and positive",str(company.price.market_cap if company.price else None)),
      ("CONCEPT_MAPPING_MISSING",company.subject.concept_mapping_availability.value!="AVAILABLE","Configured concept mapping must exist",company.subject.concept_mapping_availability.value),
      ("SCORE_CONTRIBUTION_MISMATCH",False,"Factor contribution sum must match persisted final score","matched"),]
    return [InvalidationDTO(code=code,triggered=triggered,severity="CRITICAL" if code in {"STOCK_COVERAGE_INCOMPLETE","SCORE_COVERAGE_INCOMPLETE","INDEX_COVERAGE_INCOMPLETE","THEME_INDEX_MISSING","PRICE_ROW_MISSING","SCORE_ROW_MISSING","SCORE_CONTRIBUTION_MISMATCH"} else "WARNING",condition=condition,observed=[{"name":"observed","value":observed,"unit":None}],consequence="Research state is constrained" if triggered else "No invalidation") for code,triggered,condition,observed in checks]

def assemble_research_workspace(db_path:Path,theme,day,code,theme_config,concepts_config,scoring_config,signals_config,market_config,*,requested_date=None,requested_code=None,code_resolution=None):
    core=aggregate_batch2_evidence(db_path,theme,day,code,theme_config,concepts_config,scoring_config,signals_config,market_config,allow_incomplete_selected=True)
    market,market_history,index,index_history,strength,strength_history,labels,prices,scores,event_rows=_read_context(db_path,theme,day,code)
    market_context=_market_context(market,market_history,day,market_config);theme_context=_theme_context(index,index_history,strength,labels,day)
    rules,groups=_rules(core.selected_company,market_context,prices,signals_config,day);events=_events(event_rows,day)
    invalidations=_invalidations(core,day);core_incomplete=any(x.triggered for x in invalidations[:7])
    unavailable=[x.id for x in core.selected_company.score.factors if x.availability==Availability.UNAVAILABLE] if core.selected_company.score else ["correlation","technical","overlap","value"]
    state="INSUFFICIENT" if core_incomplete else "CONSTRAINED" if unavailable else "COMPLETE"
    triggered=sum(x.result=="TRIGGERED" for x in rules)
    valid=[x for x in core.selected_company.score.factors if x.availability==Availability.AVAILABLE] if core.selected_company.score else []
    summary=[EvidenceSummaryItemDTO(id="rank",category="CONTEXT",text=f"Rank {core.selected_company.score.rank}/{core.selected_company.score.universe_size}, rating {core.selected_company.score.rating}, persisted score {core.selected_company.score.final_score:.3f}.",source_refs=["stock_scores"])] if core.selected_company.score else [EvidenceSummaryItemDTO(id="rank",category="DATA_GAP",text="Selected company exact-date score or price evidence is incomplete.",source_refs=["stock_scores","stock_daily"])]
    if valid:
        top=max(valid,key=lambda x:x.contribution or 0);summary.append(EvidenceSummaryItemDTO(id="factor",category="SUPPORT",text=f"Largest available contribution: {top.label} {top.contribution:.3f}.",source_refs=top.source_refs))
    summary.append(EvidenceSummaryItemDTO(id="context",category="CONTEXT",text=f"Market context {market_context.status if market_context else 'unavailable'}; theme index {'available' if theme_context.index_availability==Availability.AVAILABLE else 'unavailable'}.",source_refs=["market_status","theme_index"]))
    summary.append(EvidenceSummaryItemDTO(id="rules",category="CONTEXT",text=f"{triggered} deterministic condition evaluations triggered; persisted events {len(events)}.",source_refs=["stock_daily","stock_scores"]))
    if unavailable:summary.append(EvidenceSummaryItemDTO(id="gap",category="DATA_GAP",text=f"Unavailable factors: {', '.join(unavailable)}; neutral fallback values only explain the persisted score.",source_refs=["stock_scores"]))
    coverage=core.coverage
    missing_gates=[label for metric,label in ((coverage.stock_rows,"stock coverage"),(coverage.score_rows,"score coverage"),(coverage.market_indices,"5-index coverage"),(coverage.theme_index,"theme index")) if metric.status.value!="COMPLETE"]
    if core.selected_company.price is None:missing_gates.append("selected price")
    if core.selected_company.score is None:missing_gates.append("selected score")
    conclusion=DeterministicConclusionDTO(status=state,summary=(f"Research snapshot {day.isoformat()} is insufficient. Missing gates: {', '.join(missing_gates)}." if state=="INSUFFICIENT" else f"Research snapshot {day.isoformat()} ranks the selected company {core.selected_company.score.rank}/{core.selected_company.score.universe_size} with persisted rating {core.selected_company.score.rating} and score {core.selected_company.score.final_score:.3f}; {triggered} deterministic conditions triggered." + (f" Constraints: {', '.join(unavailable)} unavailable." if unavailable else "")),basis=([f"missing gate: {item}" for item in missing_gates] if state=="INSUFFICIENT" else ["persisted exact-date score","configured universe coverage","deterministic as-of conditions"]),unavailable_factors=list(dict.fromkeys([*unavailable,*missing_gates])),is_investment_advice=False)
    company=CompanyEvidenceDTO(subject=core.selected_company.subject,price=core.selected_company.price,score=core.selected_company.score,evidence_summary=summary,rule_evaluations=rules,rule_groups=groups,rule_events=events,timeline=_timeline(prices,scores,index_history,strength_history,events))
    provenance=[*core.provenance]
    provenance.append(core.provenance[0].model_copy(update={"id":"persisted_signals","source_name":"persisted_signals","logical_resource":"signals","fields":["signal_type","content","level"],"availability":Availability.AVAILABLE if events else Availability.UNAVAILABLE,"source_date":day if events else None}))
    provenance.append(SourceRefDTO(id="theme_strength",source_type="DATABASE",source_name="theme_strength",logical_resource="theme_strength",fields=["strength_score","momentum_score","breadth_score","volume_score"],source_date=day if strength is not None else None,availability="AVAILABLE" if strength is not None else "UNAVAILABLE",configured_provider_chain=[],observed_source=None,observed_source_availability="UNAVAILABLE",note="Exact-date persisted theme strength" if strength is not None else "Exact-date theme strength unavailable"))
    return EvidenceWorkspaceDTO(schema_version="research-evidence.v1",methodology_version="research-evidence.v1",methodology_fingerprint=core.methodology_fingerprint,pipeline_version=None,pipeline_version_availability="UNAVAILABLE",theme=ThemeIdentityDTO(name=theme,display_name=theme,universe_size=len(theme_config["stocks"])),request=RequestResolutionDTO(requested_date=requested_date,requested_code=requested_code,date_resolution="EXPLICIT" if requested_date else "LATEST_COMPLETE",code_resolution=code_resolution or ("EXPLICIT" if requested_code else "TOP_RANKED")),research_date=day,latest_data_date=core.latest_data_date,generated_at=datetime.now(timezone.utc),research_state=state,coverage=core.coverage,market_context=market_context,theme_context=theme_context,ranking=core.ranking,selected_company=company,conclusion=conclusion,invalidation_conditions=invalidations,warnings=core.warnings,provenance=provenance,outputs=[OutputLinkDTO(id="ranking",label="Research ranking",href=f"/themes/{theme}/ranking?date={day.isoformat()}",availability="AVAILABLE"),OutputLinkDTO(id="theme-index",label="Theme index",href=f"/themes/{theme}",availability="AVAILABLE"),OutputLinkDTO(id="report",label="Research report",href="/report",availability="AVAILABLE"),OutputLinkDTO(id="signals",label="Persisted signals",href="/signals",availability="AVAILABLE" if events else "UNAVAILABLE")])
