import type { EvidenceWorkspace } from "./contract";

type CompactInput = Pick<
  EvidenceWorkspace,
  "research_date" | "latest_data_date" | "research_state" | "coverage" | "market_context" | "theme_context"
>;

export function projectCompactContext(workspace: CompactInput) {
  return {
    researchDate: workspace.research_date,
    freshness: workspace.latest_data_date === workspace.research_date ? "Exact-date" : `Latest ${workspace.latest_data_date ?? "unavailable"}`,
    researchState: workspace.research_state,
    stockCoverage: `${workspace.coverage.stock_rows.observed} / ${workspace.coverage.stock_rows.expected}`,
    scoreCoverage: `${workspace.coverage.score_rows.observed} / ${workspace.coverage.score_rows.expected}`,
    indexCoverage: `${workspace.coverage.market_indices.observed} / ${workspace.coverage.market_indices.expected}`,
    marketStatus: workspace.market_context
      ? `${workspace.market_context.status} / ${workspace.market_context.availability}`
      : "Unavailable",
    themeStatus: workspace.theme_context
      ? `Index ${workspace.theme_context.index_availability} / Strength ${workspace.theme_context.strength_availability}`
      : "Unavailable",
  };
}

export function mobileDisclosureModel(factorIds: Array<"correlation" | "technical" | "overlap" | "value">) {
  return {
    factors: factorIds.map((id, index) => ({ id, open: index < 2 })),
    priceOpen: false,
    rulesOpen: false,
    provenanceOpen: false,
  };
}

export function resolveResponsiveDisclosure(isDesktop: boolean, mobileOpen: boolean) { return isDesktop || mobileOpen; }

type FactorAvailabilityInput = { id: string; label: string; availability: string; calculation_state: string; display_score: number | null };
const calculationStateLabels = { OBSERVED: "Observed", DERIVED: "Derived", NEUTRAL_FALLBACK: "Neutral Fallback", NOT_COMPUTED: "Not Computed" } as const;

export function projectFactorAvailabilitySummary(factors: FactorAvailabilityInput[]) {
  return factors.map((factor) => {
    if (factor.availability === "NOT_APPLICABLE") return { id: factor.id, label: factor.label, status: "Not Applicable", value: "—" };
    if (factor.availability !== "AVAILABLE" && factor.availability !== "UNAVAILABLE") throw new Error(`Unsupported factor availability state: ${factor.availability}`);
    const state = calculationStateLabels[factor.calculation_state as keyof typeof calculationStateLabels];
    if (!state) throw new Error(`Unsupported factor availability state: ${factor.calculation_state}`);
    return { id: factor.id, label: factor.label, status: `${factor.availability === "AVAILABLE" ? "Available" : "Unavailable"} / ${state}`, value: factor.availability === "AVAILABLE" && factor.display_score !== null ? factor.display_score.toFixed(2) : "—" };
  });
}
