import { INDEX_IDS, type EvidenceWorkspace, type RankingItem } from "../research-evidence/contract";
import { projectPresentationText } from "./stock-presentation";
import { getHomepageCopy, type HomepageLocale } from "./homepage-locale";
import {
  buildFullRankingHref,
  buildStockDetailHref,
  resolveLegacyRoute,
} from "./navigation";

type HomepageEvidenceLine = {
  kind: "EVIDENCE" | "CONTEXT";
  text: string;
};

export type HomepageUniverseState = {
  observation: "none" | "sparse" | "established";
  consistency: "unavailable" | "partial" | "aligned";
  distribution: "none" | "single" | "clustered" | "distinct";
  evidence: "unavailable" | "contextual" | "supported";
  context: "unavailable" | "limited" | "observed";
  focus: "none" | "insufficient" | "constrained" | "formed";
  description: string;
};

function projectUniverseObservation(workspace: EvidenceWorkspace) {
  const loadedCandidates = workspace.ranking.items.length;
  if (loadedCandidates === 0) return "none" as const;
  if (loadedCandidates < 3) return "sparse" as const;
  return "established" as const;
}

function projectUniverseConsistency(workspace: EvidenceWorkspace) {
  const contributions = (workspace.ranking.items[0]?.factor_summary ?? [])
    .filter(
      (factor) =>
        factor.availability === "AVAILABLE" &&
        factor.contribution !== null &&
        Number.isFinite(factor.contribution),
    )
    .map((factor) => factor.contribution as number);
  if (contributions.length === 0) return "unavailable" as const;

  const allPositive = contributions.every((contribution) => contribution > 0);
  const allNegative = contributions.every((contribution) => contribution < 0);
  if (
    contributions.length >= 2 &&
    (allPositive || allNegative)
  ) {
    return "aligned" as const;
  }
  return "partial" as const;
}

function projectUniverseDistribution(workspace: EvidenceWorkspace) {
  const candidates = workspace.ranking.items;
  if (candidates.length === 0) return "none" as const;
  if (candidates.length === 1) return "single" as const;
  return candidates[0]!.rating === candidates[1]!.rating
    ? "clustered" as const
    : "distinct" as const;
}

function projectUniverseEvidence(workspace: EvidenceWorkspace) {
  const featured = workspace.ranking.items[0];
  if (
    featured === undefined ||
    workspace.selected_company.subject.code !== featured.code
  ) {
    return "unavailable" as const;
  }
  const evidence = workspace.selected_company.evidence_summary;
  if (evidence.some((item) => item.category === "SUPPORT")) {
    return "supported" as const;
  }
  if (
    evidence.some(
      (item) =>
        item.category === "CONTEXT" ||
        item.category === "CONSTRAINT" ||
        item.category === "DATA_GAP",
    )
  ) {
    return "contextual" as const;
  }
  return "unavailable" as const;
}

function projectUniverseContext(workspace: EvidenceWorkspace) {
  const marketAvailable = workspace.market_context?.availability === "AVAILABLE";
  const themeAvailable =
    workspace.theme_context?.index_availability === "AVAILABLE" ||
    workspace.theme_context?.strength_availability === "AVAILABLE";
  if (!marketAvailable && !themeAvailable) return "unavailable" as const;

  const market = workspace.market_context;
  const marketObserved =
    marketAvailable &&
    market?.evidence_quality === "FULL" &&
    market.indices.length === INDEX_IDS.length &&
    market.indices.every(
      (index, position) =>
        index.id === INDEX_IDS[position] &&
        index.availability === "AVAILABLE" &&
        index.change_pct !== null &&
        Number.isFinite(index.change_pct),
    ) &&
    market.weighted_change_pct !== null &&
    Number.isFinite(market.weighted_change_pct);
  const theme = workspace.theme_context;
  const themeComponentsObserved =
    theme !== null &&
    theme.strength_components.length > 0 &&
    theme.strength_components.every(
      (component) =>
        component.availability === "AVAILABLE" &&
        component.score !== null &&
        Number.isFinite(component.score) &&
        (component.calculation_state === "OBSERVED" ||
          component.calculation_state === "DERIVED"),
    );
  const themeObserved =
    theme?.index_availability === "AVAILABLE" &&
    theme.strength_availability === "AVAILABLE" &&
    theme.evidence_quality === "FULL" &&
    theme.index_value !== null &&
    Number.isFinite(theme.index_value) &&
    theme.index_change_pct !== null &&
    Number.isFinite(theme.index_change_pct) &&
    theme.strength_score !== null &&
    Number.isFinite(theme.strength_score) &&
    themeComponentsObserved;

  return marketObserved && themeObserved ? "observed" as const : "limited" as const;
}

function projectUniverseFocus(
  workspace: EvidenceWorkspace,
  evidence: HomepageUniverseState["evidence"],
  context: HomepageUniverseState["context"],
) {
  const featured = workspace.ranking.items[0];
  if (
    featured === undefined ||
    projectResearchSubject(featured, {
      theme: workspace.theme.name,
      date: workspace.research_date,
    }).href === null
  ) {
    return "none" as const;
  }
  if (workspace.research_state === "INSUFFICIENT" || evidence === "unavailable") {
    return "insufficient" as const;
  }
  if (
    workspace.research_state === "CONSTRAINED" ||
    evidence === "contextual" ||
    context !== "observed"
  ) {
    return "constrained" as const;
  }
  return "formed" as const;
}

function describeHomepageUniverse(state: Omit<HomepageUniverseState, "description">, locale: HomepageLocale) {
  const copy = getHomepageCopy(locale).universe;
  const observation = {
    none: copy.observationNone,
    sparse: copy.observationSparse,
    established: copy.observationEstablished,
  }[state.observation];
  const consistency = {
    unavailable: copy.consistencyUnavailable,
    partial: copy.consistencyPartial,
    aligned: copy.consistencyAligned,
  }[state.consistency];
  const distribution = {
    none: copy.distributionNone,
    single: copy.distributionSingle,
    clustered: copy.distributionClustered,
    distinct: copy.distributionDistinct,
  }[state.distribution];
  const evidence = {
    unavailable: copy.evidenceUnavailable,
    contextual: copy.evidenceContextual,
    supported: copy.evidenceSupported,
  }[state.evidence];
  const focus = {
    none: copy.focusNone,
    insufficient: copy.focusInsufficient,
    constrained: copy.focusConstrained,
    formed: copy.focusFormed,
  }[state.focus];
  const context = {
    unavailable: copy.contextUnavailable,
    limited: copy.contextLimited,
    observed: copy.contextObserved,
  }[state.context];
  return `${observation}${consistency}${distribution}${evidence}${focus}${context}`;
}

export function projectHomepageUniverseState(
  workspace: EvidenceWorkspace,
  locale: HomepageLocale = "en",
): HomepageUniverseState {
  const observation = projectUniverseObservation(workspace);
  const consistency = projectUniverseConsistency(workspace);
  const distribution = projectUniverseDistribution(workspace);
  const evidence = projectUniverseEvidence(workspace);
  const context = projectUniverseContext(workspace);
  const focus = projectUniverseFocus(workspace, evidence, context);
  const state = { observation, consistency, distribution, evidence, context, focus };
  return { ...state, description: describeHomepageUniverse(state, locale) };
}

function projectHomepageSubjectEvidence(workspace: EvidenceWorkspace) {
  const items = workspace.selected_company.evidence_summary;
  const strongest =
    items.find((item) => item.category === "SUPPORT") ??
    items.find((item) => item.category === "CONTEXT") ??
    null;
  const limitation =
    items.find((item) => item.category === "CONSTRAINT") ??
    items.find((item) => item.category === "DATA_GAP") ??
    null;

  return {
    strongestEvidence: strongest
      ? {
          kind: strongest.category === "SUPPORT" ? "EVIDENCE" : "CONTEXT",
          text: projectPresentationText(strongest.text),
        } satisfies HomepageEvidenceLine
      : null,
    primaryLimitation:
      (limitation?.text && projectPresentationText(limitation.text)) ??
      (workspace.conclusion.unavailable_factors[0] &&
        projectPresentationText(workspace.conclusion.unavailable_factors[0])) ??
      "No primary limitation recorded for this snapshot",
  };
}

function containsHomepageAuditDetail(text: string) {
  return /\d|\b(?:AAA|factor|contribution|rating|score|rule(?:-defined)?|substitution|percentile|coverage|backend|source-system|source|pipeline|provenance|universe|row|count|rank|id|recomm(?:end(?:ation|ed|s|ing)?)|buy|sell|top\s+pick|best\s+stock)\b/i.test(text);
}

function projectHomepageBriefingSupport(sourceText: string, locale: HomepageLocale) {
  const copy = getHomepageCopy(locale).briefing;
  const text = projectPresentationText(sourceText);
  if (/\b(?:correlation|relationship|relationships|related)\b/i.test(text)) {
    return copy.supportRelationship;
  }
  if (/\btechnical\b/i.test(text)) {
    return copy.supportTechnical;
  }
  if (/\b(?:value|valuation)\b/i.test(text)) {
    return copy.supportValuation;
  }
  return containsHomepageAuditDetail(text) || locale === "zh" ? copy.supportGeneric : text;
}

function projectHomepageBriefingLimitation(sourceText: string, locale: HomepageLocale) {
  const copy = getHomepageCopy(locale).briefing;
  const text = projectPresentationText(sourceText);
  const mentionsUnavailableEvidence =
    /\b(?:unavailable|not available|missing|incomplete)\b/i.test(text);
  const mentionsTechnicalEvidence = /\btechnical\b/i.test(text);
  const mentionsValuationEvidence = /\b(?:value|valuation)\b/i.test(text);
  if (mentionsUnavailableEvidence && mentionsTechnicalEvidence && mentionsValuationEvidence) {
    return copy.limitationTechnicalValuation;
  }
  if (mentionsUnavailableEvidence && mentionsTechnicalEvidence) {
    return copy.limitationTechnical;
  }
  if (mentionsUnavailableEvidence && mentionsValuationEvidence) {
    return copy.limitationValuation;
  }
  if (containsHomepageAuditDetail(text)) {
    return copy.limitationGeneric;
  }
  return /\b(?:limitation|limited|constraint|constrained|incomplete|not available|missing|gap|uncertain|insufficient|partial|pending|cannot|lacks?|absent)\b/i.test(text)
    ? (locale === "zh" ? copy.limitationGeneric : text)
    : copy.limitationGeneric;
}

function projectHomepageBriefingEvidence(workspace: EvidenceWorkspace, locale: HomepageLocale) {
  const copy = getHomepageCopy(locale).briefing;
  const evidence = projectHomepageSubjectEvidence(workspace);
  return {
    strongestEvidence: evidence.strongestEvidence
      ? {
          kind: evidence.strongestEvidence.kind,
          text: evidence.strongestEvidence.kind === "EVIDENCE"
            ? projectHomepageBriefingSupport(evidence.strongestEvidence.text, locale)
            : copy.contextOnly,
        } satisfies HomepageEvidenceLine
      : null,
    primaryLimitation: projectHomepageBriefingLimitation(evidence.primaryLimitation, locale),
  };
}

function projectHomepageBriefingState(
  state: EvidenceWorkspace["research_state"],
  hasPersistedResearch: boolean,
  locale: HomepageLocale,
) {
  const copy = getHomepageCopy(locale).briefing;
  const statusLabel = {
    COMPLETE: copy.stateComplete,
    CONSTRAINED: copy.stateConstrained,
    INSUFFICIENT: copy.stateInsufficient,
  }[state];
  if (!hasPersistedResearch && state !== "INSUFFICIENT") {
    return {
      statusLabel,
      conclusion: copy.noCandidates,
    };
  }
  const conclusion = {
    COMPLETE: copy.conclusionComplete,
    CONSTRAINED: copy.conclusionConstrained,
    INSUFFICIENT: copy.conclusionInsufficient,
  }[state];
  return { statusLabel, conclusion };
}

export function projectHomepageBriefing(workspace: EvidenceWorkspace, locale: HomepageLocale = "en") {
  const featured = workspace.ranking.items[0] ?? null;
  const evidence =
    featured !== null && workspace.selected_company.subject.code === featured.code
      ? projectHomepageBriefingEvidence(workspace, locale)
      : {
          strongestEvidence: null,
          primaryLimitation: projectHomepageBriefingLimitation(
            workspace.conclusion.unavailable_factors[0] ??
              "No primary limitation recorded for this snapshot",
            locale,
          ),
        };
  return {
    ...projectHomepageBriefingState(
      workspace.research_state,
      featured !== null || evidence.strongestEvidence !== null,
      locale,
    ),
    date: workspace.research_date,
    ...evidence,
  };
}

function projectHomepageCandidate(
  item: RankingItem,
  workspace: EvidenceWorkspace,
  theme: string,
  label: "Featured Candidate" | "Current Candidate",
  locale: HomepageLocale,
  linkLocale?: HomepageLocale,
) {
  const subject = projectResearchSubject(item, {
    theme,
    date: workspace.research_date,
    lang: linkLocale,
  });
  return {
    label,
    code: item.code,
    name: item.name,
    href: subject.href,
    rank: item.rank,
    state: workspace.research_state,
    reason: getHomepageCopy(locale).candidates.reasonNone,
  };
}

function projectHomepageCandidateEvidence(workspace: EvidenceWorkspace, locale: HomepageLocale) {
  const evidence = projectHomepageBriefingEvidence(workspace, locale);
  const hasCandidateLimitation = workspace.selected_company.evidence_summary.some(
    (item) => item.category === "CONSTRAINT" || item.category === "DATA_GAP",
  );
  return {
    strongestEvidence: evidence.strongestEvidence,
    primaryLimitation: hasCandidateLimitation ? evidence.primaryLimitation : null,
  };
}

function projectHomepageCandidateReason(
  strongestEvidence: HomepageEvidenceLine | null,
  locale: HomepageLocale,
) {
  const copy = getHomepageCopy(locale).candidates;
  if (strongestEvidence?.kind === "EVIDENCE") {
    return copy.reasonSupport;
  }
  if (strongestEvidence?.kind === "CONTEXT") {
    return copy.reasonContext;
  }
  return copy.reasonNone;
}

function projectHomepageSupportingCandidateReason(
  state: EvidenceWorkspace["research_state"],
  locale: HomepageLocale,
) {
  const copy = getHomepageCopy(locale).candidates;
  return {
    COMPLETE: copy.supportComplete,
    CONSTRAINED: copy.supportConstrained,
    INSUFFICIENT: copy.supportInsufficient,
  }[state];
}

export function projectHomepageCandidates(workspace: EvidenceWorkspace, theme: string, locale?: HomepageLocale) {
  const resolvedLocale = locale ?? "en";
  if (workspace.ranking.items.length === 0) {
    return { featured: null, supporting: [] };
  }

  const featuredItem = workspace.ranking.items[0]!;
  const featuredBase = projectHomepageCandidate(
    featuredItem,
    workspace,
    theme,
    "Featured Candidate",
    resolvedLocale,
    locale,
  );
  const identityMatches = workspace.selected_company.subject.code === featuredItem.code;
  const evidence = identityMatches
    ? projectHomepageCandidateEvidence(workspace, resolvedLocale)
    : { strongestEvidence: null, primaryLimitation: null };

  return {
    featured: {
      ...featuredBase,
      ...evidence,
      reason: projectHomepageCandidateReason(evidence.strongestEvidence, resolvedLocale),
    },
    supporting: workspace.ranking.items
      .slice(1, 3)
      .map((item) => ({
        ...projectHomepageCandidate(item, workspace, theme, "Current Candidate", resolvedLocale, locale),
        reason: projectHomepageSupportingCandidateReason(workspace.research_state, resolvedLocale),
      })),
  };
}

type HomepageMarketContextInput = Pick<
  EvidenceWorkspace,
  "market_context" | "theme_context"
>;

export const HOMEPAGE_CONTEXT_HISTORY_LIMIT = 5;

function projectBoundedContextHistory<T extends { date: string }>(points: readonly T[]) {
  const uniqueByDate = new Map<string, T>();
  points.forEach((point) => uniqueByDate.set(point.date, { ...point }));
  return [...uniqueByDate.values()]
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-HOMEPAGE_CONTEXT_HISTORY_LIMIT);
}

export function projectHomepageContextPointMarkers(
  points: readonly { date: string }[],
  contextDate: string | null,
) {
  const currentIndex = contextDate === null
    ? -1
    : points.findIndex((point) => point.date === contextDate);
  const latestIndex = currentIndex === -1 ? points.length - 1 : -1;
  return points.map((_, index) =>
    index === currentIndex
      ? "current" as const
      : index === latestIndex
        ? "latest" as const
        : null,
  );
}

export function projectHomepageMarketContext(workspace: HomepageMarketContextInput) {
  const market = workspace.market_context;
  if (market?.availability === "AVAILABLE") {
    return {
      source: "market" as const,
      contextDate: market.date,
      primaryState: market.status,
      points: projectBoundedContextHistory(market.history),
    };
  }

  const theme = workspace.theme_context;
  if (
    theme?.index_availability === "AVAILABLE" ||
    theme?.strength_availability === "AVAILABLE"
  ) {
    const hasReliableThemeHistory = theme.index_history.every(
      (point) =>
        Number.isFinite(point.value) &&
        (point.change_pct === null || Number.isFinite(point.change_pct)),
    );
    const hasReliableIndex =
      theme.index_availability === "AVAILABLE" &&
      theme.index_value !== null &&
      Number.isFinite(theme.index_value) &&
      theme.index_change_pct !== null &&
      Number.isFinite(theme.index_change_pct) &&
      hasReliableThemeHistory;
    const hasReliableStrength =
      theme.evidence_quality === "FULL" &&
      theme.strength_availability === "AVAILABLE" &&
      Number.isFinite(theme.strength_score) &&
      theme.strength_components.length > 0 &&
      theme.strength_components.every(
      (component) =>
          component.availability === "AVAILABLE" &&
          Number.isFinite(component.score) &&
          (component.calculation_state === "OBSERVED" ||
            component.calculation_state === "DERIVED"),
      );
    const isObserved = hasReliableIndex && hasReliableStrength;
    return {
      source: "theme" as const,
      contextDate: theme.date,
      primaryState: isObserved
        ? "THEME_CONTEXT_OBSERVED" as const
        : "THEME_CONTEXT_LIMITED" as const,
      points: isObserved
        ? projectBoundedContextHistory(theme.index_history)
        : [],
    };
  }

  return {
    source: "unavailable" as const,
    contextDate: null,
    primaryState: null,
    points: [],
  };
}

type HomepageOutputsInput = Pick<EvidenceWorkspace, "outputs">;

function normalizeOwnedOutputHref(href: string) {
  const value = href.trim();
  if (!value || /[\\\s]/.test(value)) return null;
  let decodedValue: string;
  try {
    decodedValue = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (/[\\\s]/.test(decodedValue)) return null;
  if (/^#[A-Za-z][A-Za-z0-9_-]*$/.test(value)) return value;
  if (/^\/(?!\/)/.test(value) && /^\/(?!\/)/.test(decodedValue)) return value;
  return null;
}

function safeEncodedThemeSegment(encodedTheme: string) {
  try {
    const decodedTheme = decodeURIComponent(encodedTheme);
    return decodedTheme !== "."
      && decodedTheme !== ".."
      && !/[\\/\s%]/.test(decodedTheme);
  } catch {
    return false;
  }
}

function projectEnterableHomepageOutputHref(
  id: EvidenceWorkspace["outputs"][number]["id"],
  href: string,
) {
  if (href.startsWith("#")) {
    return id === "signals" && href === "#signals" ? href : null;
  }

  const source = new URL(href, "https://theme-alpha.invalid");
  const pathname = source.pathname === "/"
    ? "/"
    : source.pathname.replace(/\/+$/, "");
  const suffix = source.search + source.hash;

  if (id === "report") return null;

  if (id === "signals") {
    return pathname === "/signals" ? pathname + suffix : null;
  }

  const themeRoute = pathname.match(/^\/themes\/([^/]+)(?:\/(index|ranking))?$/);
  if (!themeRoute || !safeEncodedThemeSegment(themeRoute[1]!)) return null;

  const [, encodedTheme, routeKind] = themeRoute;
  if (id === "ranking") {
    return routeKind === "ranking" ? pathname + suffix : null;
  }
  if (id === "theme-index" && (routeKind === undefined || routeKind === "index")) {
    return `/themes/${encodedTheme}/index${suffix}`;
  }
  return null;
}

export function projectHomepageOutputs(workspace: HomepageOutputsInput) {
  const primary: EvidenceWorkspace["outputs"] = [];

  workspace.outputs.forEach((output) => {
    const normalizedHref = output.availability === "AVAILABLE"
      ? normalizeOwnedOutputHref(output.href)
      : null;
    const enterableHref = normalizedHref === null
      ? null
      : projectEnterableHomepageOutputHref(output.id, normalizedHref);
    if (enterableHref !== null) {
      primary.push({ ...output, href: enterableHref });
    }
  });

  return { primary };
}

type OverviewWorkspace = Pick<
  EvidenceWorkspace,
  "research_date" | "research_state" | "coverage" | "ranking" | "warnings"
>;

type SubjectContext = { theme: string; date: string; lang?: HomepageLocale };

export function researchSubjectHref({
  code,
  theme,
  date,
  lang,
}: SubjectContext & { code: string }) {
  return buildStockDetailHref({ code, theme, date, lang, anchor: "evidence-summary" });
}

export function projectResearchSubject(
  subject: { code?: string | null; name?: string | null },
  context: SubjectContext,
) {
  const code = subject.code?.trim() ?? "";
  const name = subject.name?.trim() || code || "Uncoded research subject";
  return {
    code: code || null,
    name,
    href: /^\d{6}$/.test(code)
      ? researchSubjectHref({ ...context, code })
      : null,
  };
}

function projectRankingItem(
  item: RankingItem,
  context: SubjectContext,
) {
  const subject = projectResearchSubject(item, context);
  return {
    ...item,
    href: subject.href,
  };
}

export function projectEvidenceOverview(
  workspace: OverviewWorkspace,
  theme: string,
  locale: HomepageLocale | undefined = undefined,
) {
  const context = { theme, date: workspace.research_date, ...(locale ? { lang: locale } : {}) };
  const items = workspace.ranking.items.map((item) =>
    projectRankingItem(item, context),
  );
  return {
    summary: {
      researchDate: workspace.research_date,
      researchState: workspace.research_state,
      coverage: workspace.coverage,
      warnings: workspace.warnings.map((warning) => warning.message),
    },
    total: workspace.ranking.total,
    items,
    topSubjects: items.slice(0, 5),
    rankingPreview: items.slice(0, 10),
    fullRankingHref: buildFullRankingHref(context),
  };
}

export function resolveLegacyPageRoute(
  pathname: string,
  query: Record<string, string | string[] | undefined>,
) {
  const search = new URLSearchParams();
  for (const name of ["theme", "date", "stock", "lang"] as const) {
    const value = query[name];
    if (Array.isArray(value)) value.forEach((item) => search.append(name, item));
    else if (value !== undefined) search.append(name, value);
  }
  return resolveLegacyRoute({
    pathname: pathname + (search.size ? "?" + search.toString() : ""),
  });
}
