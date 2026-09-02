import type {
  EvidenceWorkspace,
  FactorEvidence,
  ScoreEvidence,
} from "../research-evidence/contract";

export const STOCK_DETAIL_MODULE_IDS = [
  "evidence-summary",
  "price-activity",
  "score-decomposition",
  "market-context",
  "timeline",
  "raw-evidence",
] as const;

export type StockDetailModuleId = (typeof STOCK_DETAIL_MODULE_IDS)[number];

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
> & {
  selected_company: Pick<
    EvidenceWorkspace["selected_company"],
    "evidence_summary" | "price" | "score"
  >;
};

export function projectRawEvidenceAudit(workspace: RawEvidenceInput) {
  return {
    schemaVersion: workspace.schema_version,
    methodologyVersion: workspace.methodology_version,
    methodologyFingerprint: workspace.methodology_fingerprint,
    pipelineVersion: workspace.pipeline_version,
    pipelineVersionAvailability: workspace.pipeline_version_availability,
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
      targetId: StockDetailModuleId | "research-workspace-heading";
      disclosureId: string | null;
      internalTargetId: string | null;
    }
  | { targetId: "research-outputs"; homeSection: true };

export function resolveStockDetailAnchor(hash: string): StockDetailFocusDecision {
  const candidate = hash.replace(/^#/, "");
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
      internalTargetId: "research-explanation-conclusion",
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
