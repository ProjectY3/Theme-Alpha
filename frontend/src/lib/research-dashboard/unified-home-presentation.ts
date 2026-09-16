import type { StockDetail, Theme } from "../api";
import type { EvidenceWorkspace, ResearchState } from "../research-evidence/contract";
import { canRenderCapability } from "./data-capabilities";
import { projectHomepageBriefing } from "./home-presentation";
import type { HomepageLocale } from "./homepage-locale";
import { buildFullRankingHref, buildStockDetailHref, buildStockDetailTopHref } from "./navigation";

export type UnifiedHomeThemeRegistryItem = Pick<Theme, "name" | "display_name" | "stock_count">;

const RESEARCH_STATE_LABELS: Readonly<Record<ResearchState, Record<HomepageLocale, string>>> = Object.freeze({
  COMPLETE: Object.freeze({ zh: "研究完整", en: "Complete" }),
  CONSTRAINED: Object.freeze({ zh: "研究受限", en: "Constrained" }),
  INSUFFICIENT: Object.freeze({ zh: "证据不足", en: "Insufficient" }),
});

const MARKET_STATE_LABELS = Object.freeze({
  GREEN: Object.freeze({ zh: "平稳", en: "Green" }),
  YELLOW: Object.freeze({ zh: "谨慎", en: "Caution" }),
  ORANGE: Object.freeze({ zh: "承压", en: "Elevated caution" }),
  RED: Object.freeze({ zh: "高风险", en: "Red" }),
});

const COPY = Object.freeze({
  zh: Object.freeze({
    valueProposition: "从市场变化中，找到值得继续研究的机会与风险。",
    todayJudgmentUp: (theme: string) => `${theme}主题强度正在改善，值得继续观察。`,
    todayJudgmentFlat: (theme: string) => `${theme}主题强度保持稳定，等待新的变化。`,
    todayJudgmentDown: (theme: string) => `${theme}主题强度有所回落，继续观察其结构变化。`,
    todayJudgmentUnavailable: (theme: string) => `${theme}暂无 60 个可用的主题强度历史点。`,
    currentFocus: "当前焦点",
    otherResearchObjects: "其他研究对象",
    viewAllResearchObjects: "查看全部研究对象",
    dynamicUniverse: "研究范围随每次快照形成并变化。",
    enterResearch: "查看今日研究",
    viewSignals: "浏览研究对象",
    limited: "状态信息有限",
    limitedDetail: "尚未载入该主题指定日期的研究状态。",
    limitedReason: "状态信息有限；尚未载入该主题指定日期的研究状态。",
    currentThemeReason: (state: string, context: string) => `指定日期研究状态为${state}；已观察到${context}主题背景。`,
    currentThemeStateReason: (state: string) => `指定日期研究状态为${state}。`,
    signalObserved: "主题变化可供观察",
    signalLimited: "状态信息有限",
    contextLabel: "当前研究背景",
    researchStateLabel: "研究状态",
    marketStateLabel: "市场状态",
    observedThemeLabel: "已观察主题背景",
    observedSubjectsLabel: "个已观察对象",
    themeKicker: "主题观察",
    themeTitle: "当前关注方向",
    candidatesKicker: "研究路径",
    candidatesTitle: "当前研究对象",
    featuredCandidate: "首要研究对象",
    supportingCandidates: "继续查看",
    whyContinue: "为什么值得继续看",
    candidateObserved: "研究观察可供核验",
    candidateLimited: "状态信息有限",
    openCandidate: "查看研究对象",
    fullResearch: "查看完整研究对象",
    candidateUnavailable: "该候选自身记录的研究背景，暂不足以形成明确的继续查看理由。",
    candidateReason: (observation: string) => `已记录的${observation}观察，使该候选值得继续查看。`,
    factorLabels: Object.freeze({ correlation: "关联", technical: "技术", overlap: "重合", value: "价值" }),
    focusKicker: "当前研究焦点",
    focusJudgment: "当前判断",
    judgmentUnavailable: "本次快照暂无匹配候选的判断。",
    focusEvidence: "关键证据",
    focusLimitation: "主要限制",
    focusVerification: "核验状态",
    verificationUnavailable: "该候选暂无匹配的核验状态。",
    exploreCandidate: "查看候选研究",
    viewFullResearch: "查看完整研究",
    viewOtherSubjects: "查看其他研究对象",
    evidenceKicker: "证据摘要",
    evidenceTitle: "判断可被继续核验",
    evidenceUnavailable: "本次快照尚无匹配候选的可展示证据。",
    supportUnavailable: "该候选暂无匹配的支持证据。",
    limitationUnavailable: "该候选暂无匹配的限制信息。",
    researchTrail: "研究轨迹",
    timelineUnavailable: "该候选暂无匹配的研究轨迹。",
    timelineTypes: Object.freeze({ PRICE: "价格记录", SCORE: "评分记录", THEME: "主题记录", RULE_EVENT: "研究条件记录" }),
    continueVerification: "继续核验证据",
    themeContextTitle: "主题背景",
    themeContextChartLabel: (theme: string) => `${theme}主题指数 · 60 个可用记录`,
    themeContextSupportingChart: "主题指数历史",
    intelligenceStatus: Object.freeze({
      AVAILABLE: "可用",
      PARTIAL: "部分信息",
      NOT_CONNECTED: "尚未接入",
      UNAVAILABLE: "暂不可用",
    }),
    intelligenceLabels: Object.freeze({
      currentPosition: "当前位置",
      marketBehavior: "市场行为",
      capitalFlow: "资金",
      newsCatalysts: "新闻与催化",
      keyRisks: "关键风险",
      nextValidation: "下一步观察",
    }),
  }),
  en: Object.freeze({
    valueProposition: "Find opportunities and risks worth further research in market change.",
    todayJudgmentUp: (theme: string) => `${theme} theme strength is improving and remains worth watching.`,
    todayJudgmentFlat: (theme: string) => `${theme} theme strength is stable while the system waits for a clearer change.`,
    todayJudgmentDown: (theme: string) => `${theme} theme strength has softened; continue watching its structure.`,
    todayJudgmentUnavailable: (theme: string) => `${theme} does not have 60 available theme-strength observations.`,
    currentFocus: "Current focus",
    otherResearchObjects: "Other research subjects",
    viewAllResearchObjects: "View all research subjects",
    dynamicUniverse: "The research universe forms and changes with each snapshot.",
    enterResearch: "View today's research",
    viewSignals: "Browse research subjects",
    limited: "State information is limited",
    limitedDetail: "The exact-date research state is not loaded for this theme.",
    limitedReason: "State information is limited; exact-date research has not been loaded for this theme.",
    currentThemeReason: (state: string, context: string) => `Exact-date research is ${state}; observed theme context includes ${context}.`,
    currentThemeStateReason: (state: string) => `Exact-date research is ${state}.`,
    signalObserved: "Theme change is available for observation",
    signalLimited: "State information is limited",
    contextLabel: "Current research context",
    researchStateLabel: "Research state",
    marketStateLabel: "Market state",
    observedThemeLabel: "Observed theme context",
    observedSubjectsLabel: "observed subjects",
    themeKicker: "Theme observations",
    themeTitle: "Current areas of attention",
    candidatesKicker: "Research paths",
    candidatesTitle: "Current research subjects",
    featuredCandidate: "Featured research subject",
    supportingCandidates: "Continue exploring",
    whyContinue: "Why continue",
    candidateObserved: "Research observations are available for review",
    candidateLimited: "State information is limited",
    openCandidate: "View research subject",
    fullResearch: "View the full research set",
    candidateUnavailable: "This candidate's recorded research context does not yet provide a specific reason for further review.",
    candidateReason: (observation: string) => `Recorded ${observation} observations make this candidate worth further review.`,
    factorLabels: Object.freeze({ correlation: "relationship", technical: "technical", overlap: "theme overlap", value: "value" }),
    focusKicker: "Current research focus",
    focusJudgment: "Current judgment",
    judgmentUnavailable: "No matching candidate judgment is available for this snapshot.",
    focusEvidence: "Strongest evidence",
    focusLimitation: "Primary limitation",
    focusVerification: "Verification state",
    verificationUnavailable: "No matching verification state is available for this candidate.",
    exploreCandidate: "Explore candidate research",
    viewFullResearch: "View full research",
    viewOtherSubjects: "View other research subjects",
    evidenceKicker: "Evidence teaser",
    evidenceTitle: "The judgment remains inspectable",
    evidenceUnavailable: "No displayable evidence matches the current candidate in this snapshot.",
    supportUnavailable: "No matching supporting evidence is available for this candidate.",
    limitationUnavailable: "No matching limitation is available for this candidate.",
    researchTrail: "Research trail",
    timelineUnavailable: "No matching research trail is available for this candidate.",
    timelineTypes: Object.freeze({ PRICE: "Price record", SCORE: "Score record", THEME: "Theme record", RULE_EVENT: "Research condition record" }),
    continueVerification: "Continue evidence review",
    themeContextTitle: "Theme Context",
    themeContextChartLabel: (theme: string) => `${theme} theme index · 60 available records`,
    themeContextSupportingChart: "Theme-index history",
    intelligenceStatus: Object.freeze({
      AVAILABLE: "Available",
      PARTIAL: "Partial",
      NOT_CONNECTED: "Not connected",
      UNAVAILABLE: "Unavailable",
    }),
    intelligenceLabels: Object.freeze({
      currentPosition: "Current Position",
      marketBehavior: "Market Behavior",
      capitalFlow: "Capital / Money Flow",
      newsCatalysts: "News / Catalysts",
      keyRisks: "Key Risks",
      nextValidation: "Next Validation",
    }),
  }),
});

type CandidateFactor = EvidenceWorkspace["ranking"]["items"][number]["factor_summary"][number];

export function projectUnifiedCandidateReason(
  factors: readonly CandidateFactor[],
  locale: HomepageLocale,
) {
  const available = factors.filter((factor) =>
    factor.availability === "AVAILABLE" &&
    factor.contribution !== null &&
    Number.isFinite(factor.contribution),
  );
  const strongest = available.reduce<CandidateFactor | null>((current, factor) => {
    if (current === null) return factor;
    return Math.abs(factor.contribution ?? 0) > Math.abs(current.contribution ?? 0)
      ? factor
      : current;
  }, null);
  if (strongest === null) return COPY[locale].candidateUnavailable;
  return COPY[locale].candidateReason(COPY[locale].factorLabels[strongest.id]);
}

function projectCandidate(
  item: EvidenceWorkspace["ranking"]["items"][number],
  workspace: EvidenceWorkspace,
  locale: HomepageLocale,
) {
  const code = item.code.trim();
  const observed = item.factor_summary.some((factor) =>
    factor.availability === "AVAILABLE" &&
    factor.contribution !== null &&
    Number.isFinite(factor.contribution),
  );
  const copy = COPY[locale];
  return Object.freeze({
    code,
    name: item.name.trim() || code,
    themeLabel: workspace.theme.display_name || workspace.theme.name,
    href: /^\d{6}$/.test(code)
      ? buildStockDetailHref({
          code,
          theme: workspace.theme.name,
          date: workspace.research_date,
          lang: locale,
        })
      : null,
    reason: projectUnifiedCandidateReason(item.factor_summary, locale),
    state: observed ? "OBSERVED" as const : "LIMITED" as const,
    stateLabel: observed ? copy.candidateObserved : copy.candidateLimited,
  });
}

export function projectWorkspaceRelatedCandidates(
  workspace: EvidenceWorkspace,
  locale: HomepageLocale,
) {
  const selectedCode = workspace.selected_company.subject.code.trim();
  if (
    workspace.selected_company.subject.theme !== workspace.theme.name ||
    !isExactRelatedDate(workspace.ranking?.date) ||
    workspace.ranking.date !== workspace.research_date
  ) {
    return Object.freeze({ state: "unavailable" as const, availableCount: 0, items: Object.freeze([]) });
  }
  const seenCodes = new Set<string>();
  const items = workspace.ranking.items.flatMap((item) => {
    const code = item.code.trim();
    if (!/^\d{6}$/.test(code) || code === selectedCode || seenCodes.has(code)) return [];
    seenCodes.add(code);
    return [Object.freeze({
      code,
      name: item.name.trim() || code,
      theme: locale === "zh"
        ? workspace.theme.display_name.trim() || workspace.theme.name
        : workspace.theme.name,
      href: buildStockDetailHref({
        code,
        theme: workspace.theme.name,
        date: workspace.research_date,
        lang: locale,
      }),
      state: "recorded" as const,
    })];
  }).slice(0, 5);
  return Object.freeze({
    state: items.length >= 3
      ? "available" as const
      : items.length > 0
        ? "limited" as const
        : "unavailable" as const,
    availableCount: items.length,
    items: Object.freeze(items),
  });
}

type WorkspaceRelatedCandidateSeed = ReturnType<
  typeof projectWorkspaceRelatedCandidates
>["items"][number];

function isExactRelatedDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function projectWorkspaceRelatedCandidateSnapshot(
  seed: WorkspaceRelatedCandidateSeed,
  detail: StockDetail,
  workspace: EvidenceWorkspace,
) {
  if (
    detail.code !== seed.code ||
    detail.name.trim() !== seed.name ||
    !detail.themes.some((theme) => theme.name === workspace.theme.name) ||
    !Array.isArray(detail.daily) ||
    detail.daily.length === 0
  ) {
    return null;
  }

  let previousDate = "";
  let exact: StockDetail["daily"][number] | null = null;
  for (const point of detail.daily) {
    if (
      !isExactRelatedDate(point.date) ||
      point.date <= previousDate ||
      point.date > workspace.research_date ||
      !Number.isFinite(point.change_pct)
    ) {
      return null;
    }
    previousDate = point.date;
    if (point.date === workspace.research_date) {
      if (exact !== null) return null;
      exact = point;
    }
  }
  if (exact === null) return null;

  return Object.freeze({
    code: seed.code,
    name: seed.name,
    theme: seed.theme,
    changePct: exact.change_pct,
    date: workspace.research_date,
    href: seed.href,
  });
}

export type WorkspaceRelatedRequestState =
  | "available"
  | "limited"
  | "partial"
  | "unavailable"
  | "error";

export function resolveWorkspaceRelatedRequestState(
  requestedCount: number,
  rejectedCount: number,
  validCount: number,
): WorkspaceRelatedRequestState {
  if (
    !Number.isInteger(requestedCount) ||
    !Number.isInteger(rejectedCount) ||
    !Number.isInteger(validCount) ||
    requestedCount < 0 ||
    rejectedCount < 0 ||
    validCount < 0 ||
    rejectedCount > requestedCount ||
    validCount > requestedCount - rejectedCount
  ) {
    return "error";
  }
  if (rejectedCount > 0) return validCount > 0 ? "partial" : "error";
  if (validCount === 0) return "unavailable";
  return validCount >= 3 ? "available" : "limited";
}

function projectCandidates(workspace: EvidenceWorkspace, locale: HomepageLocale) {
  const items = workspace.ranking?.items ?? [];
  const candidates = items.slice(0, 3).map((item) =>
    projectCandidate(item, workspace, locale),
  );
  const copy = COPY[locale];
  return Object.freeze({
    locale,
    researchDate: workspace.research_date,
    featured: candidates[0] ?? null,
    supporting: Object.freeze(candidates.slice(1, 3)),
    fullResearchHref: buildFullRankingHref({
      theme: workspace.theme.name,
      date: workspace.research_date,
      lang: locale,
    }),
    copy: Object.freeze({
      kicker: copy.candidatesKicker,
      title: copy.candidatesTitle,
      featuredLabel: copy.currentFocus,
      supportingLabel: copy.otherResearchObjects,
      whyLabel: copy.whyContinue,
      candidateActionLabel: copy.openCandidate,
      fullResearchLabel: copy.viewAllResearchObjects,
    }),
  });
}

function hasEvidenceOwner(
  workspace: EvidenceWorkspace,
  candidates: ReturnType<typeof projectCandidates>,
) {
  const featured = candidates.featured;
  return featured !== null &&
    featured.href !== null &&
    workspace.selected_company?.subject.code === featured.code;
}

function projectFocus(
  workspace: EvidenceWorkspace,
  candidates: ReturnType<typeof projectCandidates>,
  locale: HomepageLocale,
) {
  const featured = candidates.featured;
  const evidenceOwned = hasEvidenceOwner(workspace, candidates);
  const briefing = evidenceOwned
    ? projectHomepageBriefing(workspace, locale)
    : null;
  const copy = COPY[locale];
  const candidateHref = evidenceOwned && featured
    ? buildStockDetailTopHref({
        code: featured.code,
        theme: workspace.theme.name,
        date: workspace.research_date,
        lang: locale,
      })
    : null;

  return Object.freeze({
    candidateName: featured?.name ?? null,
    candidateHref,
    judgment: briefing?.conclusion ?? null,
    strongestEvidence: briefing?.strongestEvidence?.text ?? null,
    primaryLimitation: briefing?.primaryLimitation ?? null,
    verificationState: evidenceOwned ? workspace.research_state : null,
    verificationLabel: evidenceOwned ? RESEARCH_STATE_LABELS[workspace.research_state][locale] : null,
    actions: Object.freeze({
      primary: candidateHref
        ? Object.freeze({ label: copy.viewFullResearch, href: candidateHref })
        : null,
      secondary: Object.freeze({ label: copy.viewOtherSubjects, href: "#evidence-overview" }),
    }),
    copy: Object.freeze({
      kicker: copy.focusKicker,
      judgmentLabel: copy.focusJudgment,
      judgmentUnavailable: copy.judgmentUnavailable,
      strongestEvidenceLabel: copy.focusEvidence,
      primaryLimitationLabel: copy.focusLimitation,
      verificationLabel: copy.focusVerification,
      verificationUnavailable: copy.verificationUnavailable,
      ctaLabel: copy.exploreCandidate,
      supportUnavailable: copy.supportUnavailable,
      limitationUnavailable: copy.limitationUnavailable,
    }),
  });
}

function isValidTimelineDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const resolved = new Date(Date.UTC(year, month - 1, day));
  return resolved.getUTCFullYear() === year &&
    resolved.getUTCMonth() === month - 1 &&
    resolved.getUTCDate() === day;
}

function projectTimelineTeaser(
  workspace: EvidenceWorkspace,
  candidates: ReturnType<typeof projectCandidates>,
  locale: HomepageLocale,
) {
  const selectedCompany = workspace.selected_company;
  if (
    !canRenderCapability("researchTimeline") ||
    !hasEvidenceOwner(workspace, candidates) ||
    selectedCompany === null
  ) return null;

  const labels = COPY[locale].timelineTypes;
  let latest: { date: string; label: string } | null = null;
  for (const item of selectedCompany.timeline ?? []) {
    const label = labels[item.type as keyof typeof labels];
    if (!label || !isValidTimelineDate(item.date) || item.date > workspace.research_date) continue;
    if (latest === null || item.date > latest.date) latest = { date: item.date, label };
  }
  return latest ? Object.freeze({ ...latest }) : null;
}

function projectEvidence(
  workspace: EvidenceWorkspace,
  focus: ReturnType<typeof projectFocus>,
  candidates: ReturnType<typeof projectCandidates>,
  locale: HomepageLocale,
) {
  const copy = COPY[locale];
  const timelineTeaser = projectTimelineTeaser(workspace, candidates, locale);
  const evidenceOwned = hasEvidenceOwner(workspace, candidates);
  const primaryHref = evidenceOwned ? candidates.featured?.href ?? null : null;
  return Object.freeze({
    candidateName: focus.candidateName,
    strongestEvidence: focus.strongestEvidence,
    primaryLimitation: focus.primaryLimitation,
    verificationState: focus.verificationState,
    verificationLabel: focus.verificationLabel,
    timelineTeaser,
    fallback: copy.evidenceUnavailable,
    actions: Object.freeze({
      primary: primaryHref
        ? Object.freeze({ label: copy.continueVerification, href: primaryHref })
        : null,
      secondary: Object.freeze({ label: copy.fullResearch, href: candidates.fullResearchHref }),
    }),
    copy: Object.freeze({
      kicker: copy.evidenceKicker,
      title: copy.evidenceTitle,
      strongestEvidenceLabel: copy.focusEvidence,
      primaryLimitationLabel: copy.focusLimitation,
      verificationLabel: copy.focusVerification,
      verificationUnavailable: copy.verificationUnavailable,
      supportUnavailable: copy.supportUnavailable,
      limitationUnavailable: copy.limitationUnavailable,
      timelineLabel: copy.researchTrail,
      timelineUnavailable: copy.timelineUnavailable,
    }),
  });
}

function uniqueRegistry(
  workspace: EvidenceWorkspace,
  registry: readonly UnifiedHomeThemeRegistryItem[],
) {
  const byName = new Map<string, UnifiedHomeThemeRegistryItem>();
  byName.set(workspace.theme.name, {
    name: workspace.theme.name,
    display_name: workspace.theme.display_name,
    stock_count: workspace.theme.universe_size,
  });
  registry.forEach((theme) => {
    const name = theme.name.trim();
    if (!name || byName.has(name)) return;
    byName.set(name, { ...theme, name });
  });
  return [...byName.values()];
}

function projectMarketState(workspace: EvidenceWorkspace, locale: HomepageLocale) {
  const context = workspace.market_context;
  if (
    !canRenderCapability("marketContext") ||
    context?.availability !== "AVAILABLE"
  ) return null;

  return Object.freeze({
    value: context.status,
    label: MARKET_STATE_LABELS[context.status][locale],
    date: context.date,
  });
}

function projectTopObservedTheme(workspace: EvidenceWorkspace) {
  if (!canRenderCapability("themeLabels")) return null;
  const observed = workspace.theme_context?.labels
    .filter((label) =>
      label.availability === "AVAILABLE" &&
      Number.isFinite(label.strength) &&
      Number.isFinite(label.avg_change) &&
      Number.isFinite(label.amount) &&
      Number.isFinite(label.stock_count),
    )
    .sort((left, right) => right.strength - left.strength)[0];
  if (!observed) return null;

  return Object.freeze({
    label: observed.label,
    averageChangePct: observed.avg_change,
    activity: observed.amount,
    observedSubjects: observed.stock_count,
  });
}

function projectThemes(
  workspace: EvidenceWorkspace,
  registry: readonly UnifiedHomeThemeRegistryItem[],
  locale: HomepageLocale,
) {
  const copy = COPY[locale];
  const themes = canRenderCapability("hotThemes", { allowPartial: true })
    ? uniqueRegistry(workspace, registry).slice(0, 3)
    : uniqueRegistry(workspace, []).slice(0, 1);

  return Object.freeze(themes.map((theme) => {
    const current = theme.name === workspace.theme.name;
    const stateLabel = current
      ? RESEARCH_STATE_LABELS[workspace.research_state][locale]
      : copy.limited;
    const observedTheme =
      current && workspace.theme_context?.date === workspace.research_date
        ? projectTopObservedTheme(workspace)
        : null;
    return Object.freeze({
      id: theme.name,
      name: theme.display_name || theme.name,
      current,
      state: current ? workspace.research_state : "LIMITED" as const,
      stateLabel,
      stateDetail: current ? null : copy.limitedDetail,
      reason: current
        ? observedTheme
          ? copy.currentThemeReason(stateLabel, observedTheme.label)
          : copy.currentThemeStateReason(stateLabel)
        : copy.limitedReason,
    });
  }));
}

function projectThemeHistory(workspace: EvidenceWorkspace) {
  const context = workspace.theme_context;
  if (
    !canRenderCapability("themeHistory") ||
    context?.date !== workspace.research_date ||
    context?.index_availability !== "AVAILABLE"
  ) return Object.freeze([]);

  const history = context.index_history;
  if (
    history.length !== 60 ||
    history.some((point) =>
      !isValidTimelineDate(point.date) ||
      !Number.isFinite(point.value) ||
      (point.change_pct !== null && !Number.isFinite(point.change_pct)),
    ) ||
    new Set(history.map((point) => point.date)).size !== 60
  ) return Object.freeze([]);

  const normalized = history
    .map((point) => Object.freeze({ ...point }))
    .sort((left, right) => left.date.localeCompare(right.date));
  if (normalized[normalized.length - 1]?.date !== workspace.research_date) return Object.freeze([]);

  return Object.freeze(normalized);
}

function projectThemeLabel(workspace: EvidenceWorkspace, locale: HomepageLocale) {
  if (workspace.theme.name.trim().toUpperCase() === "AI") {
    return locale === "zh" ? "人工智能（AI）" : "Artificial Intelligence (AI)";
  }
  return locale === "zh"
    ? workspace.theme.display_name || workspace.theme.name
    : workspace.theme.name || workspace.theme.display_name;
}

function resolveThemeDirection(history: ReturnType<typeof projectThemeHistory>) {
  if (history.length !== 60) return "UNAVAILABLE" as const;
  const first = history[0]!.value;
  const latest = history[history.length - 1]!.value;
  const delta = latest - first;
  if (delta > 0) return "UP" as const;
  if (delta < 0) return "DOWN" as const;
  return "FLAT" as const;
}

function projectThemeRelativePosition(history: ReturnType<typeof projectThemeHistory>) {
  if (history.length !== 60) return null;
  const values = history.map((point) => point.value);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const latest = values[values.length - 1]!;
  const span = maximum - minimum;
  if (span === 0) return null;
  const value = ((latest - minimum) / span) * 100;
  return Object.freeze({ value: Math.round(value), unit: "%" });
}

type ThemeIntelligenceState = "AVAILABLE" | "PARTIAL" | "NOT_CONNECTED" | "UNAVAILABLE";

function average(values: readonly number[]) {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

// Differences below one part per million of the compared level are numerical
// noise, not evidence of strengthening or weakening.
const THEME_SHORT_WINDOW_STEADY_RELATIVE_TOLERANCE = 1e-6;

export function projectThemeIntelligence(
  history: ReturnType<typeof projectThemeHistory>,
  direction: ReturnType<typeof resolveThemeDirection>,
  relativePosition: ReturnType<typeof projectThemeRelativePosition>,
  locale: HomepageLocale,
) {
  const copy = COPY[locale];
  const valid = history.length === 60 && direction !== "UNAVAILABLE";
  const labels = copy.intelligenceLabels;
  const statuses = copy.intelligenceStatus;
  const section = (
    id: "current-position" | "market-behavior" | "capital-flow" | "news-catalysts" | "key-risks" | "next-validation",
    label: string,
    state: ThemeIntelligenceState,
    summary: string | null,
  ) => Object.freeze({ id, label, state, statusLabel: statuses[state], summary });

  if (!valid) {
    return Object.freeze({
      title: copy.themeContextTitle,
      sections: Object.freeze([
        section("current-position", labels.currentPosition, "UNAVAILABLE", null),
        section("market-behavior", labels.marketBehavior, "UNAVAILABLE", null),
        section("capital-flow", labels.capitalFlow, "NOT_CONNECTED", null),
        section("news-catalysts", labels.newsCatalysts, "NOT_CONNECTED", null),
        section("key-risks", labels.keyRisks, "UNAVAILABLE", null),
        section("next-validation", labels.nextValidation, "UNAVAILABLE", null),
      ]),
    });
  }

  const positionBand = relativePosition === null
    ? null
    : relativePosition.value >= 67
      ? "UPPER"
      : relativePosition.value <= 33
        ? "LOWER"
        : "MIDDLE";
  const latestFive = average(history.slice(-5).map((point) => point.value));
  const precedingFifteen = average(history.slice(-20, -5).map((point) => point.value));
  const behaviorDifference = latestFive - precedingFifteen;
  const steadyTolerance = Math.max(1, Math.abs(latestFive), Math.abs(precedingFifteen))
    * THEME_SHORT_WINDOW_STEADY_RELATIVE_TOLERANCE;
  const shortBehavior = Math.abs(behaviorDifference) <= steadyTolerance
    ? "STEADY"
    : behaviorDifference > 0
      ? "STRENGTHENING"
      : "WEAKENING";

  const summaries = locale === "zh"
    ? {
        position: positionBand === "UPPER"
          ? "主题指数位于可用记录区间上部。"
          : positionBand === "LOWER"
            ? "主题指数位于可用记录区间下部。"
            : positionBand === "MIDDLE"
              ? "主题指数位于可用记录区间中部。"
              : null,
        behavior: shortBehavior === "STRENGTHENING"
          ? "最近 5 个可用记录的平均主题指数高于此前 15 个可用记录，短窗口表现增强。"
          : shortBehavior === "WEAKENING"
            ? "最近 5 个可用记录的平均主题指数低于此前 15 个可用记录，短窗口表现转弱。"
            : "最近 5 个与此前 15 个可用记录的平均主题指数接近，短窗口表现平稳。",
        risks: positionBand === null
          ? "短窗口表现平稳，但新增记录可能改变这一观察，仍需持续复核。"
          : shortBehavior === "WEAKENING"
            ? "若短窗口继续转弱，当前区间位置可能需要重新评估。"
            : "若短窗口转弱并失去当前区间位置，现有观察需要重新评估。",
        validation: positionBand === null
          ? "下一条可用记录重点观察短窗口表现是否维持平稳或开始变化。"
          : "下一条可用记录重点观察短窗口表现是否延续，并核对区间位置是否保持。",
      }
    : {
        position: positionBand === "UPPER"
          ? "The theme index sits in the upper part of its available-record range."
          : positionBand === "LOWER"
            ? "The theme index sits in the lower part of its available-record range."
            : positionBand === "MIDDLE"
              ? "The theme index sits in the middle part of its available-record range."
              : null,
        behavior: shortBehavior === "STRENGTHENING"
          ? "The average theme index across the latest 5 available records is above the preceding 15, showing firmer short-window behavior."
          : shortBehavior === "WEAKENING"
            ? "The average theme index across the latest 5 available records is below the preceding 15, showing weaker short-window behavior."
            : "The average theme index across the latest 5 and preceding 15 available records is similar, showing steady short-window behavior.",
        risks: positionBand === null
          ? "A steady short-window reading can change when new observations arrive, so the behavior still needs reassessment."
          : shortBehavior === "WEAKENING"
            ? "If short-window behavior weakens further, the current range position needs reassessment."
            : "If short-window behavior weakens and loses the current range position, the observation needs reassessment.",
        validation: positionBand === null
          ? "On the next available record, check whether short-window behavior remains steady or begins to change."
          : "On the next available record, check whether short-window behavior continues and whether the range position holds.",
      };

  return Object.freeze({
    title: copy.themeContextTitle,
    sections: Object.freeze([
      section("current-position", labels.currentPosition, relativePosition ? "AVAILABLE" : "UNAVAILABLE", summaries.position),
      section("market-behavior", labels.marketBehavior, "AVAILABLE", summaries.behavior),
      section("capital-flow", labels.capitalFlow, "NOT_CONNECTED", null),
      section("news-catalysts", labels.newsCatalysts, "NOT_CONNECTED", null),
      section("key-risks", labels.keyRisks, "PARTIAL", summaries.risks),
      section("next-validation", labels.nextValidation, "PARTIAL", summaries.validation),
    ]),
  });
}

export function projectUnifiedHomePresentation(
  workspace: EvidenceWorkspace,
  themeRegistry: readonly UnifiedHomeThemeRegistryItem[],
  locale: HomepageLocale = "en",
) {
  const copy = COPY[locale];
  const registry = uniqueRegistry(workspace, themeRegistry);
  const marketState = projectMarketState(workspace, locale);
  const topObservedTheme =
    workspace.theme_context?.date === workspace.research_date
      ? projectTopObservedTheme(workspace)
      : null;
  const history = projectThemeHistory(workspace);
  const direction = resolveThemeDirection(history);
  const relativePosition = projectThemeRelativePosition(history);
  const themeName = workspace.theme.display_name || workspace.theme.name;
  const themeLabel = projectThemeLabel(workspace, locale);
  const intelligence = projectThemeIntelligence(history, direction, relativePosition, locale);
  const todayJudgment = direction === "UNAVAILABLE"
    ? copy.todayJudgmentUnavailable(themeName)
    : direction === "UP"
      ? copy.todayJudgmentUp(themeName)
      : direction === "DOWN"
        ? copy.todayJudgmentDown(themeName)
        : copy.todayJudgmentFlat(themeName);
  const candidates = projectCandidates(workspace, locale);
  const focus = projectFocus(workspace, candidates, locale);
  return Object.freeze({
    overview: Object.freeze({
      researchDate: workspace.research_date,
      todayJudgment,
      researchState: Object.freeze({
        value: workspace.research_state,
        label: RESEARCH_STATE_LABELS[workspace.research_state][locale],
      }),
      marketState,
      topObservedTheme,
      items: Object.freeze([
        Object.freeze({
          kind: "RESEARCH_STATE" as const,
          label: copy.researchStateLabel,
          value: RESEARCH_STATE_LABELS[workspace.research_state][locale],
          date: workspace.research_date,
        }),
        ...(marketState
          ? [Object.freeze({
              kind: "MARKET_STATE" as const,
              label: copy.marketStateLabel,
              value: marketState.label,
              date: marketState.date,
            })]
          : []),
        ...(topObservedTheme
          ? [Object.freeze({
              kind: "OBSERVED_THEME" as const,
              label: copy.observedThemeLabel,
              value: topObservedTheme.label,
              date: workspace.theme_context?.date ?? workspace.research_date,
            })]
          : []),
      ]),
      dynamicUniverse: copy.dynamicUniverse,
      copy: Object.freeze({
        valueProposition: copy.valueProposition,
        contextLabel: copy.contextLabel,
        researchStateLabel: copy.researchStateLabel,
        marketStateLabel: copy.marketStateLabel,
        observedThemeLabel: copy.observedThemeLabel,
        observedSubjectsLabel: copy.observedSubjectsLabel,
        limitedLabel: copy.limited,
      }),
      ctas: Object.freeze([
        Object.freeze({ label: copy.enterResearch }),
        Object.freeze({ label: copy.viewSignals, href: "#research-subjects" }),
      ] as const),
    }),
    themes: projectThemes(workspace, registry, locale),
    themeCopy: Object.freeze({
      kicker: copy.themeKicker,
      title: copy.themeTitle,
    }),
    signal: Object.freeze({
      themeName,
      themeLabel,
      locale,
      date: history.length === 60 ? workspace.theme_context?.date ?? null : null,
      state: history.length === 60 ? "OBSERVED" as const : "LIMITED" as const,
      stateLabel: history.length === 60 ? copy.signalObserved : copy.signalLimited,
      latestValue: history.length === 60 ? history[history.length - 1]!.value : null,
      latestChangePct: history.length === 60
        ? history[history.length - 1]!.change_pct
        : null,
      history,
      marketState,
      intelligence,
      copy: Object.freeze({
        chartLabel: copy.themeContextChartLabel(themeLabel),
        supportingChartLabel: copy.themeContextSupportingChart,
      }),
    }),
    candidates,
    focus,
    evidence: projectEvidence(workspace, focus, candidates, locale),
  });
}

export type UnifiedHomePresentation = ReturnType<typeof projectUnifiedHomePresentation>;
