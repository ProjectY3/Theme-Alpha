import type {
  Availability,
  EvidenceWorkspace,
  FactorEvidence,
  ScoreEvidence,
} from "../research-evidence/contract";
import {
  STOCK_WORKSPACE_SEARCH_INPUT_ID,
  STOCK_WORKSPACE_SEARCH_TARGET_ID,
} from "./navigation";
import { projectPriceMarketStructure } from "../research-evidence/price-presentation";

export const STOCK_DETAIL_MODULE_IDS = [
  "evidence-summary",
  "price-activity",
  "score-decomposition",
  "market-context",
  "timeline",
  "raw-evidence",
] as const;

export type StockDetailModuleId = (typeof STOCK_DETAIL_MODULE_IDS)[number];

const PRESENTATION_TERMS: Array<[RegExp, string]> = [
  [/\bneutral fallback\b/gi, "neutral-value substitution"],
  [/\bpersisted\b/gi, "recorded"],
  [/\bdeterministic\b/gi, "rule-defined"],
  [/\bunavailable\b/gi, "not available"],
  [/\bpipeline\b/gi, "research process"],
  [/\bbackend\b/gi, "source-system"],
  [/\bprovenance\b/gi, "source record"],
  [/\bavailability\b/gi, "status"],
];

export function projectPresentationText(text: string) {
  return PRESENTATION_TERMS.reduce(
    (projected, [term, replacement]) => projected.replace(term, (match) =>
      /^[A-Z]/.test(match)
        ? replacement[0]!.toUpperCase() + replacement.slice(1)
        : replacement,
    ),
    text,
  );
}

export const WORKSPACE_ANALYSIS_CHART_EVENT = "theme-alpha:workspace-analysis-chart";

export type WorkspaceAnalysisSemantic =
  | "research_state"
  | "price_activity"
  | "theme_context"
  | "market_context"
  | "evidence_support"
  | "evidence_constraint"
  | "data_gap";

export type WorkspaceAnalysisChartLink = Readonly<{
  startDate: string;
  endDate: string;
}>;

export type WorkspaceAnalysisItem = Readonly<{
  semantic: WorkspaceAnalysisSemantic;
  text: string;
  chartLink: WorkspaceAnalysisChartLink | null;
}>;

export type WorkspaceAnalysisActivationSource = "pointer" | "focus" | "touch";

export function createWorkspaceAnalysisActivationCoordinator(
  onActiveChange: (active: boolean) => void,
) {
  const activeSources = new Set<WorkspaceAnalysisActivationSource>();
  let active = false;
  const reconcile = () => {
    const next = activeSources.size > 0;
    if (next === active) return;
    active = next;
    onActiveChange(active);
  };
  return {
    activate(source: WorkspaceAnalysisActivationSource) {
      activeSources.add(source);
      reconcile();
    },
    deactivate(source: WorkspaceAnalysisActivationSource) {
      activeSources.delete(source);
      reconcile();
    },
    reset() {
      activeSources.clear();
      reconcile();
    },
  };
}

function analysisItem(
  semantic: WorkspaceAnalysisSemantic,
  text: string,
  chartLink: WorkspaceAnalysisChartLink | null = null,
): WorkspaceAnalysisItem {
  return Object.freeze({ semantic, text, chartLink: chartLink ? Object.freeze(chartLink) : null });
}

function exactIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

type OwnedPriceObservation = Readonly<{
  date: string;
  close: number;
  changePct: number | null;
  chartLink: WorkspaceAnalysisChartLink;
}>;

type OwnedContextObservation = Readonly<{
  date: string;
  value: number;
  changePct: number | null;
}>;

function projectOwnedPriceObservation(workspace: EvidenceWorkspace): OwnedPriceObservation | null {
  const price = workspace.selected_company.price;
  const projection = projectPriceMarketStructure(workspace.selected_company.timeline);
  if (!price || projection.state !== "available") return null;
  const priceTimeline = workspace.selected_company.timeline.filter((item) => item.type === "PRICE");
  if (priceTimeline.length < 2 || !exactIsoDate(workspace.research_date)) return null;
  for (let index = 0; index < priceTimeline.length; index += 1) {
    const date = priceTimeline[index]!.date;
    if (!exactIsoDate(date) || date > workspace.research_date) return null;
    if (index > 0 && priceTimeline[index - 1]!.date <= date) return null;
  }
  const startDate = priceTimeline.at(-1)?.date;
  const endDate = priceTimeline[0]?.date;
  if (!startDate || !endDate || !exactIsoDate(price.date) || !exactIsoDate(price.history_start_date) || !exactIsoDate(price.history_end_date)) return null;
  if (
    price.history_start_date !== startDate ||
    price.history_end_date !== endDate ||
    price.date !== workspace.research_date ||
    endDate !== workspace.research_date
  ) return null;
  const currentPoint = projection.points.find((point) => point.date === workspace.research_date);
  if (
    !currentPoint ||
    !Number.isFinite(currentPoint.close) ||
    !Number.isFinite(currentPoint.changePct) ||
    !Number.isFinite(price.close) ||
    !Number.isFinite(price.change_pct) ||
    currentPoint.close !== price.close ||
    currentPoint.changePct !== price.change_pct ||
    !Number.isInteger(price.history_points) ||
    price.history_points !== priceTimeline.length
  ) return null;
  return Object.freeze({
    date: currentPoint.date,
    close: currentPoint.close,
    changePct: currentPoint.changePct,
    chartLink: Object.freeze({ startDate, endDate }),
  });
}

function projectOwnedThemeObservation(workspace: EvidenceWorkspace): OwnedContextObservation | null {
  const theme = workspace.theme_context;
  if (
    !theme ||
    theme.index_availability !== "AVAILABLE" ||
    theme.date !== workspace.research_date ||
    !exactIsoDate(theme.date) ||
    !Number.isFinite(theme.index_value) ||
    (theme.index_change_pct !== null && !Number.isFinite(theme.index_change_pct)) ||
    !Array.isArray(theme.index_history) ||
    !(theme.index_history.length > 1)
  ) return null;
  for (let index = 0; index < theme.index_history.length; index += 1) {
    const point = theme.index_history[index]!;
    if (
      !exactIsoDate(point.date) ||
      point.date > workspace.research_date ||
      !Number.isFinite(point.value) ||
      (point.change_pct !== null && !Number.isFinite(point.change_pct)) ||
      (index > 0 && theme.index_history[index - 1]!.date <= point.date)
    ) return null;
  }
  const currentPoint = theme.index_history[0];
  if (
    currentPoint?.date !== workspace.research_date ||
    currentPoint.value !== theme.index_value ||
    currentPoint.change_pct !== theme.index_change_pct
  ) return null;
  return Object.freeze({
    date: currentPoint.date,
    value: currentPoint.value,
    changePct: currentPoint.change_pct,
  });
}

function projectOwnedMarketObservation(workspace: EvidenceWorkspace): OwnedContextObservation | null {
  const market = workspace.market_context;
  if (
    !market ||
    market.availability !== "AVAILABLE" ||
    market.date !== workspace.research_date ||
    !exactIsoDate(market.date) ||
    !Number.isFinite(market.weighted_change_pct)
  ) return null;
  return Object.freeze({ date: market.date, value: market.weighted_change_pct!, changePct: null });
}

function fixed(value: number) {
  return value.toFixed(2);
}

function signedPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function compactDecimal(value: number) {
  return value.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

export function formatWorkspaceAmount(value: number, locale: "zh" | "en") {
  if (!Number.isFinite(value)) return locale === "zh" ? "成交额不可用" : "Amount unavailable";
  if (locale === "zh") {
    if (Math.abs(value) >= 1e8) return `${compactDecimal(value / 1e8)}亿人民币`;
    if (Math.abs(value) >= 1e4) return `${compactDecimal(value / 1e4)}万人民币`;
    return `${compactDecimal(value)}人民币`;
  }
  if (Math.abs(value) >= 1e6) return `${compactDecimal(value / 1e6)}M CNY`;
  if (Math.abs(value) >= 1e3) return `${compactDecimal(value / 1e3)}K CNY`;
  return `${compactDecimal(value)} CNY`;
}

export function resolveWorkspaceAnalysisChartRange(
  chartDates: readonly string[],
  link: WorkspaceAnalysisChartLink | null,
): Readonly<{ from: string; to: string }> | null {
  if (!link || !exactIsoDate(link.startDate) || !exactIsoDate(link.endDate) || link.startDate > link.endDate) return null;
  if (chartDates.length < 2 || chartDates[0] !== link.startDate || chartDates.at(-1) !== link.endDate) return null;
  for (let index = 0; index < chartDates.length; index += 1) {
    const date = chartDates[index]!;
    if (!exactIsoDate(date) || (index > 0 && chartDates[index - 1]! >= date)) return null;
  }
  return Object.freeze({ from: link.startDate, to: link.endDate });
}

export function projectWorkspaceAnalysis(
  workspace: EvidenceWorkspace,
  locale: "zh" | "en",
) {
  const evidence = workspace.selected_company.evidence_summary;
  const hasConstraint = evidence.some((item) => item.category === "CONSTRAINT");
  const hasDataGap = evidence.some((item) => item.category === "DATA_GAP");
  const price = projectOwnedPriceObservation(workspace);
  const theme = projectOwnedThemeObservation(workspace);
  const market = projectOwnedMarketObservation(workspace);
  const zh = locale === "zh";

  const currentView = price
    ? analysisItem(
        "price_activity",
        price.changePct === null
          ? zh
            ? `${price.date} 收盘价记录为 ${fixed(price.close)}。`
            : `The recorded close on ${price.date} was ${fixed(price.close)}.`
          : zh
            ? `${price.date} 收盘价为 ${fixed(price.close)}，较前一记录变化 ${signedPercent(price.changePct)}。`
            : `On ${price.date}, the recorded close was ${fixed(price.close)}, with a ${signedPercent(price.changePct)} change from the prior record.`,
      )
    : analysisItem(
        "data_gap",
        zh
          ? "当前没有与研究日期及完整价格区间一致的记录，暂不展示价格判断。"
          : "No price record matches both the research date and the complete recorded interval, so no price view is shown.",
      );

  const why: WorkspaceAnalysisItem[] = [];
  if (price) why.push(analysisItem(
    "price_activity",
    price.changePct === null
      ? zh
        ? `${price.date} 的收盘价记录为 ${fixed(price.close)}。`
        : `The recorded close on ${price.date} was ${fixed(price.close)}.`
      : zh
        ? `${price.date} 的收盘价为 ${fixed(price.close)}，变化 ${signedPercent(price.changePct)}。`
        : `The close on ${price.date} was ${fixed(price.close)}, with a recorded change of ${signedPercent(price.changePct)}.`,
    price.chartLink,
  ));
  if (theme) why.push(analysisItem(
    "theme_context",
    theme.changePct === null
      ? zh
        ? `${theme.date} 的主题指数记录为 ${fixed(theme.value)}。`
        : `The theme index recorded on ${theme.date} was ${fixed(theme.value)}.`
      : zh
        ? `${theme.date} 的主题指数记录为 ${fixed(theme.value)}，变化 ${signedPercent(theme.changePct)}。`
        : `The theme index recorded on ${theme.date} was ${fixed(theme.value)}, with a ${signedPercent(theme.changePct)} change.`,
  ));
  if (market) why.push(analysisItem(
    "market_context",
    zh
      ? `${market.date} 的市场加权变化记录为 ${signedPercent(market.value)}。`
      : `The market-weighted change recorded on ${market.date} was ${signedPercent(market.value)}.`,
  ));
  if (why.length === 0) why.push(analysisItem(
    "data_gap",
    zh
      ? "当前没有可用于机会分析的精确价格、主题或市场记录。"
      : "No exact price, theme, or market record is currently available for the opportunity analysis.",
  ));

  const risk: WorkspaceAnalysisItem[] = [];
  if (!price) risk.push(analysisItem(
    "data_gap",
    zh
      ? "价格记录未同时满足研究日期与完整区间条件，相关数值不作为当前依据。"
      : "The price record does not satisfy both the research-date and complete-interval conditions, so its values are not used here.",
  ));
  if (hasConstraint) risk.push(analysisItem(
    "evidence_constraint",
    zh ? "现有证据中记录了限制项，当前判断需保留边界。" : "The recorded evidence includes a limitation, so the current view remains bounded.",
  ));
  if (hasDataGap) risk.push(analysisItem(
    "data_gap",
    zh ? "现有证据中记录了数据缺口，未覆盖部分不作为判断依据。" : "The recorded evidence includes a data gap; uncovered areas are not used as support.",
  ));
  if (workspace.research_state !== "COMPLETE" && risk.length < 3) risk.push(analysisItem(
    "research_state",
    zh ? "当前研究资料不完整，只能基于已记录事实继续观察。" : "The current research material is incomplete, so observation remains limited to recorded facts.",
  ));
  if (risk.length === 0) risk.push(analysisItem(
    "research_state",
    zh ? "当前分析仅基于已记录的价格、主题与市场数据，不构成投资建议。" : "This analysis uses only recorded price, theme, and market data and is not investment advice.",
  ));

  const watchNext: WorkspaceAnalysisItem[] = [];
  if (price) watchNext.push(analysisItem(
    "price_activity",
    zh
      ? `将下一条收盘价记录与 ${price.date} 的 ${fixed(price.close)} 比较。`
      : `Compare the next recorded close with ${fixed(price.close)} on ${price.date}.`,
    price.chartLink,
  ));
  if (theme) watchNext.push(analysisItem(
    "theme_context",
    zh
      ? `将下一条主题指数记录与 ${theme.date} 的 ${fixed(theme.value)} 比较。`
      : `Compare the next theme-index record with ${fixed(theme.value)} on ${theme.date}.`,
  ));
  if (market) watchNext.push(analysisItem(
    "market_context",
    zh
      ? `将下一条市场加权变化记录与 ${market.date} 的 ${signedPercent(market.value)} 比较。`
      : `Compare the next market-weighted change with ${signedPercent(market.value)} on ${market.date}.`,
  ));
  if (watchNext.length < 2 && !price) watchNext.push(analysisItem(
    "data_gap",
    zh ? "先等待与研究日期一致的完整价格区间，再比较后续收盘价。" : "Wait for a complete price interval matching the research date before comparing later closes.",
  ));
  if (watchNext.length < 2 && !theme) watchNext.push(analysisItem(
    "data_gap",
    zh ? "先等待研究日期对应的有效主题指数记录，再观察后续变化。" : "Wait for a valid theme-index record on the research date before observing later changes.",
  ));
  if (watchNext.length < 2 && !market) watchNext.push(analysisItem(
    "data_gap",
    zh ? "先等待研究日期对应的市场加权变化记录，再观察后续变化。" : "Wait for a market-weighted change record on the research date before observing later changes.",
  ));

  return Object.freeze({
    currentView,
    why: Object.freeze(why.slice(0, 3)),
    risk: Object.freeze(risk.slice(0, 3)),
    watchNext: Object.freeze(watchNext.slice(0, 3)),
  });
}

export function projectPresentationAvailability(value: Availability) {
  switch (value) {
    case "AVAILABLE": return "Available";
    case "UNAVAILABLE": return "Not available";
    case "NOT_APPLICABLE": return "Not applicable";
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

export function projectMarketDetailPresentation(detail: string | null) {
  return detail === null ? null : projectPresentationText(detail);
}

export const ENGINE_SCORE_CONTRIBUTION_COPY = {
  empty: "No available evidence dimensions for the primary score view.",
  ariaLabel: "Available evidence dimensions",
  description: "Rails show available recorded dimensions only. They are not expected to sum to the final score.",
} as const;

export interface EngineScoreView {
  persistedFinalScore: number | null;
  rating: string | null;
  availableDimensions: Array<{
    id: string;
    label: string;
    displayScore: number;
    contribution: number;
  }>;
  hasFallbackTreatment: boolean;
  methodologyHref: "#raw-evidence";
}

type ScoreProjectionInput = Pick<ScoreEvidence, "final_score" | "rating"> & {
  factors: Array<
    Pick<
      FactorEvidence,
      | "id"
      | "label"
      | "display_score"
      | "contribution"
      | "availability"
      | "calculation_state"
      | "fallback_applied"
    >
  >;
};

export function projectEngineScore(score: ScoreProjectionInput | null): EngineScoreView {
  if (!score) {
    return {
      persistedFinalScore: null,
      rating: null,
      availableDimensions: [],
      hasFallbackTreatment: false,
      methodologyHref: "#raw-evidence",
    };
  }

  const availableDimensions = score.factors.flatMap((factor) =>
    factor.availability === "AVAILABLE" &&
    Number.isFinite(factor.display_score) &&
    Number.isFinite(factor.contribution)
      ? [
          {
            id: factor.id,
            label: factor.label,
            displayScore: factor.display_score as number,
            contribution: factor.contribution as number,
          },
        ]
      : [],
  );

  return {
    persistedFinalScore: Number.isFinite(score.final_score) ? score.final_score : null,
    rating: score.rating,
    availableDimensions,
    hasFallbackTreatment: score.factors.some(
      (factor) =>
        factor.fallback_applied || factor.calculation_state === "NEUTRAL_FALLBACK",
    ),
    methodologyHref: "#raw-evidence",
  };
}

type ExplanationInput = {
  conclusion: Pick<
    EvidenceWorkspace["conclusion"],
    "status" | "summary" | "unavailable_factors"
  >;
  selected_company: Pick<EvidenceWorkspace["selected_company"], "evidence_summary">;
};

export function projectResearchExplanation(workspace: ExplanationInput) {
  const items = workspace.selected_company.evidence_summary.map((item) => ({ ...item }));
  return {
    status: workspace.conclusion.status,
    conclusion: workspace.conclusion.summary,
    unavailableFactors: [...workspace.conclusion.unavailable_factors],
    primaryItems: items.slice(0, 2),
  };
}

type StockResearchSnapshotInput = {
  selected_company: Pick<
    EvidenceWorkspace["selected_company"],
    "score" | "evidence_summary"
  >;
  conclusion: Pick<
    EvidenceWorkspace["conclusion"],
    "status" | "summary" | "unavailable_factors"
  >;
};

export function projectStockResearchSnapshot(workspace: StockResearchSnapshotInput) {
  const evidence = workspace.selected_company.evidence_summary;
  const strongest =
    evidence.find((item) => item.category === "SUPPORT") ??
    evidence.find((item) => item.category === "CONTEXT") ??
    null;
  const limitation =
    evidence.find((item) => item.category === "CONSTRAINT") ??
    evidence.find((item) => item.category === "DATA_GAP") ??
    null;
  const score = workspace.selected_company.score;

  return {
    why: score
      ? `Current candidate · rank ${score.rank} in this research snapshot`
      : "Current candidate in this research snapshot",
    state: workspace.conclusion.status,
    conclusion: projectPresentationText(workspace.conclusion.summary),
    strongestEvidence: strongest
      ? {
          kind: strongest.category === "SUPPORT" ? "EVIDENCE" : "CONTEXT",
          text: projectPresentationText(strongest.text),
        }
      : null,
    primaryLimitation:
      (limitation?.text && projectPresentationText(limitation.text)) ??
      (workspace.conclusion.unavailable_factors[0] && projectPresentationText(workspace.conclusion.unavailable_factors[0])) ??
      "No primary limitation recorded for this snapshot",
  };
}

type ThemeStrengthInput = Pick<
  NonNullable<EvidenceWorkspace["theme_context"]>,
  "strength_score" | "strength_availability" | "strength_components"
>;

export function projectThemeStrengthSummary(context: ThemeStrengthInput) {
  const hasNeutralFallback = context.strength_components.some(
    (component) => component.calculation_state === "NEUTRAL_FALLBACK",
  );
  const allNotComputed = context.strength_components.every(
    (component) => component.calculation_state === "NOT_COMPUTED",
  );
  if (context.strength_availability !== "AVAILABLE" || hasNeutralFallback) {
    return {
      displayScore: null,
      status: hasNeutralFallback
        ? "Unavailable / Neutral Fallback"
        : allNotComputed
          ? "Unavailable / Not Computed"
          : "Unavailable",
      auditPersistedScore:
        hasNeutralFallback && Number.isFinite(context.strength_score)
          ? context.strength_score
          : null,
    };
  }
  return {
    displayScore: Number.isFinite(context.strength_score)
      ? context.strength_score
      : null,
    status: "AVAILABLE",
    auditPersistedScore: null,
  };
}

type MarketTrajectoryInput = Pick<
  NonNullable<EvidenceWorkspace["market_context"]>,
  "date" | "availability" | "history"
>;

export function projectMarketStatusTrajectory(context: MarketTrajectoryInput) {
  if (context.availability !== "AVAILABLE") {
    return { points: [], currentIndex: null };
  }
  const points = context.history.map((point) => ({ ...point }));
  const currentIndex = points.findIndex((point) => point.date === context.date);
  return { points, currentIndex: currentIndex < 0 ? null : currentIndex };
}

export function projectMarketStatusVisualization(context: MarketTrajectoryInput) {
  const raw = projectMarketStatusTrajectory(context);
  const points = raw.points.map((point) => ({ ...point })).sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const currentIndex = points.findIndex((point) => point.date === context.date);
  return { points, currentIndex: currentIndex < 0 ? null : currentIndex };
}

type ThemeTrendInput = Pick<
  NonNullable<EvidenceWorkspace["theme_context"]>,
  "date" | "index_availability" | "index_history"
>;

export function projectThemeIndexTrend(context: ThemeTrendInput) {
  if (context.index_availability !== "AVAILABLE") {
    return { points: [], currentIndex: null, min: null, max: null };
  }
  const points = context.index_history.map((point) => ({ ...point }));
  if (!points.length) return { points, currentIndex: null, min: null, max: null };
  const values = points.map((point) => point.value);
  const currentIndex = points.findIndex((point) => point.date === context.date);
  return {
    points,
    currentIndex: currentIndex < 0 ? null : currentIndex,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

export function projectThemeIndexVisualization(context: ThemeTrendInput) {
  const raw = projectThemeIndexTrend(context);
  const points = raw.points.map((point) => ({ ...point })).sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  if (!points.length) return { points, currentIndex: null, min: null, max: null };
  const values = points.map((point) => point.value);
  const currentIndex = points.findIndex((point) => point.date === context.date);
  return {
    points,
    currentIndex: currentIndex < 0 ? null : currentIndex,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

type RawEvidenceInput = Pick<
  EvidenceWorkspace,
  | "schema_version"
  | "methodology_version"
  | "methodology_fingerprint"
  | "pipeline_version"
  | "pipeline_version_availability"
  | "request"
  | "coverage"
> & {
  selected_company: Pick<
    EvidenceWorkspace["selected_company"],
    "evidence_summary" | "price" | "score"
  >;
};

type RawCoverageMetric = {
  expected: number;
  observed: number;
  status: EvidenceWorkspace["coverage"]["stock_rows"]["status"];
  sourceDate: string | null;
};

function projectRawCoverageMetric(
  metric: EvidenceWorkspace["coverage"]["stock_rows"],
): RawCoverageMetric {
  return {
    expected: metric.expected,
    observed: metric.observed,
    status: metric.status,
    sourceDate: metric.source_date,
  };
}

export function formatRawCoverageMetric(metric: RawCoverageMetric) {
  return `${metric.observed}/${metric.expected} · ${metric.status} · source date ${metric.sourceDate ?? "Unavailable"}`;
}

export function projectRawEvidenceAudit(workspace: RawEvidenceInput) {
  return {
    schemaVersion: workspace.schema_version,
    methodologyVersion: workspace.methodology_version,
    methodologyFingerprint: workspace.methodology_fingerprint,
    pipelineVersion: workspace.pipeline_version,
    pipelineVersionAvailability: workspace.pipeline_version_availability,
    coverage: {
      stockRows: projectRawCoverageMetric(workspace.coverage.stock_rows),
      scoreRows: projectRawCoverageMetric(workspace.coverage.score_rows),
      marketIndices: projectRawCoverageMetric(workspace.coverage.market_indices),
      themeIndex: projectRawCoverageMetric(workspace.coverage.theme_index),
    },
    request: {
      requestedDate: workspace.request.requested_date,
      requestedCode: workspace.request.requested_code,
      dateResolution: workspace.request.date_resolution,
      codeResolution: workspace.request.code_resolution,
    },
    evidenceSummary: workspace.selected_company.evidence_summary.map((item) => ({
      id: item.id,
      category: item.category,
      text: item.text,
      sourceRefs: [...item.source_refs],
    })),
    factorAudit:
      workspace.selected_company.score?.factors.map((factor) => ({
        id: factor.id,
        label: factor.label,
        storedScore: factor.stored_score,
        effectiveScore: factor.effective_score,
        displayScore: factor.display_score,
        weight: factor.weight,
        contribution: factor.contribution,
        availability: factor.availability,
        calculationState: factor.calculation_state,
        fallbackApplied: factor.fallback_applied,
        fallbackValue: factor.fallback_value,
        fallbackReason: factor.fallback_reason,
        method: factor.method,
        inputs: factor.inputs.map((input) => ({
          name: input.name,
          value: input.value,
          unit: input.unit,
          sourceDate: input.source_date,
          availability: input.availability,
        })),
        sourceRefs: [...factor.source_refs],
      })) ?? [],
    priceAudit: workspace.selected_company.price
      ? {
          date: workspace.selected_company.price.date,
          open: workspace.selected_company.price.open,
          high: workspace.selected_company.price.high,
          low: workspace.selected_company.price.low,
          close: workspace.selected_company.price.close,
          volume: workspace.selected_company.price.volume,
          amount: workspace.selected_company.price.amount,
          changePct: workspace.selected_company.price.change_pct,
          turnover: workspace.selected_company.price.turnover,
          marketCap: workspace.selected_company.price.market_cap,
          marketCapAvailability:
            workspace.selected_company.price.market_cap_availability,
          historyPoints: workspace.selected_company.price.history_points,
          historyStart: workspace.selected_company.price.history_start_date,
          historyEnd: workspace.selected_company.price.history_end_date,
        }
      : null,
  };
}

type StockDetailFocusDecision =
  | {
      targetId: StockDetailModuleId | "research-workspace-heading" | typeof STOCK_WORKSPACE_SEARCH_TARGET_ID;
      disclosureId: string | null;
      internalTargetId: string | null;
    }
  | { targetId: "research-outputs"; homeSection: true };

export function resolveStockDetailAnchor(hash: string): StockDetailFocusDecision {
  const candidate = hash.replace(/^#/, "");
  if (candidate === STOCK_WORKSPACE_SEARCH_TARGET_ID) {
    return {
      targetId: STOCK_WORKSPACE_SEARCH_TARGET_ID,
      disclosureId: null,
      internalTargetId: STOCK_WORKSPACE_SEARCH_INPUT_ID,
    };
  }
  if (candidate === "score-decomposition") {
    return {
      targetId: "raw-evidence",
      disclosureId: "raw-evidence-disclosure",
      internalTargetId: "raw-evidence-methodology-heading",
    };
  }
  if ((STOCK_DETAIL_MODULE_IDS as readonly string[]).includes(candidate)) {
    return {
      targetId: candidate as StockDetailModuleId,
      disclosureId: candidate === "raw-evidence" ? "raw-evidence-disclosure" : null,
      internalTargetId: candidate === "raw-evidence" ? "raw-evidence-methodology-heading" : null,
    };
  }
  if (candidate === "triggered-rules") {
    return {
      targetId: "raw-evidence",
      disclosureId: "raw-evidence-disclosure",
      internalTargetId: "raw-evidence-conditions",
    };
  }
  if (candidate === "conclusion") {
    return {
      targetId: "evidence-summary",
      disclosureId: null,
      internalTargetId: null,
    };
  }
  if (candidate === "provenance") {
    return {
      targetId: "raw-evidence",
      disclosureId: "raw-evidence-disclosure",
      internalTargetId: "raw-evidence-provenance",
    };
  }
  if (candidate === "research-outputs") {
    return { targetId: "research-outputs", homeSection: true };
  }
  return {
    targetId: "research-workspace-heading",
    disclosureId: null,
    internalTargetId: null,
  };
}
