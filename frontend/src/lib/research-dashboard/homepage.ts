import type { EvidenceWorkspace } from "../research-evidence/contract";
import type { EvidenceRequestState } from "../research-evidence/request-machine";
import {
  HEADER_SECTION_CONTRACT,
  HERO_STAGE_SECTION_CONTRACT,
  HOME_SECTION_IDS,
  buildHomeSectionHref,
} from "./navigation";

export const HOME_NAV_ITEMS = [
  { key: "researchSystem", label: "Research System" },
  { key: "researchEvidence", label: "Research Evidence" },
  { key: "methodology", label: "Methodology" },
] as const;

type HomeContext = { theme?: string; date?: string };

type HomepageQuery = {
  theme?: string | string[];
  date?: string | string[];
};

function oneQueryValue(value: string | string[] | undefined, name: "theme" | "date") {
  if (Array.isArray(value)) throw new Error(`ambiguous ${name} context`);
  return value;
}

export function resolveHomepageContext(query: HomepageQuery): { theme: string; date?: string } {
  const rawTheme = oneQueryValue(query.theme, "theme");
  const rawDate = oneQueryValue(query.date, "date");
  const theme = rawTheme === undefined ? "AI" : rawTheme.trim();
  if (!theme) throw new Error("theme must be non-empty");
  buildHomeSectionHref({ theme, date: rawDate, section: "research-network" });
  return { theme, date: rawDate };
}

export function resolveHomepageStateFocusTarget(hash: string, stateFallback: string | null) {
  const candidate = hash.replace(/^#/, "");
  if ((HOME_SECTION_IDS as readonly string[]).includes(candidate)) return candidate;
  return stateFallback ?? "research-workspace-heading";
}

export function resolveHomepageFocusBehavior(targetId: string, hasOwnedHashTarget: boolean) {
  const scrollOffset = [
    "request-empty-heading",
    "request-error-heading",
    "retry-evidence-button",
  ].includes(targetId) ? 80 : 0;
  return {
    focus: true,
    scroll: hasOwnedHashTarget || targetId !== "research-workspace-heading",
    scrollOffset,
  } as const;
}

export function resolveHomepageLinkFocusTarget(href: string, currentUrl: string) {
  const current = new URL(currentUrl);
  const destination = new URL(href, current);
  if (destination.origin !== current.origin || destination.pathname !== "/") return null;
  const candidate = destination.hash.replace(/^#/, "");
  return (HOME_SECTION_IDS as readonly string[]).includes(candidate) ? candidate : null;
}

export const HOMEPAGE_LINK_FOCUS_EVENT = "theme-alpha:homepage-link-focus";

export function announceHomepageLinkFocus(href: string, currentUrl: string, emit: (targetId: string) => void) {
  const target = resolveHomepageLinkFocusTarget(href, currentUrl);
  if (target) emit(target);
  return target;
}

export function projectHomepageRequestState(state: EvidenceRequestState) {
  if (state.kind === "error") {
    return {
      kind: state.kind,
      retryable: state.canRetry,
      status: state.status,
      code: state.error.code,
      requestId: state.error.request_id,
    };
  }
  if (state.kind === "empty") {
    return {
      kind: state.kind,
      retryable: false,
      status: null,
      code: state.empty.code,
      requestId: null,
    };
  }
  return { kind: state.kind, retryable: false, status: null, code: null, requestId: null };
}

const HOME_SECTION_LABELS: Record<(typeof HOME_SECTION_IDS)[number], string> = {
  "research-network": "Research Network",
  "market-context": "Market / Daily Context",
  "research-state": "Research Engine / State",
  "evidence-overview": "Evidence Overview",
  signals: "Research Conditions",
  "research-outputs": "Research Outputs",
  "system-proof": "System Proof",
};

function requestStateMessage(state: EvidenceRequestState) {
  if (state.kind === "idle" || state.kind === "loading") return "Loading exact-date snapshot.";
  if (state.kind === "empty") return "No research snapshot is available for this request.";
  if (state.kind === "error") return "Research snapshot unavailable.";
  return state.workspace.research_state === "INSUFFICIENT"
    ? "Persisted evidence is incomplete for this exact-date snapshot."
    : "Persisted exact-date workspace is available.";
}

export function projectHomepageSectionOwners(state: EvidenceRequestState) {
  const message = requestStateMessage(state);
  return HOME_SECTION_IDS.map((id) => ({ id, label: HOME_SECTION_LABELS[id], message }));
}

type HeroProofWorkspace = Pick<EvidenceWorkspace, "research_state" | "coverage" | "provenance">;

export function projectHeroProof(state: EvidenceRequestState | { kind: "data"; workspace: HeroProofWorkspace }) {
  if (state.kind === "idle" || state.kind === "loading") {
    return { label: "Research snapshot status", items: ["Loading exact-date snapshot"] };
  }
  if (state.kind === "empty") {
    return { label: "Research snapshot status", items: ["No research snapshot"] };
  }
  if (state.kind === "error") {
    return { label: "Research snapshot status", items: ["Research snapshot unavailable"] };
  }
  const { coverage } = state.workspace;
  const partial = state.workspace.research_state === "INSUFFICIENT"
    || Object.values(coverage).some((item) => item.status !== "COMPLETE");
  return {
    label: partial ? "Partial exact-date snapshot" : "Exact-date research snapshot",
    items: [
      `${coverage.stock_rows.observed}/${coverage.stock_rows.expected} STOCK COVERAGE`,
      `${coverage.score_rows.observed}/${coverage.score_rows.expected} SCORE COVERAGE`,
      `${coverage.market_indices.observed}/${coverage.market_indices.expected} MARKET INDEX`,
      `${coverage.theme_index.observed}/${coverage.theme_index.expected} THEME INDEX`,
      `${state.workspace.provenance.length} PROVENANCE SOURCES`,
    ],
  };
}

export function buildHeaderHomeLinks(context: HomeContext) {
  return HOME_NAV_ITEMS.map((item) => ({
    label: item.label,
    href: buildHomeSectionHref({
      ...context,
      section: HEADER_SECTION_CONTRACT[item.key],
    }),
  }));
}

export function buildHeroHomeLinks(context: HomeContext) {
  return Object.entries(HERO_STAGE_SECTION_CONTRACT).map(([stage, section]) => ({
    stage,
    href: buildHomeSectionHref({ ...context, section }),
  }));
}

export function buildHomepageRequestKey({ theme, date }: HomeContext & { hash?: string }) {
  buildHomeSectionHref({ theme, date, section: "research-network" });
  return `${theme?.trim() ?? ""}|${date ?? ""}`;
}

type HomepageWorkspaceInput = Pick<
  EvidenceWorkspace,
  | "research_date"
  | "research_state"
  | "coverage"
  | "market_context"
  | "ranking"
> &
  Partial<Pick<EvidenceWorkspace, "selected_company">>;

function metric(metric: EvidenceWorkspace["coverage"][keyof EvidenceWorkspace["coverage"]]) {
  return `${metric.observed}/${metric.expected}`;
}

export function projectHomepageWorkspace(workspace: HomepageWorkspaceInput) {
  return {
    researchDate: workspace.research_date,
    researchState: workspace.research_state,
    coverage: {
      scores: metric(workspace.coverage.score_rows),
      theme: metric(workspace.coverage.theme_index),
    },
    marketState: workspace.market_context?.status ?? "Unavailable",
    universeSize: workspace.ranking.total,
  };
}

type EngineWorkspaceInput = Pick<
  EvidenceWorkspace,
  "research_date" | "research_state" | "pipeline_version_availability" | "coverage" | "warnings"
> & Partial<Pick<EvidenceWorkspace, "selected_company">>;

export function projectResearchEngineState(workspace: EngineWorkspaceInput) {
  const capabilityText = {
    COMPLETE: "Persisted exact-date workspace is available for review.",
    CONSTRAINED: "Review is limited to persisted evidence under the recorded constraints.",
    INSUFFICIENT: "Persisted evidence does not support a complete system-level research conclusion.",
  }[workspace.research_state];
  return {
    researchDate: workspace.research_date,
    researchState: workspace.research_state,
    coverage: `${workspace.coverage.stock_rows.observed}/${workspace.coverage.stock_rows.expected} stocks · ${workspace.coverage.score_rows.observed}/${workspace.coverage.score_rows.expected} scores`,
    constraints: workspace.warnings.map((warning) => warning.message),
    capabilityText,
    primaryConstraint: workspace.warnings[0]?.message ?? "No persisted root constraint",
    pipelineLabel: "Pipeline version availability",
    pipelineAvailability: workspace.pipeline_version_availability,
  };
}
