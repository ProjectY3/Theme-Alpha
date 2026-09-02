export const AVAILABILITY = ["AVAILABLE", "UNAVAILABLE", "NOT_APPLICABLE"] as const;
export type Availability = (typeof AVAILABILITY)[number];
export type CalculationState = "OBSERVED" | "DERIVED" | "NEUTRAL_FALLBACK" | "NOT_COMPUTED";
export type ResearchState = "COMPLETE" | "CONSTRAINED" | "INSUFFICIENT";
export const FACTOR_IDS = ["correlation", "technical", "overlap", "value"] as const;
export const RULE_IDS = ["MARKET_REGIME_GATE", "SAMPLE_SCORE_THRESHOLD", "RELATIVE_RATING_THRESHOLD", "MA20_POSITION", "DOWNSIDE_RATING_STATE", "MA60_POSITION", "SINGLE_DAY_DRAWDOWN", "THREE_DAY_DRAWDOWN"] as const;
export const GROUP_IDS = ["POSITIVE_RESEARCH_GATE", "DOWNSIDE_RESEARCH_GATE"] as const;
export const INDEX_IDS = ["sh", "hs300", "zz500", "zz1000", "cyb"] as const;
export const EVIDENCE_ANCHORS = ["ranking", "market-context", "evidence-summary", "score-decomposition", "triggered-rules", "timeline", "conclusion", "provenance", "research-outputs"] as const;
export type EvidenceAnchor = (typeof EVIDENCE_ANCHORS)[number];
export interface CoverageMetric {
    expected: number;
    observed: number;
    status: "COMPLETE" | "INCOMPLETE" | "UNAVAILABLE";
    source_date: string | null;
}
export interface FactorSummary {
    id: (typeof FACTOR_IDS)[number];
    display_score: number | null;
    contribution: number | null;
    availability: Availability;
}
export interface FactorEvidence {
    id: (typeof FACTOR_IDS)[number];
    label: string;
    stored_score: number | null;
    effective_score: number | null;
    display_score: number | null;
    weight: number;
    contribution: number | null;
    availability: Availability;
    calculation_state: CalculationState;
    fallback_applied: boolean;
    fallback_value: number | null;
    fallback_reason: string | null;
    method: string;
    inputs: Array<{
        name: string;
        value: number | string | null;
        unit: string | null;
        source_date: string | null;
        availability: Availability;
    }>;
    source_refs: string[];
}
export interface RankingItem {
    rank: number;
    code: string;
    name: string;
    final_score: number;
    rating: "AAA" | "AA" | "A" | "B" | "C";
    rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE";
    factor_summary: FactorSummary[];
}
export interface EvidenceInput {
    name: string;
    value: number | string | null;
    unit: string | null;
    source_date: string | null;
    availability: Availability;
}
export interface Threshold {
    name: string;
    operator: string;
    value: number | string;
    unit: string | null;
}
export interface ObservedValue {
    name: string;
    value: number | string | null;
    unit: string | null;
}
export interface RuleEvidence {
    id: (typeof RULE_IDS)[number];
    label: string;
    result: "TRIGGERED" | "NOT_TRIGGERED" | "UNAVAILABLE" | "NOT_APPLICABLE";
    condition: string;
    threshold: Threshold[];
    observed_values: ObservedValue[];
    reason: string;
    severity: "INFO" | "WARNING" | "CRITICAL";
    evaluated_at: string;
    source_refs: string[];
    group: (typeof GROUP_IDS)[number] | null;
}
export interface RuleGroup {
    id: (typeof GROUP_IDS)[number];
    member_rule_ids: string[];
    operator: "AND";
    result: "TRIGGERED" | "NOT_TRIGGERED" | "UNAVAILABLE";
    reason: string;
}
export interface PriceEvidence {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    amount: number;
    change_pct: number;
    turnover: number;
    market_cap: number | null;
    market_cap_availability: Availability;
    history_points: number;
    history_start_date: string | null;
    history_end_date: string;
}
export interface ScoreEvidence {
    date: string;
    code: string;
    name: string;
    rank: number;
    universe_size: number;
    final_score: number;
    rating: "AAA" | "AA" | "A" | "B" | "C";
    rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE";
    factors: FactorEvidence[];
}
export interface TimelineFact {
    label: string;
    value: number | string | null;
    unit: string | null;
}
export interface TimelineItem {
    id: string;
    date: string;
    type: "PRICE" | "SCORE" | "THEME" | "RULE_EVENT";
    title: string;
    facts: TimelineFact[];
    source_refs: string[];
}
export interface SourceRef {
    id: string;
    source_type: "DATABASE" | "CONFIG" | "DERIVED";
    source_name: string;
    logical_resource: string;
    fields: string[];
    source_date: string | null;
    availability: Availability;
    configured_provider_chain: string[];
    observed_source: string | null;
    observed_source_availability: Availability;
    note: string | null;
}
export interface EvidenceWorkspace {
    schema_version: "research-evidence.v1";
    methodology_version: "research-evidence.v1";
    methodology_fingerprint: string;
    pipeline_version: string | null;
    pipeline_version_availability: Availability;
    theme: {
        name: string;
        display_name: string;
        universe_size: number;
    };
    request: {
        requested_date: string | null;
        requested_code: string | null;
        date_resolution: "EXPLICIT" | "LATEST_COMPLETE";
        code_resolution: "EXPLICIT" | "TOP_RANKED" | "CONFIGURED_FALLBACK";
    };
    research_date: string;
    latest_data_date: string | null;
    generated_at: string;
    research_state: ResearchState;
    coverage: {
        stock_rows: CoverageMetric;
        score_rows: CoverageMetric;
        market_indices: CoverageMetric;
        theme_index: CoverageMetric;
    };
    market_context: null | {
        date: string;
        status: "GREEN" | "YELLOW" | "ORANGE" | "RED";
        detail: string | null;
        indices: Array<{
            id: (typeof INDEX_IDS)[number];
            name: string;
            change_pct: number | null;
            availability: Availability;
        }>;
        weighted_change_pct: number | null;
        availability: Availability;
        evidence_quality: "FULL" | "PARTIAL";
        history: Array<{
            date: string;
            status: "GREEN" | "YELLOW" | "ORANGE" | "RED";
        }>;
    };
    theme_context: null | {
        date: string;
        index_value: number | null;
        index_change_pct: number | null;
        index_availability: Availability;
        strength_score: number | null;
        strength_components: Array<{
            id: "momentum" | "breadth" | "volume";
            score: number | null;
            availability: Availability;
            calculation_state: CalculationState;
            fallback_reason: string | null;
        }>;
        rank: number | null;
        strength_availability: Availability;
        evidence_quality: "FULL" | "PARTIAL";
        labels: Array<{
            label: string;
            strength: number;
            avg_change: number;
            up_ratio: number;
            amount: number;
            stock_count: number;
            availability: Availability;
        }>;
        index_history: Array<{
            date: string;
            value: number;
            change_pct: number | null;
        }>;
    };
    ranking: {
        date: string;
        total: number;
        sort: "FINAL_SCORE_DESC_CODE_ASC";
        items: RankingItem[];
    };
    selected_company: {
        subject: {
            code: string;
            name: string;
            theme: string;
            concepts: string[];
            concept_mapping_availability: Availability;
        };
        price: PriceEvidence | null;
        score: ScoreEvidence | null;
        evidence_summary: Array<{
            id: string;
            category: "SUPPORT" | "CONSTRAINT" | "DATA_GAP" | "CONTEXT";
            text: string;
            source_refs: string[];
        }>;
        rule_evaluations: RuleEvidence[];
        rule_groups: RuleGroup[];
        rule_events: Array<{
            id: string;
            date: string;
            type: string;
            severity: "INFO" | "WARNING" | "CRITICAL";
            content: string;
            evidence_quality: "FULL" | "PARTIAL";
            source_refs: string[];
        }>;
        timeline: TimelineItem[];
    };
    conclusion: {
        status: ResearchState;
        summary: string;
        basis: string[];
        unavailable_factors: string[];
        is_investment_advice: false;
    };
    invalidation_conditions: Array<{
        code: string;
        triggered: boolean;
        severity: "INFO" | "WARNING" | "CRITICAL";
        condition: string;
        observed: Array<{
            name: string;
            value: number | string | boolean | null;
            unit: string | null;
        }>;
        consequence: string;
    }>;
    warnings: Array<{
        code: string;
        message: string;
        severity: "INFO" | "WARNING" | "CRITICAL";
        source_refs: string[];
    }>;
    provenance: SourceRef[];
    outputs: Array<{
        id: "ranking" | "theme-index" | "report" | "signals";
        label: string;
        href: string;
        availability: Availability;
    }>;
}
export type LegalEmpty = {
    code: "NO_RESEARCH_SNAPSHOT";
    message: string;
    requested_theme: string;
    requested_date: string | null;
    requested_code: string | null;
    available_dates: string[];
};
export type EvidenceResponse = {
    state: "data";
    data: EvidenceWorkspace;
    empty: null;
} | {
    state: "empty";
    data: null;
    empty: LegalEmpty;
};
export interface EvidenceErrorDetail {
    code: string;
    message: string;
    retryable: boolean;
    request_id: string;
}
export class EvidenceContractError extends Error {
}
const fail = (message: string): never => { throw new EvidenceContractError(message); };
const obj = (v: unknown, a: string): Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : fail(`${a} must be object`);
const exact = (v: Record<string, unknown>, keys: string[], a: string) => { for (const k of Object.keys(v))
    if (!keys.includes(k))
        fail(`${a} unexpected key ${k}`); for (const k of keys)
    if (!(k in v))
        fail(`${a} missing ${k}`); };
const arr = (v: unknown, a: string): unknown[] => Array.isArray(v) ? v : fail(`${a} must be array`);
const str = (v: unknown, a: string): string => typeof v === "string" ? v : fail(`${a} must be string`);
const nullableString = (v: unknown, a: string) => v === null ? null : str(v, a);
const num = (v: unknown, a: string): number => typeof v === "number" && Number.isFinite(v) ? v : fail(`${a} must be finite`);
const integer = (v: unknown, a: string): number => Number.isInteger(num(v, a)) ? v as number : fail(`${a} must be integer`);
const nulnum = (v: unknown, a: string) => v === null ? null : num(v, a);
const bool = (v: unknown, a: string) => typeof v === "boolean" ? v : fail(`${a} must be boolean`);
const lit = <T extends readonly string[]>(v: unknown, values: T, a: string): T[number] => values.includes(v as T[number]) ? v as T[number] : fail(`${a} invalid literal`);
const date = (v: unknown, a: string) => { const s = str(v, a); if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
    fail(`${a} invalid date`); const [y, m, d] = s.split("-").map(Number), parsed = new Date(Date.UTC(y, m - 1, d)); if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d)
    fail(`${a} invalid date`); return s; };
const nuldate = (v: unknown, a: string) => v === null ? null : date(v, a);
const utcDateTime = (v: unknown, a: string) => { const s = str(v, a); if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|\+00:00)$/.test(s) || Number.isNaN(Date.parse(s)))
    fail(`${a} must be UTC datetime`); return s; };
const availability = (v: unknown, a: string) => lit(v, AVAILABILITY, a);
const strings = (v: unknown, a: string) => arr(v, a).map((x, i) => str(x, `${a}[${i}]`));
function metric(v: unknown, a: string): CoverageMetric { const x = obj(v, a); exact(x, ["expected", "observed", "status", "source_date"], a); return { expected: num(x.expected, "expected"), observed: num(x.observed, "observed"), status: lit(x.status, ["COMPLETE", "INCOMPLETE", "UNAVAILABLE"] as const, "status"), source_date: nuldate(x.source_date, "source_date") }; }
function factorSummary(v: unknown, a: string): FactorSummary { const x = obj(v, a); exact(x, ["id", "display_score", "contribution", "availability"], a); return { id: lit(x.id, FACTOR_IDS, "id"), display_score: nulnum(x.display_score, "display_score"), contribution: nulnum(x.contribution, "contribution"), availability: availability(x.availability, "availability") }; }
function input(v: unknown, a: string): EvidenceInput { const x = obj(v, a); exact(x, ["name", "value", "unit", "source_date", "availability"], a); return { name: str(x.name, `${a}.name`), value: x.value === null ? null : typeof x.value === "string" ? x.value : num(x.value, `${a}.value`), unit: nullableString(x.unit, `${a}.unit`), source_date: nuldate(x.source_date, `${a}.source_date`), availability: availability(x.availability, `${a}.availability`) }; }
function factor(v: unknown, a: string): FactorEvidence { const x = obj(v, a); exact(x, ["id", "label", "stored_score", "effective_score", "display_score", "weight", "contribution", "availability", "calculation_state", "fallback_applied", "fallback_value", "fallback_reason", "method", "inputs", "source_refs"], a); const r = { id: lit(x.id, FACTOR_IDS, `${a}.id`), label: str(x.label, `${a}.label`), stored_score: nulnum(x.stored_score, `${a}.stored_score`), effective_score: nulnum(x.effective_score, `${a}.effective_score`), display_score: nulnum(x.display_score, `${a}.display_score`), weight: num(x.weight, `${a}.weight`), contribution: nulnum(x.contribution, `${a}.contribution`), availability: availability(x.availability, `${a}.availability`), calculation_state: lit(x.calculation_state, ["OBSERVED", "DERIVED", "NEUTRAL_FALLBACK", "NOT_COMPUTED"] as const, `${a}.calculation_state`), fallback_applied: bool(x.fallback_applied, `${a}.fallback_applied`), fallback_value: nulnum(x.fallback_value, `${a}.fallback_value`), fallback_reason: nullableString(x.fallback_reason, `${a}.fallback_reason`), method: str(x.method, `${a}.method`), inputs: arr(x.inputs, `${a}.inputs`).map((v, i) => input(v, `${a}.inputs[${i}]`)), source_refs: strings(x.source_refs, `${a}.source_refs`) }; if (r.calculation_state === "NEUTRAL_FALLBACK" && (r.availability !== "UNAVAILABLE" || r.display_score !== null))
    fail(`${a} fallback display_score`); return r; }
const SEVERITIES = ["INFO", "WARNING", "CRITICAL"] as const;
const RATINGS = ["AAA", "AA", "A", "B", "C"] as const;
const INVALIDATION_CODES = ["RESEARCH_DATE_MISMATCH", "STOCK_COVERAGE_INCOMPLETE", "SCORE_COVERAGE_INCOMPLETE", "INDEX_COVERAGE_INCOMPLETE", "THEME_INDEX_MISSING", "PRICE_ROW_MISSING", "SCORE_ROW_MISSING", "TECH_HISTORY_INSUFFICIENT", "VALUE_INPUT_MISSING", "CONCEPT_MAPPING_MISSING", "SCORE_CONTRIBUTION_MISMATCH"] as const;
const OUTPUT_IDS = ["ranking", "theme-index", "report", "signals"] as const;
const GROUP_MEMBERS = { POSITIVE_RESEARCH_GATE: ["RELATIVE_RATING_THRESHOLD", "SAMPLE_SCORE_THRESHOLD", "MARKET_REGIME_GATE", "MA20_POSITION"], DOWNSIDE_RESEARCH_GATE: ["DOWNSIDE_RATING_STATE", "MA60_POSITION"] } as const;
function asOf(value: string, researchDate: string, a: string): string;
function asOf(value: null, researchDate: string, a: string): null;
function asOf(value: string | null, researchDate: string, a: string): string | null;
function asOf(value: string | null, researchDate: string, a: string) { if (value !== null && value > researchDate)
    fail(`${a} cannot look beyond research_date`); return value; }
const value = (v: unknown, a: string): number | string | null => v === null ? null : typeof v === "string" ? v : num(v, a);
function rankingItem(v: unknown, a: string): RankingItem { const x = obj(v, a); exact(x, ["rank", "code", "name", "final_score", "rating", "rating_basis", "factor_summary"], a); const summaries = arr(x.factor_summary, `${a}.factor_summary`).map((item, i) => factorSummary(item, `${a}.factor_summary[${i}]`)); if (summaries.map(item => item.id).join() !== FACTOR_IDS.join())
    fail(`${a}.factor_summary order`); return { rank: integer(x.rank, `${a}.rank`), code: str(x.code, `${a}.code`), name: str(x.name, `${a}.name`), final_score: num(x.final_score, `${a}.final_score`), rating: lit(x.rating, RATINGS, `${a}.rating`), rating_basis: lit(x.rating_basis, ["RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE"] as const, `${a}.rating_basis`), factor_summary: summaries }; }
function price(v: unknown, a: string, researchDate: string): PriceEvidence { const x = obj(v, a); exact(x, ["date", "open", "high", "low", "close", "volume", "amount", "change_pct", "turnover", "market_cap", "market_cap_availability", "history_points", "history_start_date", "history_end_date"], a); return { date: asOf(date(x.date, `${a}.date`), researchDate, `${a}.date`), open: num(x.open, `${a}.open`), high: num(x.high, `${a}.high`), low: num(x.low, `${a}.low`), close: num(x.close, `${a}.close`), volume: num(x.volume, `${a}.volume`), amount: num(x.amount, `${a}.amount`), change_pct: num(x.change_pct, `${a}.change_pct`), turnover: num(x.turnover, `${a}.turnover`), market_cap: nulnum(x.market_cap, `${a}.market_cap`), market_cap_availability: availability(x.market_cap_availability, `${a}.market_cap_availability`), history_points: integer(x.history_points, `${a}.history_points`), history_start_date: asOf(nuldate(x.history_start_date, `${a}.history_start_date`), researchDate, `${a}.history_start_date`), history_end_date: asOf(date(x.history_end_date, `${a}.history_end_date`), researchDate, `${a}.history_end_date`) }; }
function score(v: unknown, a: string, researchDate: string): ScoreEvidence { const x = obj(v, a); exact(x, ["date", "code", "name", "rank", "universe_size", "final_score", "rating", "rating_basis", "factors"], a); const factors = arr(x.factors, `${a}.factors`).map((item, i) => factor(item, `${a}.factors[${i}]`)); if (factors.map(item => item.id).join() !== FACTOR_IDS.join())
    fail(`${a}.factors order`); for (const f of factors)
    for (const item of f.inputs)
        asOf(item.source_date, researchDate, `${a}.factors.inputs.source_date`); return { date: asOf(date(x.date, `${a}.date`), researchDate, `${a}.date`), code: str(x.code, `${a}.code`), name: str(x.name, `${a}.name`), rank: integer(x.rank, `${a}.rank`), universe_size: integer(x.universe_size, `${a}.universe_size`), final_score: num(x.final_score, `${a}.final_score`), rating: lit(x.rating, RATINGS, `${a}.rating`), rating_basis: lit(x.rating_basis, ["RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE"] as const, `${a}.rating_basis`), factors }; }
function threshold(v: unknown, a: string): Threshold { const x = obj(v, a); exact(x, ["name", "operator", "value", "unit"], a); return { name: str(x.name, `${a}.name`), operator: str(x.operator, `${a}.operator`), value: typeof x.value === "string" ? x.value : num(x.value, `${a}.value`), unit: nullableString(x.unit, `${a}.unit`) }; }
function observed(v: unknown, a: string): ObservedValue { const x = obj(v, a); exact(x, ["name", "value", "unit"], a); return { name: str(x.name, `${a}.name`), value: value(x.value, `${a}.value`), unit: nullableString(x.unit, `${a}.unit`) }; }
function rule(v: unknown, a: string, researchDate: string): RuleEvidence { const x = obj(v, a); exact(x, ["id", "label", "result", "condition", "threshold", "observed_values", "reason", "severity", "evaluated_at", "source_refs", "group"], a); return { id: lit(x.id, RULE_IDS, `${a}.id`), label: str(x.label, `${a}.label`), result: lit(x.result, ["TRIGGERED", "NOT_TRIGGERED", "UNAVAILABLE", "NOT_APPLICABLE"] as const, `${a}.result`), condition: str(x.condition, `${a}.condition`), threshold: arr(x.threshold, `${a}.threshold`).map((item, i) => threshold(item, `${a}.threshold[${i}]`)), observed_values: arr(x.observed_values, `${a}.observed_values`).map((item, i) => observed(item, `${a}.observed_values[${i}]`)), reason: str(x.reason, `${a}.reason`), severity: lit(x.severity, SEVERITIES, `${a}.severity`), evaluated_at: asOf(date(x.evaluated_at, `${a}.evaluated_at`), researchDate, `${a}.evaluated_at`), source_refs: strings(x.source_refs, `${a}.source_refs`), group: x.group === null ? null : lit(x.group, GROUP_IDS, `${a}.group`) }; }
function group(v: unknown, a: string): RuleGroup { const x = obj(v, a); exact(x, ["id", "member_rule_ids", "operator", "result", "reason"], a); const id = lit(x.id, GROUP_IDS, `${a}.id`); const members = strings(x.member_rule_ids, `${a}.member_rule_ids`); if (members.join() !== GROUP_MEMBERS[id].join())
    fail(`${a}.member_rule_ids contract`); return { id, member_rule_ids: members, operator: lit(x.operator, ["AND"] as const, `${a}.operator`), result: lit(x.result, ["TRIGGERED", "NOT_TRIGGERED", "UNAVAILABLE"] as const, `${a}.result`), reason: str(x.reason, `${a}.reason`) }; }
function marketContext(v: unknown, researchDate: string): EvidenceWorkspace["market_context"] { if (v === null)
    return null; const x = obj(v, "market_context"); exact(x, ["date", "status", "detail", "indices", "weighted_change_pct", "availability", "evidence_quality", "history"], "market_context"); const indices = arr(x.indices, "market_context.indices").map((item, i) => { const y = obj(item, `market_context.indices[${i}]`); exact(y, ["id", "name", "change_pct", "availability"], `market_context.indices[${i}]`); return { id: lit(y.id, INDEX_IDS, "index.id"), name: str(y.name, "index.name"), change_pct: nulnum(y.change_pct, "index.change_pct"), availability: availability(y.availability, "index.availability") }; }); if (indices.map(item => item.id).join() !== INDEX_IDS.join())
    fail("market_context indices order"); return { date: asOf(date(x.date, "market_context.date"), researchDate, "market_context.date"), status: lit(x.status, ["GREEN", "YELLOW", "ORANGE", "RED"] as const, "market_context.status"), detail: nullableString(x.detail, "market_context.detail"), indices, weighted_change_pct: nulnum(x.weighted_change_pct, "market_context.weighted_change_pct"), availability: availability(x.availability, "market_context.availability"), evidence_quality: lit(x.evidence_quality, ["FULL", "PARTIAL"] as const, "market_context.evidence_quality"), history: arr(x.history, "market_context.history").map((item, i) => { const y = obj(item, `market_context.history[${i}]`); exact(y, ["date", "status"], `market_context.history[${i}]`); return { date: asOf(date(y.date, "market history date"), researchDate, "market history date"), status: lit(y.status, ["GREEN", "YELLOW", "ORANGE", "RED"] as const, "market history status") }; }) }; }
function themeContext(v: unknown, researchDate: string): EvidenceWorkspace["theme_context"] { if (v === null)
    return null; const x = obj(v, "theme_context"); exact(x, ["date", "index_value", "index_change_pct", "index_availability", "strength_score", "strength_components", "rank", "strength_availability", "evidence_quality", "labels", "index_history"], "theme_context"); const components = arr(x.strength_components, "strength_components").map((item, i) => { const y = obj(item, `strength_components[${i}]`); exact(y, ["id", "score", "availability", "calculation_state", "fallback_reason"], `strength_components[${i}]`); return { id: lit(y.id, ["momentum", "breadth", "volume"] as const, "component.id"), score: nulnum(y.score, "component.score"), availability: availability(y.availability, "component.availability"), calculation_state: lit(y.calculation_state, ["OBSERVED", "DERIVED", "NEUTRAL_FALLBACK", "NOT_COMPUTED"] as const, "component.state"), fallback_reason: nullableString(y.fallback_reason, "component.fallback_reason") }; }); if (components.map(item => item.id).join() !== "momentum,breadth,volume")
    fail("strength component order"); const labels = arr(x.labels, "labels").map((item, i) => { const y = obj(item, `labels[${i}]`); exact(y, ["label", "strength", "avg_change", "up_ratio", "amount", "stock_count", "availability"], `labels[${i}]`); return { label: str(y.label, "label.label"), strength: num(y.strength, "label.strength"), avg_change: num(y.avg_change, "label.avg_change"), up_ratio: num(y.up_ratio, "label.up_ratio"), amount: num(y.amount, "label.amount"), stock_count: integer(y.stock_count, "label.stock_count"), availability: availability(y.availability, "label.availability") }; }); if (labels.length > 10)
    fail("too many labels"); return { date: asOf(date(x.date, "theme_context.date"), researchDate, "theme_context.date"), index_value: nulnum(x.index_value, "theme_context.index_value"), index_change_pct: nulnum(x.index_change_pct, "theme_context.index_change_pct"), index_availability: availability(x.index_availability, "theme_context.index_availability"), strength_score: nulnum(x.strength_score, "theme_context.strength_score"), strength_components: components, rank: x.rank === null ? null : integer(x.rank, "theme_context.rank"), strength_availability: availability(x.strength_availability, "theme_context.strength_availability"), evidence_quality: lit(x.evidence_quality, ["FULL", "PARTIAL"] as const, "theme_context.evidence_quality"), labels, index_history: arr(x.index_history, "index_history").map((item, i) => { const y = obj(item, `index_history[${i}]`); exact(y, ["date", "value", "change_pct"], `index_history[${i}]`); return { date: asOf(date(y.date, "index_history.date"), researchDate, "index_history.date"), value: num(y.value, "index_history.value"), change_pct: nulnum(y.change_pct, "index_history.change_pct") }; }) }; }
function timeline(v: unknown, a: string, researchDate: string): TimelineItem { const x = obj(v, a); exact(x, ["id", "date", "type", "title", "facts", "source_refs"], a); return { id: str(x.id, `${a}.id`), date: asOf(date(x.date, `${a}.date`), researchDate, `${a}.date`), type: lit(x.type, ["PRICE", "SCORE", "THEME", "RULE_EVENT"] as const, `${a}.type`), title: str(x.title, `${a}.title`), facts: arr(x.facts, `${a}.facts`).map((item, i) => { const y = obj(item, `${a}.facts[${i}]`); exact(y, ["label", "value", "unit"], `${a}.facts[${i}]`); return { label: str(y.label, "fact.label"), value: value(y.value, "fact.value"), unit: nullableString(y.unit, "fact.unit") }; }), source_refs: strings(x.source_refs, `${a}.source_refs`) }; }
function provenance(v: unknown, a: string, researchDate: string): SourceRef { const x = obj(v, a); exact(x, ["id", "source_type", "source_name", "logical_resource", "fields", "source_date", "availability", "configured_provider_chain", "observed_source", "observed_source_availability", "note"], a); return { id: str(x.id, `${a}.id`), source_type: lit(x.source_type, ["DATABASE", "CONFIG", "DERIVED"] as const, `${a}.source_type`), source_name: str(x.source_name, `${a}.source_name`), logical_resource: str(x.logical_resource, `${a}.logical_resource`), fields: strings(x.fields, `${a}.fields`), source_date: asOf(nuldate(x.source_date, `${a}.source_date`), researchDate, `${a}.source_date`), availability: availability(x.availability, `${a}.availability`), configured_provider_chain: strings(x.configured_provider_chain, `${a}.configured_provider_chain`), observed_source: nullableString(x.observed_source, `${a}.observed_source`), observed_source_availability: availability(x.observed_source_availability, `${a}.observed_source_availability`), note: nullableString(x.note, `${a}.note`) }; }
function workspace(v: unknown): EvidenceWorkspace { const d = obj(v, "data"); exact(d, ["schema_version", "methodology_version", "methodology_fingerprint", "pipeline_version", "pipeline_version_availability", "theme", "request", "research_date", "latest_data_date", "generated_at", "research_state", "coverage", "market_context", "theme_context", "ranking", "selected_company", "conclusion", "invalidation_conditions", "warnings", "provenance", "outputs"], "data"); const researchDate = date(d.research_date, "research_date"); const latest = asOf(nuldate(d.latest_data_date, "latest_data_date"), researchDate, "latest_data_date"); const theme = obj(d.theme, "theme"); exact(theme, ["name", "display_name", "universe_size"], "theme"); const request = obj(d.request, "request"); exact(request, ["requested_date", "requested_code", "date_resolution", "code_resolution"], "request"); const coverage = obj(d.coverage, "coverage"); exact(coverage, ["stock_rows", "score_rows", "market_indices", "theme_index"], "coverage"); const metrics = { stock_rows: metric(coverage.stock_rows, "coverage.stock_rows"), score_rows: metric(coverage.score_rows, "coverage.score_rows"), market_indices: metric(coverage.market_indices, "coverage.market_indices"), theme_index: metric(coverage.theme_index, "coverage.theme_index") }; for (const [name, item] of Object.entries(metrics))
    asOf(item.source_date, researchDate, `coverage.${name}.source_date`); const ranking = obj(d.ranking, "ranking"); exact(ranking, ["date", "total", "sort", "items"], "ranking"); const company = obj(d.selected_company, "selected_company"); exact(company, ["subject", "price", "score", "evidence_summary", "rule_evaluations", "rule_groups", "rule_events", "timeline"], "selected_company"); const subject = obj(company.subject, "selected_company.subject"); exact(subject, ["code", "name", "theme", "concepts", "concept_mapping_availability"], "selected_company.subject"); const evaluations = arr(company.rule_evaluations, "rule_evaluations").map((item, i) => rule(item, `rule_evaluations[${i}]`, researchDate)); if (evaluations.map(item => item.id).join() !== RULE_IDS.join())
    fail("rule order"); const groups = arr(company.rule_groups, "rule_groups").map((item, i) => group(item, `rule_groups[${i}]`)); if (groups.map(item => item.id).join() !== GROUP_IDS.join())
    fail("group order"); const conclusion = obj(d.conclusion, "conclusion"); exact(conclusion, ["status", "summary", "basis", "unavailable_factors", "is_investment_advice"], "conclusion"); if (bool(conclusion.is_investment_advice, "conclusion.is_investment_advice") !== false)
    fail("conclusion must not be investment advice"); const invalidations = arr(d.invalidation_conditions, "invalidation_conditions").map((item, i) => { const x = obj(item, `invalidation_conditions[${i}]`); exact(x, ["code", "triggered", "severity", "condition", "observed", "consequence"], `invalidation_conditions[${i}]`); return { code: lit(x.code, INVALIDATION_CODES, "invalidation.code"), triggered: bool(x.triggered, "invalidation.triggered"), severity: lit(x.severity, SEVERITIES, "invalidation.severity"), condition: str(x.condition, "invalidation.condition"), observed: arr(x.observed, "invalidation.observed").map((entry, j) => { const y = obj(entry, `invalidation.observed[${j}]`); exact(y, ["name", "value", "unit"], `invalidation.observed[${j}]`); return { name: str(y.name, "observed.name"), value: y.value === null ? null : typeof y.value === "boolean" ? y.value : typeof y.value === "string" ? y.value : num(y.value, "observed.value"), unit: nullableString(y.unit, "observed.unit") }; }), consequence: str(x.consequence, "invalidation.consequence") }; }); if (invalidations.map(item => item.code).join() !== INVALIDATION_CODES.join())
    fail("invalidation order"); const outputs = arr(d.outputs, "outputs").map((item, i) => { const x = obj(item, `outputs[${i}]`); exact(x, ["id", "label", "href", "availability"], `outputs[${i}]`); return { id: lit(x.id, OUTPUT_IDS, "output.id"), label: str(x.label, "output.label"), href: str(x.href, "output.href"), availability: availability(x.availability, "output.availability") }; }); if (outputs.map(item => item.id).join() !== OUTPUT_IDS.join())
    fail("output order"); return { schema_version: lit(d.schema_version, ["research-evidence.v1"] as const, "schema_version"), methodology_version: lit(d.methodology_version, ["research-evidence.v1"] as const, "methodology_version"), methodology_fingerprint: str(d.methodology_fingerprint, "methodology_fingerprint"), pipeline_version: nullableString(d.pipeline_version, "pipeline_version"), pipeline_version_availability: availability(d.pipeline_version_availability, "pipeline_version_availability"), theme: { name: str(theme.name, "theme.name"), display_name: str(theme.display_name, "theme.display_name"), universe_size: integer(theme.universe_size, "theme.universe_size") }, request: { requested_date: asOf(nuldate(request.requested_date, "request.requested_date"), researchDate, "request.requested_date"), requested_code: nullableString(request.requested_code, "request.requested_code"), date_resolution: lit(request.date_resolution, ["EXPLICIT", "LATEST_COMPLETE"] as const, "request.date_resolution"), code_resolution: lit(request.code_resolution, ["EXPLICIT", "TOP_RANKED", "CONFIGURED_FALLBACK"] as const, "request.code_resolution") }, research_date: researchDate, latest_data_date: latest, generated_at: utcDateTime(d.generated_at, "generated_at"), research_state: lit(d.research_state, ["COMPLETE", "CONSTRAINED", "INSUFFICIENT"] as const, "research_state"), coverage: metrics, market_context: marketContext(d.market_context, researchDate), theme_context: themeContext(d.theme_context, researchDate), ranking: { date: asOf(date(ranking.date, "ranking.date"), researchDate, "ranking.date"), total: integer(ranking.total, "ranking.total"), sort: lit(ranking.sort, ["FINAL_SCORE_DESC_CODE_ASC"] as const, "ranking.sort"), items: arr(ranking.items, "ranking.items").map((item, i) => rankingItem(item, `ranking.items[${i}]`)) }, selected_company: { subject: { code: str(subject.code, "subject.code"), name: str(subject.name, "subject.name"), theme: str(subject.theme, "subject.theme"), concepts: strings(subject.concepts, "subject.concepts"), concept_mapping_availability: availability(subject.concept_mapping_availability, "subject.concept_mapping_availability") }, price: company.price === null ? null : price(company.price, "selected_company.price", researchDate), score: company.score === null ? null : score(company.score, "selected_company.score", researchDate), evidence_summary: arr(company.evidence_summary, "evidence_summary").map((item, i) => { const x = obj(item, `evidence_summary[${i}]`); exact(x, ["id", "category", "text", "source_refs"], `evidence_summary[${i}]`); return { id: str(x.id, "summary.id"), category: lit(x.category, ["SUPPORT", "CONSTRAINT", "DATA_GAP", "CONTEXT"] as const, "summary.category"), text: str(x.text, "summary.text"), source_refs: strings(x.source_refs, "summary.source_refs") }; }), rule_evaluations: evaluations, rule_groups: groups, rule_events: arr(company.rule_events, "rule_events").map((item, i) => { const x = obj(item, `rule_events[${i}]`); exact(x, ["id", "date", "type", "severity", "content", "evidence_quality", "source_refs"], `rule_events[${i}]`); return { id: str(x.id, "event.id"), date: asOf(date(x.date, "event.date"), researchDate, "event.date"), type: str(x.type, "event.type"), severity: lit(x.severity, SEVERITIES, "event.severity"), content: str(x.content, "event.content"), evidence_quality: lit(x.evidence_quality, ["FULL", "PARTIAL"] as const, "event.evidence_quality"), source_refs: strings(x.source_refs, "event.source_refs") }; }), timeline: arr(company.timeline, "timeline").map((item, i) => timeline(item, `timeline[${i}]`, researchDate)) }, conclusion: { status: lit(conclusion.status, ["COMPLETE", "CONSTRAINED", "INSUFFICIENT"] as const, "conclusion.status"), summary: str(conclusion.summary, "conclusion.summary"), basis: strings(conclusion.basis, "conclusion.basis"), unavailable_factors: strings(conclusion.unavailable_factors, "conclusion.unavailable_factors"), is_investment_advice: false }, invalidation_conditions: invalidations, warnings: arr(d.warnings, "warnings").map((item, i) => { const x = obj(item, `warnings[${i}]`); exact(x, ["code", "message", "severity", "source_refs"], `warnings[${i}]`); return { code: str(x.code, "warning.code"), message: str(x.message, "warning.message"), severity: lit(x.severity, SEVERITIES, "warning.severity"), source_refs: strings(x.source_refs, "warning.source_refs") }; }), provenance: arr(d.provenance, "provenance").map((item, i) => provenance(item, `provenance[${i}]`, researchDate)), outputs }; }
export function decodeEvidenceResponse(value: unknown): EvidenceResponse { const root = obj(value, "response"); exact(root, ["state", "data", "empty"], "response"); if (root.state === "empty") {
    if (root.data !== null)
        fail("empty response data must be null");
    const e = obj(root.empty, "empty");
    exact(e, ["code", "message", "requested_theme", "requested_date", "requested_code", "available_dates"], "empty");
    return { state: "empty", data: null, empty: { code: lit(e.code, ["NO_RESEARCH_SNAPSHOT"] as const, "empty.code"), message: str(e.message, "empty.message"), requested_theme: str(e.requested_theme, "empty.requested_theme"), requested_date: nuldate(e.requested_date, "empty.requested_date"), requested_code: nullableString(e.requested_code, "empty.requested_code"), available_dates: arr(e.available_dates, "empty.available_dates").map((item, i) => date(item, `empty.available_dates[${i}]`)) } };
} if (root.state !== "data")
    fail("response.state invalid literal"); if (root.empty !== null)
    fail("data response empty must be null"); return { state: "data", data: workspace(root.data), empty: null }; }
export function decodeEvidenceError(value: unknown) { const root = obj(value, "error response"); exact(root, ["error"], "error response"); const e = obj(root.error, "error"); exact(e, ["code", "message", "retryable", "request_id"], "error"); return { error: { code: str(e.code, "code"), message: str(e.message, "message"), retryable: bool(e.retryable, "retryable"), request_id: str(e.request_id, "request_id") } }; }
