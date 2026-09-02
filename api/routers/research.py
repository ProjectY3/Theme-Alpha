"""Honest Batch 1 evidence endpoint: resolve/empty/error contract only."""
import json
import math
import sqlite3
from datetime import date
from pathlib import Path
from uuid import uuid4
from fastapi import APIRouter,Query,Request
from fastapi.responses import JSONResponse
from theme_alpha.api.models.research_evidence import EvidenceDataResponse,EvidenceEmptyResponse,EvidenceErrorDTO,EvidenceResponse,LegalEmptyDTO
from theme_alpha.api.runtime_config import RuntimeConfig
from theme_alpha.config import THEMES_DIR,load_market_config,load_scoring_config,load_signals_config,load_theme_concepts,load_theme_config
from theme_alpha.database.evidence_queries import has_any_evidence,query_available_dates,resolve_latest_complete_date
from theme_alpha.api.services.research_evidence import EvidenceAggregationError
from theme_alpha.api.services.research_workspace import assemble_research_workspace

router=APIRouter()
class EvidenceApiError(Exception):
    def __init__(self,status_code:int,payload:EvidenceErrorDTO): self.status_code=status_code; self.payload=payload
def _error(code,message,retryable=False): return EvidenceErrorDTO(error={"code":code,"message":message,"retryable":retryable,"request_id":str(uuid4())})
async def evidence_error_handler(_request,exc:EvidenceApiError): return JSONResponse(status_code=exc.status_code,content=exc.payload.model_dump(mode="json"))
def _theme_codes(theme):
    theme_file=Path(THEMES_DIR)/theme/"stocks.json"
    if not theme_file.is_file(): raise EvidenceApiError(404,_error("THEME_NOT_FOUND","Requested theme does not exist"))
    try: config=load_theme_config(theme)
    except (OSError,ValueError,json.JSONDecodeError) as exc: raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Theme universe configuration is invalid")) from exc
    if not isinstance(config,dict) or not isinstance(config.get("stocks"),list):raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Theme universe configuration is invalid"))
    stocks=config["stocks"]
    if not stocks or any(not isinstance(x,dict) or set(x).isdisjoint({"code"}) or not isinstance(x.get("code"),str) or len(x["code"])!=6 or not x["code"].isascii() or not x["code"].isdigit() for x in stocks):raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Theme universe configuration is invalid"))
    codes=tuple(x["code"] for x in stocks)
    if len(set(codes))!=len(codes):raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Theme universe configuration is invalid"))
    return codes
def validate_requested_date(requested_date:date|None)->date|None:
    if requested_date is not None and requested_date>date.today(): raise EvidenceApiError(422,_error("INVALID_RESEARCH_DATE","Research date cannot be in the future"))
    return requested_date
def parse_requested_date(raw:str|None)->date|None:
    if raw is None:return None
    try:return validate_requested_date(date.fromisoformat(raw))
    except ValueError as exc:raise EvidenceApiError(422,_error("INVALID_RESEARCH_DATE","Research date must use YYYY-MM-DD")) from exc
def validate_code(code:str|None)->str|None:
    if code is not None and (len(code)!=6 or not code.isascii() or not code.isdigit()):raise EvidenceApiError(422,_error("INVALID_SUBJECT_CODE","Subject code must be six digits"))
    return code
def _validate_batch3_configs(theme_config,concepts,scoring,signals,market):
    ratings={"AAA","AA","A","B","C"}
    finite_number=lambda value:isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
    try:
        weights=scoring["weights"];lookback=scoring["correlation"]["lookback_days"];periods=scoring["tech"]["ma_periods"]
        stocks=theme_config["stocks"];indices=market["indices"]
        valid=(isinstance(stocks,list) and bool(stocks) and all(isinstance(x,dict) and isinstance(x.get("code"),str) and isinstance(x.get("name"),str) for x in stocks)
          and isinstance(concepts,dict) and all(isinstance(k,str) and isinstance(v,list) and all(isinstance(x,str) for x in v) for k,v in concepts.items())
          and isinstance(weights,dict) and all(finite_number(weights[k]) and 0<=weights[k]<=1 for k in ("correlation","tech","overlap","value"))
          and abs(sum(weights[k] for k in ("correlation","tech","overlap","value"))-1)<1e-9
          and isinstance(lookback,int) and not isinstance(lookback,bool) and lookback>0
          and isinstance(periods,list) and bool(periods) and all(isinstance(x,int) and not isinstance(x,bool) and x>0 for x in periods)
          and finite_number(signals["buy"]["min_final_score"]) and signals["buy"]["min_rating"] in ratings
          and isinstance(signals["sell"]["rating_drop_to"],list) and bool(signals["sell"]["rating_drop_to"]) and set(signals["sell"]["rating_drop_to"])<=ratings
          and finite_number(signals["risk"]["single_day_drop_pct"]) and finite_number(signals["risk"]["three_day_drop_pct"])
          and isinstance(indices,dict) and all(key in indices and isinstance(indices[key],dict) and finite_number(indices[key].get("weight")) and indices[key]["weight"]>=0 for key in ("sh","hs300","zz500","zz1000","cyb")))
    except (AttributeError,KeyError,TypeError):valid=False
    if not valid:raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Evidence configuration is invalid"))
def resolve_evidence_request(theme:str,requested_date:date|None,code:str|None,db_path:Path,configured_codes:tuple[str,...],
        theme_config=None,concepts_config=None,scoring_config=None,signals_config=None,market_config=None):
    requested_date=validate_requested_date(requested_date)
    code=validate_code(code)
    if code is not None and code not in configured_codes:raise EvidenceApiError(404,_error("SUBJECT_NOT_FOUND","Requested subject does not belong to the theme"))
    try:
        resolved=requested_date or resolve_latest_complete_date(db_path,theme,configured_codes)
        any_evidence=resolved is not None and has_any_evidence(db_path,theme,resolved,configured_codes)
        available=query_available_dates(db_path,theme,configured_codes)
    except (sqlite3.DatabaseError,OSError) as exc:raise EvidenceApiError(500,_error("EVIDENCE_READ_FAILED","Research evidence could not be read",True)) from exc
    if resolved is None or not any_evidence:
        return EvidenceEmptyResponse(state="empty",data=None,empty=LegalEmptyDTO(code="NO_RESEARCH_SNAPSHOT",message="No exact-date research snapshot is available",requested_theme=theme,requested_date=requested_date,requested_code=code,available_dates=available))
    if theme_config is None:
        raise EvidenceApiError(501,_error("EVIDENCE_AGGREGATION_NOT_IMPLEMENTED","Research evidence aggregation requires explicit approved configuration"))
    _validate_batch3_configs(theme_config,concepts_config,scoring_config,signals_config,market_config)
    try:
        selected=code;code_resolution="EXPLICIT" if code else "TOP_RANKED"
        if selected is None:
            from theme_alpha.database.evidence_queries import query_exact_scores
            rows=query_exact_scores(db_path,theme,resolved,configured_codes)
            finite=[row for row in rows if isinstance(row.get("final_score"),(int,float))]
            selected=sorted(finite,key=lambda row:(-row["final_score"],row["code"]))[0]["code"] if finite else configured_codes[0] if configured_codes else None
            if not finite:code_resolution="CONFIGURED_FALLBACK"
        if selected is None:raise EvidenceAggregationError("EVIDENCE_SNAPSHOT_INCOMPLETE","persisted score snapshot is incomplete")
        data=assemble_research_workspace(db_path,theme,resolved,selected,theme_config,concepts_config or {},scoring_config or {},signals_config or {},market_config or {},requested_date=requested_date,requested_code=code,code_resolution=code_resolution)
    except EvidenceAggregationError as exc:
        status=404 if exc.code=="SUBJECT_NOT_FOUND" else 500
        raise EvidenceApiError(status,_error(exc.code,"Research evidence could not be assembled",status==500)) from exc
    except (sqlite3.DatabaseError,OSError,ValueError,KeyError,TypeError) as exc:
        raise EvidenceApiError(500,_error("EVIDENCE_READ_FAILED","Research evidence could not be read",True)) from exc
    return EvidenceDataResponse(state="data",data=data,empty=None)
@router.get("/{theme}/evidence",response_model=EvidenceResponse,responses={404:{"model":EvidenceErrorDTO},500:{"model":EvidenceErrorDTO},501:{"model":EvidenceErrorDTO}})
def get_research_evidence(request:Request,theme:str,date_:str|None=Query(default=None,alias="date"),code:str|None=Query(default=None)):
    runtime_config=getattr(request.app.state,"runtime_config",None)
    if not isinstance(runtime_config,RuntimeConfig):
        raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Evidence runtime configuration is invalid"))
    db_path=runtime_config.database_path
    try:
        theme_config=load_theme_config(theme);concepts=load_theme_concepts(theme);scoring=load_scoring_config();signals=load_signals_config();market=load_market_config()
    except (OSError,ValueError,json.JSONDecodeError) as exc:raise EvidenceApiError(500,_error("EVIDENCE_CONFIG_INVALID","Evidence configuration is invalid")) from exc
    return resolve_evidence_request(theme,parse_requested_date(date_),validate_code(code),db_path,_theme_codes(theme),theme_config,concepts,scoring,signals,market)
