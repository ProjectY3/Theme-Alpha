import type { EvidenceWorkspace } from "../research-evidence/contract";
import type { EvidenceRequestState } from "../research-evidence/request-machine";
import { getHomepageCopy, type HomepageLocale } from "./homepage-locale";
export {
  HOMEPAGE_DOCUMENT_LOCALE_HEADER,
  buildHomepageLocaleHref,
  formatHomepageAvailability,
  formatHomepageMarketState,
  formatHomepageResearchState,
  getFullRankingCopy,
  getHomepageCopy,
  resolveHomepageDocumentLocale,
  resolveHomepageDocumentLocaleHeader,
  resolveHomepageLocale,
  resolveProductDocumentLocaleHeader,
  resolveProductHeaderPresentation,
  resolveProductRouteKind,
  resolveProductRouteLocale,
  resolveProductRouteTheme,
} from "./homepage-locale";
export type { HomepageCopy, HomepageLocale, ProductHeaderPresentation, ProductRouteKind } from "./homepage-locale";
import { projectPresentationText } from "./stock-presentation";
import {
  HERO_STAGE_SECTION_CONTRACT,
  HOME_NAVIGATION_TARGET_IDS,
  HOME_PRIMARY_SECTION_CONTRACT,
  HOME_PRIMARY_STAGE_CONTRACT,
  HOME_SECTION_IDS,
  buildHomeSectionHref,
} from "./navigation";

export const HOME_NAV_ITEMS = Object.freeze([
  Object.freeze({ key: "currentFocus", targetId: HOME_PRIMARY_SECTION_CONTRACT.currentFocus }),
  Object.freeze({ key: "researchSubjects", targetId: HOME_PRIMARY_SECTION_CONTRACT.researchSubjects }),
  Object.freeze({ key: "researchEvidence", targetId: HOME_PRIMARY_SECTION_CONTRACT.researchEvidence }),
  Object.freeze({ key: "search", targetId: HOME_PRIMARY_SECTION_CONTRACT.search }),
] as const);

const JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS: readonly string[] = Object.freeze([
  "research-workspace-heading",
  "research-network",
  "configured-research-search",
  "theme-strength",
  "market-context",
  "research-subjects",
  "current-focus",
]);

function isHomepageFocusTarget(targetId: string) {
  return JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS.includes(targetId)
    || (HOME_NAVIGATION_TARGET_IDS as readonly string[]).includes(targetId);
}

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
  if (isHomepageFocusTarget(candidate)) return candidate;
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
    scroll: !JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS.includes(targetId) && (
      hasOwnedHashTarget || ![
        "research-workspace-heading",
        "request-empty-heading",
        "request-error-heading",
      ].includes(targetId)
    ),
    scrollOffset,
  } as const;
}

export function resolveHomepageLinkFocusTarget(href: string, currentUrl: string) {
  const current = new URL(currentUrl);
  const destination = new URL(href, current);
  if (destination.origin !== current.origin || destination.pathname !== "/") return null;
  const candidate = destination.hash.replace(/^#/, "");
  return isHomepageFocusTarget(candidate) ? candidate : null;
}

export const HOMEPAGE_LINK_FOCUS_EVENT = "theme-alpha:homepage-link-focus";
export const HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT = "theme-alpha:homepage-search-focus-intent";
export const HOMEPAGE_STAGE_SETTLED_EVENT = "theme-alpha:homepage-stage-settled";
export const HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID = "configured-research-search-input";

export type HomepageSearchFocusState =
  | Readonly<{ phase: "idle"; completedLocation?: string }>
  | Readonly<{ phase: "requested" | "awaiting-settle"; destination: string; intentId: number }>;

export type HomepageSearchFocusEvent =
  | Readonly<{ type: "SEARCH_INTENT"; href: string; currentUrl: string }>
  | Readonly<{ type: "LOCATION_COMMITTED"; currentUrl: string; reducedMotion: boolean }>
  | Readonly<{ type: "STAGE_SETTLED"; currentUrl: string; hash: string }>
  | Readonly<{ type: "CANCEL" }>;

export type HomepageSearchFocusTransition = Readonly<{
  state: HomepageSearchFocusState;
  focusTargetId: typeof HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID | null;
}>;

export const initialHomepageSearchFocusState: HomepageSearchFocusState = Object.freeze({ phase: "idle" });

function homepageLocationKey(href: string, currentUrl: string) {
  const destination = new URL(href, currentUrl);
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

function homepageSearchTransition(
  state: HomepageSearchFocusState,
  focusTargetId: HomepageSearchFocusTransition["focusTargetId"] = null,
): HomepageSearchFocusTransition {
  return Object.freeze({ state, focusTargetId });
}

function completedHomepageSearchState(location: string): HomepageSearchFocusState {
  return Object.freeze({ phase: "idle", completedLocation: location });
}

function isHomepageSearchLocation(href: string) {
  const location = new URL(href, "https://theme-alpha.local");
  return location.pathname === "/" && location.hash === "#configured-research-search";
}

export function reduceHomepageSearchFocus(
  state: HomepageSearchFocusState,
  event: HomepageSearchFocusEvent,
): HomepageSearchFocusTransition {
  if (event.type === "CANCEL") return homepageSearchTransition(initialHomepageSearchFocusState);

  if (event.type === "SEARCH_INTENT") {
    if (resolveHomepageLinkFocusTarget(event.href, event.currentUrl) !== "configured-research-search") {
      return homepageSearchTransition(initialHomepageSearchFocusState);
    }
    const intentId = state.phase === "idle" ? 1 : state.intentId + 1;
    return homepageSearchTransition(Object.freeze({
      phase: "requested",
      destination: homepageLocationKey(event.href, event.currentUrl),
      intentId,
    }));
  }

  if (event.type === "LOCATION_COMMITTED") {
    const current = homepageLocationKey(event.currentUrl, event.currentUrl);
    if (!isHomepageSearchLocation(event.currentUrl)) {
      return homepageSearchTransition(initialHomepageSearchFocusState);
    }
    if (state.phase === "requested" && state.destination !== current) {
      return homepageSearchTransition(initialHomepageSearchFocusState);
    }
    if (state.phase === "awaiting-settle" && state.destination !== current) {
      return homepageSearchTransition(initialHomepageSearchFocusState);
    }
    if (state.phase === "idle" && state.completedLocation === current) {
      return homepageSearchTransition(state);
    }
    if (event.reducedMotion) {
      return homepageSearchTransition(completedHomepageSearchState(current), HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID);
    }
    return homepageSearchTransition(Object.freeze({
      phase: "awaiting-settle",
      destination: current,
      intentId: state.phase === "idle" ? 1 : state.intentId,
    }));
  }

  const current = homepageLocationKey(event.currentUrl, event.currentUrl);
  const settledHash = event.hash.startsWith("#") ? event.hash : `#${event.hash}`;
  if (state.phase === "requested") {
    if (
      current !== state.destination
      || settledHash !== "#configured-research-search"
      || !isHomepageSearchLocation(event.currentUrl)
    ) return homepageSearchTransition(state);
    const committed = reduceHomepageSearchFocus(state, {
      type: "LOCATION_COMMITTED",
      currentUrl: event.currentUrl,
      reducedMotion: false,
    });
    return reduceHomepageSearchFocus(committed.state, event);
  }
  if (state.phase !== "awaiting-settle") return homepageSearchTransition(state);
  if (
    current !== state.destination
    || settledHash !== "#configured-research-search"
    || !isHomepageSearchLocation(event.currentUrl)
  ) return homepageSearchTransition(state);
  return homepageSearchTransition(completedHomepageSearchState(current), HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID);
}

export type HomepageSearchIntentCoordinatorDependencies = Readonly<{
  begin: () => void;
  transition: (event: Extract<HomepageSearchFocusEvent, { type: "SEARCH_INTENT" }>) => void;
}>;

export function coordinateHomepageSearchIntent(
  detail: unknown,
  dependencies: HomepageSearchIntentCoordinatorDependencies,
) {
  if (
    typeof detail !== "object"
    || detail === null
    || !("href" in detail)
    || !("currentUrl" in detail)
    || typeof detail.href !== "string"
    || typeof detail.currentUrl !== "string"
  ) return Object.freeze({ accepted: false, focusTargetId: null });
  if (resolveHomepageLinkFocusTarget(detail.href, detail.currentUrl) !== "configured-research-search") {
    return Object.freeze({ accepted: false, focusTargetId: null });
  }
  dependencies.begin();
  dependencies.transition({
    type: "SEARCH_INTENT",
    href: detail.href,
    currentUrl: detail.currentUrl,
  });
  return Object.freeze({
    accepted: true,
    focusTargetId: HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID,
  });
}

export type HomepageSearchFocusTargetDependencies = Readonly<{
  lookupTarget: (targetId: string) => Readonly<{
    focus: (options: Readonly<{ preventScroll: boolean }>) => void;
  }> | null;
  activeElementId: () => string | null;
  onFocused: () => void;
  onFocusMiss: () => void;
}>;

export function focusHomepageSearchTarget(
  targetId: string | null,
  dependencies: HomepageSearchFocusTargetDependencies,
) {
  if (!targetId) return true;
  const target = dependencies.lookupTarget(targetId);
  target?.focus({ preventScroll: true });
  if (dependencies.activeElementId() === targetId) {
    dependencies.onFocused();
    return true;
  }
  dependencies.onFocusMiss();
  return false;
}

export type HomepageGenericFocusCoordinatorDependencies = Readonly<{
  currentUrl: string;
  consume: (targetId: string) => boolean;
  shouldSuppress: (targetId: string) => boolean;
  schedule: (callback: () => void) => void;
  complete: (targetId: string, suppress: boolean) => void;
}>;

export function coordinateHomepageGenericFocus(
  detail: unknown,
  dependencies: HomepageGenericFocusCoordinatorDependencies,
) {
  if (typeof detail !== "string") return false;
  const targetId = resolveHomepageLinkFocusTarget(`/#${detail}`, dependencies.currentUrl);
  if (!targetId) return false;
  const suppress = dependencies.consume(targetId) || dependencies.shouldSuppress(targetId);
  dependencies.schedule(() => dependencies.complete(targetId, suppress));
  return true;
}

export function shouldSuppressHomepageSearchGenericFocus(
  state: HomepageSearchFocusState,
  targetId: string,
) {
  return state.phase !== "idle" && targetId === "research-network";
}

export function isHomepageSearchFocusDestinationCurrent(
  state: HomepageSearchFocusState,
  currentUrl: string,
) {
  return state.phase !== "idle"
    && state.destination === homepageLocationKey(currentUrl, currentUrl);
}

export function isHomepageSearchFocusHrefCurrent(href: string, currentUrl: string) {
  const transition = reduceHomepageSearchFocus(initialHomepageSearchFocusState, {
    type: "SEARCH_INTENT",
    href,
    currentUrl,
  });
  return isHomepageSearchFocusDestinationCurrent(transition.state, currentUrl);
}

export function consumeHomepageSearchPairedGenericFocusSuppression(
  pending: boolean,
  targetId: string,
) {
  const suppress = pending && targetId === "research-network";
  return Object.freeze({
    pending: pending && !suppress,
    suppress,
  });
}

export function createHomepageSearchPairedGenericFocusGuard(
  scheduleMicrotask: (callback: () => void) => void = queueMicrotask,
) {
  let pending = false;
  let generation = 0;
  return Object.freeze({
    begin() {
      pending = true;
      const ownedGeneration = ++generation;
      scheduleMicrotask(() => {
        if (generation === ownedGeneration) pending = false;
      });
    },
    consume(targetId: string) {
      const transition = consumeHomepageSearchPairedGenericFocusSuppression(pending, targetId);
      pending = transition.pending;
      if (transition.suppress) generation += 1;
      return transition.suppress;
    },
  });
}

export type HomepageNavigationDisclosureEvent = "TOGGLE" | "ESCAPE" | "SELECT" | "LOCALE" | "ROUTE";

export function resolveHomepageNavigationDisclosure(
  state: Readonly<{ open: boolean }>,
  event: HomepageNavigationDisclosureEvent,
) {
  if (event === "TOGGLE") {
    return Object.freeze({
      state: Object.freeze({ open: !state.open }),
      restoreTrigger: false,
    });
  }
  return Object.freeze({
    state: Object.freeze({ open: false }),
    restoreTrigger: event === "ESCAPE" && state.open,
  });
}

export function announceHomepageLinkFocus(href: string, currentUrl: string, emit: (targetId: string) => void) {
  const target = resolveHomepageLinkFocusTarget(href, currentUrl);
  if (target) {
    const preserveControllerTarget = JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS.includes(target)
      && target !== HOME_PRIMARY_SECTION_CONTRACT.search;
    const stageTarget = !preserveControllerTarget && target in HOME_PRIMARY_STAGE_CONTRACT
      ? HOME_PRIMARY_STAGE_CONTRACT[target as keyof typeof HOME_PRIMARY_STAGE_CONTRACT]
      : target;
    emit(stageTarget);
  }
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

function requestStateMessage(state: EvidenceRequestState, locale: HomepageLocale) {
  const copy = getHomepageCopy(locale).request;
  if (state.kind === "idle" || state.kind === "loading") return copy.loadingSnapshot;
  if (state.kind === "empty") return copy.noSnapshot;
  if (state.kind === "error") return copy.unavailableSnapshot;
  return state.workspace.research_state === "INSUFFICIENT"
    ? copy.incompleteSnapshot
    : copy.availableSnapshot;
}

export function projectHomepageSectionOwners(state: EvidenceRequestState, locale?: HomepageLocale) {
  const resolvedLocale = locale ?? "en";
  const message = requestStateMessage(state, resolvedLocale);
  const copy = getHomepageCopy(resolvedLocale).sections;
  const labels: Record<(typeof HOME_SECTION_IDS)[number], string> = {
    "research-network": copy.researchNetwork, "market-context": copy.marketContext,
    "research-state": copy.researchState, "evidence-overview": copy.evidenceOverview,
    signals: locale === undefined ? "Research Conditions" : copy.signals,
    "research-outputs": copy.researchOutputs, "system-proof": copy.systemProof,
  };
  return HOME_SECTION_IDS.map((id) => ({ id, label: labels[id], message }));
}

type HeroProofWorkspace = Pick<EvidenceWorkspace, "research_state" | "coverage">;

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
    label: partial ? "Partial research snapshot" : "Exact-date research snapshot",
    items: [
      "DYNAMIC RESEARCH UNIVERSE",
      "CURRENT CANDIDATES",
      partial ? "PARTIAL EVIDENCE" : "RESEARCH EVIDENCE AVAILABLE",
    ],
  };
}

export function resolveHomepageLocaleQueryRepresentation(
  values: readonly string[],
): HomepageLocale | undefined {
  return values.length === 1 && (values[0] === "zh" || values[0] === "en")
    ? values[0]
    : undefined;
}

function resolveHeaderLocaleQuery(
  locale: HomepageLocale,
  representation?: HomepageLocale,
) {
  if (representation !== undefined && representation !== locale) {
    throw new Error("locale representation must match active locale");
  }
  return representation;
}

export function buildHeaderHomeLinks(
  context: HomeContext,
  locale?: HomepageLocale,
  localeQueryRepresentation?: HomepageLocale,
) {
  const resolvedLocale = locale ?? "en";
  const copy = getHomepageCopy(resolvedLocale);
  return Object.freeze(HOME_NAV_ITEMS.map((item) => Object.freeze({
    key: item.key,
    targetId: item.targetId,
    label: copy.nav[item.key],
    href: buildHomeSectionHref({
      ...context,
      lang: resolveHeaderLocaleQuery(
        resolvedLocale,
        localeQueryRepresentation ?? (locale === "en" ? "en" : undefined),
      ),
      section: item.targetId,
    }),
  })));
}

export function buildHomepageBrandHref(
  context: HomeContext,
  locale: HomepageLocale,
  localeQueryRepresentation?: HomepageLocale,
) {
  return buildHomeSectionHref({
    ...context,
    lang: resolveHeaderLocaleQuery(
      locale,
      localeQueryRepresentation ?? (locale === "en" ? "en" : undefined),
    ),
    section: "research-network",
  });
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
  | "market_context"
> &
  Partial<Pick<EvidenceWorkspace, "selected_company">>;

export function projectHomepageWorkspace(workspace: HomepageWorkspaceInput) {
  return {
    researchDate: workspace.research_date,
    researchState: workspace.research_state,
    marketState: workspace.market_context?.status ?? "Unavailable",
  };
}

type SystemProofAuditInput = Pick<
  EvidenceWorkspace,
  | "schema_version"
  | "methodology_version"
  | "methodology_fingerprint"
  | "pipeline_version"
  | "pipeline_version_availability"
  | "theme"
  | "request"
  | "research_date"
  | "latest_data_date"
  | "generated_at"
  | "research_state"
  | "coverage"
  | "ranking"
  | "warnings"
  | "provenance"
  | "outputs"
>;

export function projectSystemProofAudit(workspace: SystemProofAuditInput | null) {
  if (!workspace) return { availability: "UNAVAILABLE" as const, record: null };

  return {
    availability: "AVAILABLE" as const,
    record: {
      schema_version: workspace.schema_version,
      methodology_version: workspace.methodology_version,
      methodology_fingerprint: workspace.methodology_fingerprint,
      pipeline_version: workspace.pipeline_version,
      pipeline_version_availability: workspace.pipeline_version_availability,
      theme: { ...workspace.theme },
      request: { ...workspace.request },
      research_date: workspace.research_date,
      latest_data_date: workspace.latest_data_date,
      generated_at: workspace.generated_at,
      research_state: workspace.research_state,
      coverage: {
        stock_rows: { ...workspace.coverage.stock_rows },
        score_rows: { ...workspace.coverage.score_rows },
        market_indices: { ...workspace.coverage.market_indices },
        theme_index: { ...workspace.coverage.theme_index },
      },
      ranking: {
        date: workspace.ranking.date,
        total: workspace.ranking.total,
        sort: workspace.ranking.sort,
      },
      warnings: workspace.warnings.map((warning) => ({
        ...warning,
        source_refs: [...warning.source_refs],
      })),
      provenance: workspace.provenance.map((source) => ({
        ...source,
        fields: [...source.fields],
        configured_provider_chain: [...source.configured_provider_chain],
      })),
      outputs: workspace.outputs.map((output) => ({ ...output })),
    },
  };
}

type EngineWorkspaceInput = Pick<
  EvidenceWorkspace,
  "research_date" | "research_state" | "coverage" | "warnings"
> & Partial<Pick<EvidenceWorkspace, "selected_company">>;

export function projectResearchEngineState(workspace: EngineWorkspaceInput) {
  const capabilityText = {
    COMPLETE: "This snapshot is ready for review.",
    CONSTRAINED: "Review is limited by the recorded research constraints.",
    INSUFFICIENT: "Available evidence does not support a complete system-level research conclusion.",
  }[workspace.research_state];
  const constraints = workspace.warnings.map((warning) => projectPresentationText(warning.message));
  return {
    researchDate: workspace.research_date,
    researchState: workspace.research_state,
    coverage: `${workspace.coverage.stock_rows.observed}/${workspace.coverage.stock_rows.expected} stocks · ${workspace.coverage.score_rows.observed}/${workspace.coverage.score_rows.expected} scores`,
    constraints,
    capabilityText,
    primaryConstraint: constraints[0] ?? "No additional limitation recorded for this snapshot",
  };
}
