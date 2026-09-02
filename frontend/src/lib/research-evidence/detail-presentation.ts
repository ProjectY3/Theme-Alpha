import type { EvidenceWorkspace } from "./contract";

type CompanyEvidence = EvidenceWorkspace["selected_company"];
type MarketContext = NonNullable<EvidenceWorkspace["market_context"]>;
type ThemeContext = NonNullable<EvidenceWorkspace["theme_context"]>;
type StrengthComponent = ThemeContext["strength_components"][number];

export function projectRuleAudit(
  company: Pick<CompanyEvidence, "rule_evaluations" | "rule_groups" | "rule_events">,
) {
  return {
    evaluations: company.rule_evaluations.map((rule) => ({
      ...rule,
      source_refs: [...rule.source_refs],
    })),
    groups: company.rule_groups.map((group) => ({ ...group })),
    events: company.rule_events.map((event) => ({
      ...event,
      source_refs: [...event.source_refs],
    })),
  };
}

export function projectMarketContext(context: MarketContext) {
  return {
    weightedChangePct: context.weighted_change_pct,
    history: context.history.map((item) => ({ ...item })),
  };
}

export function projectThemeContext(context: ThemeContext) {
  return {
    indexChangePct: context.index_change_pct,
    indexHistory: context.index_history.map((item) => ({ ...item })),
    labels: context.labels.slice(0, 10).map((item) => ({ ...item })),
  };
}

export function projectStrengthComponents(components: StrengthComponent[]) {
  return components.map((component) => {
    const neutralFallback = component.calculation_state === "NEUTRAL_FALLBACK";
    const unavailable = component.availability === "UNAVAILABLE";
    return {
      id: component.id,
      displayScore: unavailable ? null : component.score,
      status: neutralFallback
        ? "Unavailable / Neutral Fallback"
        : unavailable
          ? `Unavailable / ${component.calculation_state === "NOT_COMPUTED" ? "Not Computed" : component.calculation_state}`
          : component.calculation_state,
      fallbackReason: component.fallback_reason,
      auditEffectiveScore: neutralFallback ? component.score : null,
    };
  });
}
