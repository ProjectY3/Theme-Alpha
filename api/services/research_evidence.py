"""Batch 2 exact-date Evidence aggregation without rules or conclusions."""
from __future__ import annotations

import hashlib
import json
import math
import statistics
from contextlib import closing
from datetime import date
from pathlib import Path

from theme_alpha.api.models.research_evidence import (
    Availability, Batch2CompanyEvidenceDTO, CalculationState, CoverageDTO, CoverageMetricDTO,
    CoverageStatus, EvidenceInputDTO, EvidenceWarningDTO, FactorEvidenceDTO,
    FactorSummaryDTO, PriceEvidenceDTO, RankingDTO, RankingItemDTO, ScoreEvidenceDTO,
    SourceRefDTO, SubjectDTO,
)
from theme_alpha.database.evidence_queries import INDEX_COLUMNS, open_evidence_connection, query_latest_data_date

FACTOR_ORDER=("correlation","technical","overlap","value")
DEFAULT_METHOD_IDS={
    "correlation":"pearson-common-window.v1","technical":"ma-rs-volume.v1",
    "overlap":"configured-concept-coverage.v1","value":"market-cap-size-heuristic.v1",
    "final_weighting":"persisted-weighted-sum.v1","market_classify":"weighted-index-thresholds.v1",
    "rule.MARKET_REGIME_GATE":"market-regime-gate.v1",
    "rule.SAMPLE_SCORE_THRESHOLD":"sample-score-threshold.v1",
    "rule.RELATIVE_RATING_THRESHOLD":"relative-rating-threshold.v1",
    "rule.MA20_POSITION":"ma20-position.v1",
    "rule.DOWNSIDE_RATING_STATE":"downside-rating-state.v1",
    "rule.MA60_POSITION":"ma60-position.v1",
    "rule.SINGLE_DAY_DRAWDOWN":"single-day-drawdown.v1",
    "rule.THREE_DAY_DRAWDOWN":"three-day-drawdown.v1",
}

class EvidenceAggregationError(RuntimeError):
    def __init__(self,code:str,message:str):super().__init__(message);self.code=code

class Batch2EvidenceResult:
    def __init__(self,**values):self.__dict__.update(values)
    def model_dump(self,mode="python"):
        def dump(value):
            if hasattr(value,"model_dump"):return value.model_dump(mode=mode)
            if isinstance(value,list):return [dump(item) for item in value]
            return value
        return {key:dump(value) for key,value in self.__dict__.items()}

def _finite(value):return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
def _metric(expected,observed,source_date):
    status=CoverageStatus.COMPLETE if observed==expected else CoverageStatus.INCOMPLETE
    return CoverageMetricDTO(expected=expected,observed=observed,status=status,source_date=source_date if observed else None)
def _method_registry(method_ids=None):
    registry={**DEFAULT_METHOD_IDS}
    if method_ids:
        unknown=set(method_ids)-set(registry)
        if unknown:raise EvidenceAggregationError("EVIDENCE_METHOD_INVALID","method registry contains an unknown identifier")
        registry.update(method_ids)
    return registry
def build_methodology_fingerprint(scoring,signals,market,theme,concepts,method_ids=None):
    payload={"scoring":scoring,"signals":signals,"market":market,"theme":theme,"concepts":concepts,"methods":_method_registry(method_ids)}
    return hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
def _source(name,resource,fields,day,available,chain=(),source_type="DATABASE"):
    return SourceRefDTO(id=name,source_type=source_type,source_name=name,logical_resource=resource,
        fields=list(fields),source_date=day if available else None,availability=Availability.AVAILABLE if available else Availability.UNAVAILABLE,configured_provider_chain=list(chain),
        observed_source=None,observed_source_availability=Availability.UNAVAILABLE,note="Actual provider is not persisted")
def _correlation_available(pairs,lookback):
    if len(pairs)<lookback*.5 or len(pairs)<10 or not all(_finite(value) for pair in pairs for value in pair):return False
    try:stock_std=statistics.pstdev(value[0] for value in pairs);theme_std=statistics.pstdev(value[1] for value in pairs)
    except (OverflowError,statistics.StatisticsError):return False
    return _finite(stock_std) and stock_std>0 and _finite(theme_std) and theme_std>0

def aggregate_batch2_evidence(db_path:str|Path,theme:str,research_date:date,code:str,theme_config:dict,
        concepts_config:dict,scoring_config:dict,signals_config:dict,market_config:dict,
        *,method_ids:dict|None=None,allow_incomplete_selected:bool=False)->Batch2EvidenceResult:
    methods=_method_registry(method_ids)
    codes=tuple(item["code"] for item in theme_config["stocks"]); names={item["code"]:item["name"] for item in theme_config["stocks"]}
    if code not in codes:raise EvidenceAggregationError("SUBJECT_NOT_FOUND","subject does not belong to configured universe")
    day=research_date.isoformat(); marks=",".join("?" for _ in codes)
    with closing(open_evidence_connection(db_path)) as connection:
        prices=[dict(row) for row in connection.execute(f"SELECT * FROM stock_daily WHERE date=? AND code IN ({marks}) ORDER BY code",(day,*codes))]
        scores=[dict(row) for row in connection.execute(f"SELECT * FROM stock_scores WHERE theme=? AND date=? AND code IN ({marks})",(theme,day,*codes))]
        market=connection.execute(f"SELECT {','.join(INDEX_COLUMNS)} FROM market_status WHERE date=?",(day,)).fetchone()
        theme_index=connection.execute("SELECT index_value FROM theme_index WHERE theme=? AND date=?",(theme,day)).fetchone()
        history_counts={row["code"]:row["count"] for row in connection.execute(
            f"SELECT code,COUNT(*) AS count FROM stock_daily WHERE date<=? AND code IN ({marks}) GROUP BY code",(day,*codes))}
        lookback=scoring_config["correlation"]["lookback_days"]
        recent_rows=[dict(row) for row in connection.execute(
            f"""SELECT s.code,s.date,s.close AS stock_close,s.change_pct AS stock_change,
              t.index_value AS theme_value,t.change_pct AS theme_change
              FROM stock_daily s JOIN (
                SELECT date,index_value,change_pct FROM theme_index WHERE theme=? AND date<=? ORDER BY date DESC LIMIT ?
              ) t ON t.date=s.date WHERE s.code IN ({marks})
              AND s.change_pct IS NOT NULL AND t.change_pct IS NOT NULL""",(theme,day,lookback,*codes))]
        history=[dict(row) for row in connection.execute("SELECT * FROM stock_daily WHERE code=? AND date<=? ORDER BY date",(code,day))]
    by_price={row["code"]:row for row in prices}; by_score={row["code"]:row for row in scores}
    if any(not _finite(row.get("final_score")) for row in scores):raise EvidenceAggregationError("EVIDENCE_NONFINITE_VALUE","persisted final score is not finite")
    recent_pairs={candidate:[] for candidate in codes}
    for row in recent_rows:
        if all(_finite(row[field]) for field in ("stock_close","stock_change","theme_value","theme_change")):
            recent_pairs[row["code"]].append((row["stock_change"],row["theme_change"]))
    ranked=sorted(scores,key=lambda row:(-row["final_score"],row["code"]))
    ranking=[]; weights=scoring_config["weights"]
    score_columns={"correlation":"correlation_score","technical":"tech_score","overlap":"overlap_score","value":"value_score"}
    for rank,row in enumerate(ranked,1):
        factor_values=[row[score_columns[factor]] for factor in FACTOR_ORDER]
        if not all(_finite(value) for value in factor_values):raise EvidenceAggregationError("EVIDENCE_NONFINITE_VALUE","persisted factor score is not finite")
        contributions=[factor_values[index]*weights[{"technical":"tech"}.get(factor,factor)] for index,factor in enumerate(FACTOR_ORDER)]
        if abs(sum(contributions)-row["final_score"])>.01:raise EvidenceAggregationError("EVIDENCE_SCORE_INCONSISTENT","persisted score does not match fixed contributions")
        row_price=by_price.get(row["code"],{}); mapped=bool(concepts_config.get(names[row["code"]]))
        correlation_available=_correlation_available(recent_pairs[row["code"]],lookback)
        availability={"correlation":correlation_available,"technical":history_counts.get(row["code"],0)>=max(scoring_config["tech"]["ma_periods"]),"overlap":mapped,"value":_finite(row_price.get("market_cap")) and row_price["market_cap"]>0}
        for factor,column in (("technical","tech_score"),("value","value_score")):
            if not availability[factor] and abs(float(row[column])-50.0)>.000001:
                raise EvidenceAggregationError("EVIDENCE_FALLBACK_INCONSISTENT","unavailable neutral fallback must preserve the persisted score of 50")
        if not mapped and abs(float(row["overlap_score"]))>.000001:
            raise EvidenceAggregationError("EVIDENCE_OVERLAP_INCONSISTENT","missing concept mapping must preserve the persisted overlap score of zero")
        summaries=[FactorSummaryDTO(id=factor,display_score=row[score_columns[factor]] if availability[factor] else None,contribution=contributions[index],availability=Availability.AVAILABLE if availability[factor] else Availability.UNAVAILABLE) for index,factor in enumerate(FACTOR_ORDER)]
        ranking.append(RankingItemDTO(rank=rank,code=row["code"],name=row["name"] or names[row["code"]],final_score=row["final_score"],rating=row["rating"],rating_basis="RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",factor_summary=summaries))
    selected=by_score.get(code); price=by_price.get(code)
    if (selected is None or price is None) and not allow_incomplete_selected:raise EvidenceAggregationError("EVIDENCE_SNAPSHOT_INCOMPLETE","selected exact-date snapshot is incomplete")
    price_fields=("open","high","low","close","volume","amount","change_pct","turnover")
    if price is not None and any(not _finite(price.get(field)) for field in price_fields):raise EvidenceAggregationError("EVIDENCE_NONFINITE_VALUE","selected price evidence is not finite")
    if price is not None and price.get("market_cap") is not None and not _finite(price.get("market_cap")):
        raise EvidenceAggregationError("EVIDENCE_NONFINITE_VALUE","selected market cap evidence is not finite")
    factors=[]; warnings=[]; concepts=concepts_config.get(names[code])
    common=recent_pairs[code]
    corr_available=_correlation_available(common,lookback)
    definitions=(("correlation","correlation_score",corr_available,CalculationState.DERIVED,"Insufficient common finite return history"),("technical","tech_score",len(history)>=max(scoring_config["tech"]["ma_periods"]),CalculationState.NEUTRAL_FALLBACK,"Fewer than 120 as-of price history points"),("overlap","overlap_score",bool(concepts),CalculationState.NOT_COMPUTED,"No configured concept mapping"),("value","value_score",price is not None and _finite(price.get("market_cap")) and price["market_cap"]>0,CalculationState.NEUTRAL_FALLBACK,"Exact-date market_cap is unavailable"))
    for factor_id,column,available,missing_state,reason in definitions if selected is not None else ():
        stored=float(selected[column]); weight=float(weights[{"technical":"tech"}.get(factor_id,factor_id)]); state=CalculationState.DERIVED if available else missing_state
        inputs={
            "correlation":[("common_return_points",float(len(common)),"rows"),("lookback_days",float(scoring_config["correlation"]["lookback_days"]),"days")],
            "technical":[("history_points",float(len(history)),"rows"),("required_history_points",float(max(scoring_config["tech"]["ma_periods"])),"rows")],
            "overlap":[("concept_count",float(len(concepts or [])),"items"),("mapping_state","configured" if concepts else "missing",None)],
            "value":[("market_cap",float(price["market_cap"]) if price is not None and _finite(price.get("market_cap")) else None,"currency")],
        }[factor_id]
        refs={"correlation":["stock_scores","stock_daily","theme_index"],"technical":["stock_scores","stock_daily"],"overlap":["stock_scores","theme_concepts"],"value":["stock_scores","stock_daily"]}[factor_id]
        factor=FactorEvidenceDTO(id=factor_id,label={"correlation":"Correlation","technical":"Technical","overlap":"Concept Overlap","value":"Scale Heuristic"}[factor_id],stored_score=stored,effective_score=stored,display_score=stored if available else None,weight=weight,contribution=stored*weight,availability=Availability.AVAILABLE if available else Availability.UNAVAILABLE,calculation_state=state,fallback_applied=state==CalculationState.NEUTRAL_FALLBACK,fallback_value=50.0 if state==CalculationState.NEUTRAL_FALLBACK else None,fallback_reason=reason if not available else None,method=methods[factor_id],inputs=[EvidenceInputDTO(name=name,value=value,unit=unit,source_date=research_date,availability=Availability.AVAILABLE if value is not None else Availability.UNAVAILABLE) for name,value,unit in inputs],source_refs=refs)
        factors.append(factor)
        if factor_id=="overlap" and not available:warnings.append(EvidenceWarningDTO(code="CONCEPT_MAPPING_MISSING",message="Configured concept mapping is unavailable",severity="WARNING",source_refs=["theme_concepts"]))
    total=sum(item.contribution or 0 for item in factors)
    if selected is not None and abs(total-selected["final_score"])>.01:raise EvidenceAggregationError("EVIDENCE_SCORE_INCONSISTENT","persisted score does not match fixed contributions")
    selected_rank=next((item.rank for item in ranking if item.code==code),None)
    score=ScoreEvidenceDTO(date=research_date,code=code,name=selected["name"] or names[code],rank=selected_rank,universe_size=len(codes),final_score=selected["final_score"],rating=selected["rating"],rating_basis="RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",factors=factors) if selected is not None else None
    price_dto=PriceEvidenceDTO(date=research_date,open=price["open"],high=price["high"],low=price["low"],close=price["close"],volume=price["volume"],amount=price["amount"],change_pct=price["change_pct"],turnover=price["turnover"],market_cap=price["market_cap"],market_cap_availability=Availability.AVAILABLE if _finite(price["market_cap"]) else Availability.UNAVAILABLE,history_points=len(history),history_start_date=date.fromisoformat(history[0]["date"]) if history else None,history_end_date=research_date) if price is not None else None
    subject=SubjectDTO(code=code,name=names[code],theme=theme,concepts=list(concepts or []),concept_mapping_availability=Availability.AVAILABLE if concepts else Availability.UNAVAILABLE)
    company=Batch2CompanyEvidenceDTO(subject=subject,price=price_dto,score=score) if price_dto is not None and score is not None else Batch2EvidenceResult(subject=subject,price=price_dto,score=score)
    stock_count=len({row["code"] for row in prices if _finite(row.get("close"))});score_count=len({row["code"] for row in scores if _finite(row.get("final_score"))});index_count=sum(_finite(market[column]) for column in INDEX_COLUMNS) if market else 0;theme_count=int(theme_index is not None and _finite(theme_index[0]))
    coverage=CoverageDTO(stock_rows=_metric(len(codes),stock_count,research_date),score_rows=_metric(len(codes),score_count,research_date),market_indices=_metric(5,index_count,research_date),theme_index=_metric(1,theme_count,research_date))
    provenance=[
        _source("stock_scores","stock_scores",("final_score","rating","factor_scores"),research_date,score_count==len(codes)),
        _source("stock_daily","stock_daily",("ohlcv","amount","turnover","market_cap"),research_date,stock_count==len(codes),("eastmoney","sina")),
        _source("market_status","market_status",INDEX_COLUMNS,research_date,index_count==5,("eastmoney","sina")),
        _source("theme_index","theme_index",("index_value","change_pct"),research_date,theme_count==1),
        _source("theme_concepts","concepts.json",("company_name","concepts"),None,isinstance(concepts_config,dict),source_type="CONFIG"),
    ]
    return Batch2EvidenceResult(methodology_fingerprint=build_methodology_fingerprint(scoring_config,signals_config,market_config,theme_config,concepts_config,method_ids),latest_data_date=query_latest_data_date(db_path,codes,research_date),coverage=coverage,ranking=RankingDTO(date=research_date,total=len(ranking),sort="FINAL_SCORE_DESC_CODE_ASC",items=ranking),selected_company=company,warnings=warnings,provenance=provenance)
