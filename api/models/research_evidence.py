"""Strict DTO contract for research evidence."""
from __future__ import annotations
from datetime import date, datetime
from enum import Enum
from typing import Annotated, Literal, Union
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt, StrictStr, model_validator

class StrictDTO(BaseModel):
    # Keep JSON-native enum/date parsing for FastAPI responses while making
    # scalar DTO fields explicit about coercion at their declarations.
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
class Availability(str, Enum): AVAILABLE="AVAILABLE"; UNAVAILABLE="UNAVAILABLE"; NOT_APPLICABLE="NOT_APPLICABLE"
class CalculationState(str, Enum): OBSERVED="OBSERVED"; DERIVED="DERIVED"; NEUTRAL_FALLBACK="NEUTRAL_FALLBACK"; NOT_COMPUTED="NOT_COMPUTED"
class CoverageStatus(str, Enum): COMPLETE="COMPLETE"; INCOMPLETE="INCOMPLETE"; UNAVAILABLE="UNAVAILABLE"
class EvidenceQuality(str, Enum): FULL="FULL"; PARTIAL="PARTIAL"
Severity=Literal["INFO","WARNING","CRITICAL"]
Rating=Literal["AAA","AA","A","B","C"]
GroupId=Literal["POSITIVE_RESEARCH_GATE","DOWNSIDE_RESEARCH_GATE"]
FactorId=Literal["correlation","technical","overlap","value"]
REQUIRED_FACTOR_IDS=("correlation","technical","overlap","value")
REQUIRED_RULE_IDS=("MARKET_REGIME_GATE","SAMPLE_SCORE_THRESHOLD","RELATIVE_RATING_THRESHOLD","MA20_POSITION","DOWNSIDE_RATING_STATE","MA60_POSITION","SINGLE_DAY_DRAWDOWN","THREE_DAY_DRAWDOWN")
REQUIRED_GROUP_IDS=("POSITIVE_RESEARCH_GATE","DOWNSIDE_RESEARCH_GATE")
REQUIRED_GROUP_MEMBERS={
    "POSITIVE_RESEARCH_GATE":("RELATIVE_RATING_THRESHOLD","SAMPLE_SCORE_THRESHOLD","MARKET_REGIME_GATE","MA20_POSITION"),
    "DOWNSIDE_RESEARCH_GATE":("DOWNSIDE_RATING_STATE","MA60_POSITION"),
}

def validate_as_of_dates(research_date:date,latest_data_date:date|None)->date|None:
    if latest_data_date is not None and latest_data_date>research_date: raise ValueError("latest_data_date cannot look beyond research_date")
    return latest_data_date

class EvidenceInputDTO(StrictDTO):
    name:StrictStr; value:StrictFloat|StrictStr|None; unit:StrictStr|None; source_date:date|None; availability:Availability
class FactorEvidenceDTO(StrictDTO):
    id:FactorId; label:StrictStr; stored_score:StrictFloat|None; effective_score:StrictFloat|None; display_score:StrictFloat|None
    weight:StrictFloat; contribution:StrictFloat|None; availability:Availability; calculation_state:CalculationState
    fallback_applied:StrictBool; fallback_value:StrictFloat|None; fallback_reason:StrictStr|None; method:StrictStr
    inputs:list[EvidenceInputDTO]; source_refs:list[StrictStr]
    @model_validator(mode="after")
    def fallback_contract(self):
        if self.calculation_state==CalculationState.NEUTRAL_FALLBACK and (self.availability!=Availability.UNAVAILABLE or self.display_score is not None): raise ValueError("neutral fallback must remain visibly unavailable")
        return self
class ThresholdDTO(StrictDTO): name:StrictStr; operator:StrictStr; value:StrictFloat|StrictStr; unit:StrictStr|None
class ObservedValueDTO(StrictDTO): name:StrictStr; value:StrictFloat|StrictStr|None; unit:StrictStr|None
class RuleEvidenceDTO(StrictDTO):
    id:str; label:str; result:Literal["TRIGGERED","NOT_TRIGGERED","UNAVAILABLE","NOT_APPLICABLE"]; condition:str
    threshold:list[ThresholdDTO]; observed_values:list[ObservedValueDTO]; reason:str; severity:Severity
    evaluated_at:date; source_refs:list[str]; group:GroupId|None
class CompositeRuleDTO(StrictDTO):
    id:GroupId; member_rule_ids:list[str]; operator:Literal["AND"]; result:Literal["TRIGGERED","NOT_TRIGGERED","UNAVAILABLE"]; reason:str
    @model_validator(mode="after")
    def fixed_members(self):
        if tuple(self.member_rule_ids)!=REQUIRED_GROUP_MEMBERS[self.id]: raise ValueError("composite rule members do not match the fixed contract")
        return self
class ThemeIdentityDTO(StrictDTO): name:StrictStr; display_name:StrictStr; universe_size:StrictInt
class CoverageMetricDTO(StrictDTO): expected:StrictInt; observed:StrictInt; status:CoverageStatus; source_date:date|None
class CoverageDTO(StrictDTO): stock_rows:CoverageMetricDTO; score_rows:CoverageMetricDTO; market_indices:CoverageMetricDTO; theme_index:CoverageMetricDTO
class MarketIndexValueDTO(StrictDTO): id:Literal["sh","hs300","zz500","zz1000","cyb"]; name:StrictStr; change_pct:StrictFloat|None; availability:Availability
class MarketHistoryDTO(StrictDTO): date:date; status:Literal["GREEN","YELLOW","ORANGE","RED"]
class MarketContextDTO(StrictDTO):
    date:date; status:Literal["GREEN","YELLOW","ORANGE","RED"]; detail:str|None; indices:list[MarketIndexValueDTO]
    weighted_change_pct:StrictFloat|None; availability:Availability; evidence_quality:EvidenceQuality; history:list[MarketHistoryDTO]
    @model_validator(mode="after")
    def fixed_indices(self):
        if tuple(x.id for x in self.indices)!=("sh","hs300","zz500","zz1000","cyb"): raise ValueError("indices must be the fixed ordered five")
        return self
class ThemeLabelDTO(StrictDTO): label:StrictStr; strength:StrictFloat; avg_change:StrictFloat; up_ratio:StrictFloat; amount:StrictFloat; stock_count:StrictInt; availability:Availability
class ThemeStrengthComponentDTO(StrictDTO): id:Literal["momentum","breadth","volume"]; score:StrictFloat|None; availability:Availability; calculation_state:CalculationState; fallback_reason:StrictStr|None
class ThemeIndexHistoryDTO(StrictDTO): date:date; value:StrictFloat; change_pct:StrictFloat|None
class ThemeContextDTO(StrictDTO):
    date:date; index_value:StrictFloat|None; index_change_pct:StrictFloat|None; index_availability:Availability
    strength_score:StrictFloat|None; strength_components:list[ThemeStrengthComponentDTO]; rank:StrictInt|None
    strength_availability:Availability; evidence_quality:EvidenceQuality; labels:list[ThemeLabelDTO]; index_history:list[ThemeIndexHistoryDTO]
    @model_validator(mode="after")
    def fixed_components(self):
        if tuple(x.id for x in self.strength_components)!=("momentum","breadth","volume") or len(self.labels)>10: raise ValueError("invalid theme component contract")
        return self
class FactorSummaryDTO(StrictDTO): id:FactorId; display_score:StrictFloat|None; contribution:StrictFloat|None; availability:Availability
class RankingItemDTO(StrictDTO):
    rank:StrictInt; code:StrictStr; name:StrictStr; final_score:StrictFloat; rating:Rating; rating_basis:Literal["RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE"]; factor_summary:list[FactorSummaryDTO]
    @model_validator(mode="after")
    def fixed_factor_summary(self):
        if tuple(x.id for x in self.factor_summary)!=REQUIRED_FACTOR_IDS: raise ValueError("factor summary must be the fixed ordered four")
        return self
class RankingDTO(StrictDTO): date:date; total:StrictInt; sort:Literal["FINAL_SCORE_DESC_CODE_ASC"]; items:list[RankingItemDTO]
class SubjectDTO(StrictDTO): code:StrictStr; name:StrictStr; theme:StrictStr; concepts:list[StrictStr]; concept_mapping_availability:Availability
class PriceEvidenceDTO(StrictDTO):
    date:date; open:StrictFloat; high:StrictFloat; low:StrictFloat; close:StrictFloat; volume:StrictFloat; amount:StrictFloat
    change_pct:StrictFloat; turnover:StrictFloat; market_cap:StrictFloat|None; market_cap_availability:Availability
    history_points:StrictInt; history_start_date:date|None; history_end_date:date
class ScoreEvidenceDTO(StrictDTO):
    date:date; code:StrictStr; name:StrictStr; rank:StrictInt; universe_size:StrictInt; final_score:StrictFloat; rating:Rating
    rating_basis:Literal["RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE"]; factors:list[FactorEvidenceDTO]
    @model_validator(mode="after")
    def fixed_factors(self):
        if tuple(x.id for x in self.factors)!=REQUIRED_FACTOR_IDS: raise ValueError("factors must be the fixed ordered four")
        return self
class Batch2CompanyEvidenceDTO(StrictDTO):
    subject:SubjectDTO; price:PriceEvidenceDTO; score:ScoreEvidenceDTO
class EvidenceSummaryItemDTO(StrictDTO): id:str; category:Literal["SUPPORT","CONSTRAINT","DATA_GAP","CONTEXT"]; text:str; source_refs:list[str]
class PersistedRuleEventDTO(StrictDTO): id:str; date:date; type:str; severity:Severity; content:str; evidence_quality:EvidenceQuality; source_refs:list[str]
class TimelineFactDTO(StrictDTO): label:StrictStr; value:StrictFloat|StrictStr|None; unit:StrictStr|None
class TimelineItemDTO(StrictDTO): id:str; date:date; type:Literal["PRICE","SCORE","THEME","RULE_EVENT"]; title:str; facts:list[TimelineFactDTO]; source_refs:list[str]
class CompanyEvidenceDTO(StrictDTO):
    subject:SubjectDTO; price:PriceEvidenceDTO|None; score:ScoreEvidenceDTO|None; evidence_summary:list[EvidenceSummaryItemDTO]
    rule_evaluations:list[RuleEvidenceDTO]; rule_groups:list[CompositeRuleDTO]; rule_events:list[PersistedRuleEventDTO]; timeline:list[TimelineItemDTO]
    @model_validator(mode="after")
    def fixed_rules(self):
        if tuple(x.id for x in self.rule_evaluations)!=REQUIRED_RULE_IDS or tuple(x.id for x in self.rule_groups)!=REQUIRED_GROUP_IDS: raise ValueError("invalid fixed rule contract")
        return self
class InvalidationObservedDTO(StrictDTO): name:StrictStr; value:StrictFloat|StrictStr|StrictBool|None; unit:StrictStr|None
class InvalidationDTO(StrictDTO):
    code:Literal["RESEARCH_DATE_MISMATCH","STOCK_COVERAGE_INCOMPLETE","SCORE_COVERAGE_INCOMPLETE","INDEX_COVERAGE_INCOMPLETE","THEME_INDEX_MISSING","PRICE_ROW_MISSING","SCORE_ROW_MISSING","TECH_HISTORY_INSUFFICIENT","VALUE_INPUT_MISSING","CONCEPT_MAPPING_MISSING","SCORE_CONTRIBUTION_MISMATCH"]
    triggered:StrictBool; severity:Severity; condition:StrictStr; observed:list[InvalidationObservedDTO]; consequence:StrictStr
class EvidenceWarningDTO(StrictDTO): code:str; message:str; severity:Severity; source_refs:list[str]
class OutputLinkDTO(StrictDTO): id:Literal["ranking","theme-index","report","signals"]; label:str; href:str; availability:Availability
class DeterministicConclusionDTO(StrictDTO):
    status:Literal["COMPLETE","CONSTRAINED","INSUFFICIENT"]; summary:str; basis:list[str]; unavailable_factors:list[str]; is_investment_advice:StrictBool
    @model_validator(mode="after")
    def not_investment_advice(self):
        if self.is_investment_advice: raise ValueError("research evidence must not be investment advice")
        return self
class SourceRefDTO(StrictDTO):
    id:str; source_type:Literal["DATABASE","CONFIG","DERIVED"]; source_name:str; logical_resource:str; fields:list[str]
    source_date:date|None; availability:Availability; configured_provider_chain:list[str]; observed_source:str|None
    observed_source_availability:Availability; note:str|None
class RequestResolutionDTO(StrictDTO): requested_date:date|None; requested_code:str|None; date_resolution:Literal["EXPLICIT","LATEST_COMPLETE"]; code_resolution:Literal["EXPLICIT","TOP_RANKED","CONFIGURED_FALLBACK"]
class EvidenceWorkspaceDTO(StrictDTO):
    schema_version:Literal["research-evidence.v1"]; methodology_version:Literal["research-evidence.v1"]; methodology_fingerprint:str
    pipeline_version:str|None; pipeline_version_availability:Availability; theme:ThemeIdentityDTO; request:RequestResolutionDTO
    research_date:date; latest_data_date:date|None; generated_at:datetime; research_state:Literal["COMPLETE","CONSTRAINED","INSUFFICIENT"]
    coverage:CoverageDTO; market_context:MarketContextDTO|None; theme_context:ThemeContextDTO|None; ranking:RankingDTO
    selected_company:CompanyEvidenceDTO; conclusion:DeterministicConclusionDTO; invalidation_conditions:list[InvalidationDTO]
    warnings:list[EvidenceWarningDTO]; provenance:list[SourceRefDTO]; outputs:list[OutputLinkDTO]
    @model_validator(mode="after")
    def no_future_as_of(self):
        validate_as_of_dates(self.research_date,self.latest_data_date)
        if self.generated_at.tzinfo is None or self.generated_at.utcoffset() is None or self.generated_at.utcoffset().total_seconds()!=0: raise ValueError("generated_at must be timezone-aware UTC")
        nested_dates=[]
        for metric in (self.coverage.stock_rows,self.coverage.score_rows,self.coverage.market_indices,self.coverage.theme_index): nested_dates.append(metric.source_date)
        if self.market_context:
            nested_dates.extend([self.market_context.date,*(item.date for item in self.market_context.history)])
        if self.theme_context:
            nested_dates.extend([self.theme_context.date,*(item.date for item in self.theme_context.index_history)])
        nested_dates.extend([self.ranking.date,self.selected_company.price.date if self.selected_company.price else None,self.selected_company.price.history_start_date if self.selected_company.price else None,self.selected_company.price.history_end_date if self.selected_company.price else None,self.selected_company.score.date if self.selected_company.score else None])
        if self.selected_company.score:
            nested_dates.extend(input_.source_date for factor in self.selected_company.score.factors for input_ in factor.inputs)
        nested_dates.extend(item.evaluated_at for item in self.selected_company.rule_evaluations)
        nested_dates.extend(item.date for item in self.selected_company.rule_events)
        nested_dates.extend(item.date for item in self.selected_company.timeline)
        nested_dates.extend(item.source_date for item in self.provenance)
        if any(item is not None and item>self.research_date for item in nested_dates): raise ValueError("nested evidence date cannot look beyond research_date")
        return self
class LegalEmptyDTO(StrictDTO): code:Literal["NO_RESEARCH_SNAPSHOT"]; message:str; requested_theme:str; requested_date:date|None; requested_code:str|None; available_dates:list[date]
class EvidenceDataResponse(StrictDTO): state:Literal["data"]; data:EvidenceWorkspaceDTO; empty:None
class EvidenceEmptyResponse(StrictDTO): state:Literal["empty"]; data:None; empty:LegalEmptyDTO
EvidenceResponse=Annotated[Union[EvidenceDataResponse,EvidenceEmptyResponse],Field(discriminator="state")]
class EvidenceErrorDetailDTO(StrictDTO): code:StrictStr; message:StrictStr; retryable:StrictBool; request_id:StrictStr
class EvidenceErrorDTO(StrictDTO): error:EvidenceErrorDetailDTO
