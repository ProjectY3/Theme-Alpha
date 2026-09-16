export type HomepageLocale = "zh" | "en";

import type { Availability, EvidenceWorkspace, ResearchState } from "../research-evidence/contract";

export const HOMEPAGE_DOCUMENT_LOCALE_HEADER = "x-theme-alpha-homepage-locale";

const zh = {
  htmlLang: "zh-CN",
  skipToContent: "跳到主要内容",
  product: {
    name: "Theme Alpha",
    systemLabel: "AI 市场研究系统",
    proposition: "从市场变化中，找到值得继续研究的机会与风险。",
  },
  nav: {
    ariaLabel: "主要导航",
    languageLabel: "语言",
    currentFocus: "当前焦点",
    researchSubjects: "研究对象",
    researchSystem: "研究系统",
    researchEvidence: "研究证据",
    search: "搜索",
    methodology: "方法与审计",
    openMenu: "打开导航菜单",
    closeMenu: "关闭导航菜单",
  },
  briefing: {
    kicker: "当前研究状态",
    strongestEvidence: "关键证据",
    researchContext: "研究背景",
    supportStatus: "支持状态",
    noSupport: "本次快照未记录支持证据",
    primaryLimitation: "主要限制",
    stateComplete: "证据可供核验",
    stateConstrained: "证据存在限制",
    stateInsufficient: "证据不足",
    conclusionComplete: "当前研究快照已可进入探索。",
    conclusionConstrained: "当前研究已识别候选，但关键证据仍不完整。",
    conclusionInsufficient: "现有证据不足以形成可靠的研究结论。",
    noCandidates: "本次快照未记录当前研究候选。",
    supportRelationship: "已观察到的关联支持当前研究焦点。",
    supportTechnical: "技术形态支持当前研究焦点。",
    supportValuation: "估值背景支持当前研究焦点。",
    supportGeneric: "当前研究焦点已有记录在案的支持。",
    contextOnly: "已记录相关背景，但暂无支持证据。",
    limitationTechnicalValuation: "本次快照的部分技术与估值证据不可用。",
    limitationTechnical: "本次快照的部分技术证据不可用。",
    limitationValuation: "本次快照的部分估值证据不可用。",
    limitationGeneric: "本次快照包含已记录的证据限制。",
  },
  candidates: {
    current: "当前候选",
    choose: "选择研究焦点",
    focus: "当前研究焦点",
    enterResearch: "进入当前研究",
    why: "为什么值得探索",
    exploreResearch: "探索研究",
    unavailableDetail: "该对象没有规范代码，暂时无法查看研究详情。",
    none: "本次研究快照没有可用的当前候选。",
    supporting: "延伸研究路径",
    explore: "探索",
    stateComplete: "证据可供核验",
    stateConstrained: "证据存在限制",
    stateInsufficient: "证据不足",
    reasonSupport: "已有支持证据，因此该对象成为值得深入核验的当前研究焦点。",
    reasonContext: "已有背景信息使该对象保留为研究焦点，但支持证据仍不可用。",
    reasonNone: "本次快照未记录该对象的专属研究理由。",
    supportComplete: "查看本次快照为该对象记录的证据。",
    supportConstrained: "查看受限快照中该对象的可用证据与限制。",
    supportInsufficient: "在证据仍不足时，查看已知信息与缺口。",
  },
  universe: {
    title: "研究视野",
    observationNone: "尚无已载入观察",
    observationSparse: "观察范围较窄",
    observationEstablished: "观察范围已建立",
    consistencyUnavailable: "，暂无可用信号模式",
    consistencyPartial: "，信号一致性有限",
    consistencyAligned: "，信号方向一致",
    distributionNone: "，没有候选分布",
    distributionSingle: "，仅有一个候选",
    distributionClustered: "，领先候选较为集中",
    distributionDistinct: "，领先候选已有区分",
    evidenceUnavailable: "，焦点证据不可用",
    evidenceContextual: "，焦点仅有背景或限制信息",
    evidenceSupported: "，焦点已有支持证据",
    focusNone: "，尚未形成研究焦点",
    focusInsufficient: "，研究焦点证据不足",
    focusConstrained: "，研究焦点仍受限制",
    focusFormed: "，研究焦点已经形成",
    contextUnavailable: "；市场与主题背景不可用。",
    contextLimited: "；市场与主题背景有限。",
    contextObserved: "；市场与主题背景已观察。",
  },
  journey: {
    kicker: "研究路径",
    heading: "从市场变化到证据核验",
    flow: "理解 → 探索 → 验证",
    whyExplore: "为什么要探索：先理解当前条件，再探索候选，最后回到证据核验。",
    marketNoise: { title: "市场噪声", description: "先辨别影响判断的市场杂音。" },
    signalRecognition: { title: "信号识别", description: "识别方向一致、值得继续观察的线索。" },
    researchFocus: { title: "研究焦点", description: "把可用线索收敛为明确的研究对象。" },
    verification: { title: "证据核验", description: "回到已记录证据核验判断与限制。" },
  },
  request: {
    loading: "正在载入指定日期的研究证据…",
    emptyTitle: "暂无研究快照",
    availableDates: "可用日期",
    errorTitle: "研究证据暂不可用",
    code: "代码",
    status: "状态",
    request: "请求",
    retry: "重试证据请求",
    loadingSnapshot: "正在载入指定日期的快照。",
    noSnapshot: "此请求暂无研究快照。",
    unavailableSnapshot: "研究快照暂不可用。",
    incompleteSnapshot: "本次指定日期快照的已存证据不完整。",
    availableSnapshot: "本次指定日期的已存研究空间可用。",
  },
  sections: {
    researchNetwork: "研究网络",
    marketContext: "市场 / 每日背景",
    researchState: "研究引擎 / 状态",
    evidenceOverview: "证据概览",
    signals: "研究路径",
    researchOutputs: "研究产出",
    systemProof: "方法与审计",
  },
  market: {
    kicker: "市场背景",
    title: "当前条件是否支持继续核验？",
    marketState: "市场状态",
    forDate: "，研究日期为",
    themeIndex: "。主题指数为",
    unavailable: "不可用",
    trajectoryLabel: "已记录条件轨迹",
    dateLabel: "研究日期",
    themeObserved: "主题背景支持继续核验",
    themeLimited: "主题背景可供参考，但证据仍有限",
    themePoint: "已记录主题背景",
    currentState: "当前状态",
    latestRecord: "最近记录",
    unavailableContext: "当前没有可用的市场或主题背景，暂不能判断是否继续核验。",
  },
  evidence: {
    kicker: "证据摘要",
    title: "动态研究范围",
    summaryBefore: "候选范围反映",
    summaryMiddle: "在",
    summaryAfter: "的研究状态，并会随快照变化。股票、评分与指数共同提供背景，不代表固定范围。",
    rankingPreview: "候选排序预览",
    viewFullRanking: "查看完整排序",
    secondaryKicker: "继续核验",
    secondaryTitle: "研究证据",
    secondaryDescription: "深入查看候选证据、完整排序或研究方法。",
    continueVerification: "继续核验",
    methodology: "研究方法",
  },
  ranking: {
    previewSection: "当前候选评分分布", previewHeading: "评分分布", previewSupporting: "排序预览对象",
    previewEmpty: "评分分布不可用", previewSubjects: "排序预览对象", previewTable: "下方排序预览表包含相同候选对象。",
    fullSection: "已存排序分布", fullHeading: "配置范围内的位置", fullSupporting: "指定日期的全部已存对象",
    fullEmpty: "排序分布不可用", fullSubjects: "全部已存排序对象", fullEmptyCount: "0 个已存对象", fullTable: "下方语义排序表包含相同的已存对象。",
    detailUnavailable: "详情不可用", relative: "当前候选中的相对位置", subjects: "个对象", caption: "指定日期研究排序：",
    rank: "排序", company: "公司 / 代码", rating: "评级", final: "最终值", factors: "因子可用性", openRank: "打开第", score: "评分",
  },
  outputs: {
    kicker: "研究产出",
    title: "研究产出",
    available: "可用",
    reportBefore: "本次快照中的报告状态为",
    unavailable: "不可用",
    secondaryUnavailable: "本次快照不包含每日复盘与盘中助手。",
    description: "进入本次快照中实际可用的研究产出。",
    ranking: "完整排序",
    report: "研究报告",
    themeIndex: "主题背景",
    signals: "研究信号",
  },
  proof: {
    kicker: "审计记录",
    summary: "方法与系统记录",
    unavailable: "此请求暂无系统审计记录。",
  },
} as const;

type LocalizedShape<T> = { [K in keyof T]: T[K] extends string ? string : LocalizedShape<T[K]> };

const en: LocalizedShape<typeof zh> = {
  htmlLang: "en", skipToContent: "Skip to main content",
  product: { name: "Theme Alpha", systemLabel: "AI Market Research System", proposition: "Find opportunities and risks worth further research in market change." },
  nav: { ariaLabel: "Primary navigation", languageLabel: "Language", currentFocus: "Current Focus", researchSubjects: "Research Subjects", researchSystem: "Research System", researchEvidence: "Research Evidence", search: "Search", methodology: "Methodology", openMenu: "Open navigation menu", closeMenu: "Close navigation menu" },
  briefing: { kicker: "Current research state", strongestEvidence: "Strongest evidence", researchContext: "Research context", supportStatus: "Support status", noSupport: "No supporting evidence recorded for this snapshot", primaryLimitation: "Primary limitation", stateComplete: "Evidence ready", stateConstrained: "Evidence constrained", stateInsufficient: "Evidence insufficient", conclusionComplete: "The current research snapshot is ready to explore.", conclusionConstrained: "The current research identifies candidates, but key evidence remains incomplete.", conclusionInsufficient: "Available evidence is not sufficient for a reliable research conclusion.", noCandidates: "No current research candidates are recorded for this snapshot.", supportRelationship: "Observed relationships support the current research focus.", supportTechnical: "Technical patterns support the current research focus.", supportValuation: "Valuation context supports the current research focus.", supportGeneric: "Recorded support is available for the current research focus.", contextOnly: "Context is recorded, but no supporting evidence is available.", limitationTechnicalValuation: "Some technical and valuation evidence is unavailable in this snapshot.", limitationTechnical: "Some technical evidence is unavailable in this snapshot.", limitationValuation: "Some valuation evidence is unavailable in this snapshot.", limitationGeneric: "This snapshot includes recorded evidence limitations." },
candidates: { current: "Current Candidates", choose: "Choose a research focus", focus: "Current Research Focus", enterResearch: "Enter current research", why: "Why this subject", exploreResearch: "Explore research", unavailableDetail: "Research detail is unavailable because this subject has no canonical code.", none: "No current candidate is available for this research snapshot.", supporting: "Supporting research paths", explore: "Explore", stateComplete: "Evidence ready", stateConstrained: "Evidence constrained", stateInsufficient: "Evidence insufficient", reasonSupport: "Recorded supporting evidence makes this subject a current research focus for deeper review.", reasonContext: "Recorded context keeps this subject in focus while supporting evidence is unavailable.", reasonNone: "No subject-specific reason is recorded for this snapshot.", supportComplete: "Review the evidence recorded for this subject in the current snapshot.", supportConstrained: "Review the available evidence and limitations for this subject in the constrained snapshot.", supportInsufficient: "Inspect what is known and missing while evidence remains insufficient." },
  universe: { title: "Research Universe", observationNone: "No loaded observations", observationSparse: "Sparse observations", observationEstablished: "Established observations", consistencyUnavailable: " have no available signal pattern", consistencyPartial: " show partial signal consistency", consistencyAligned: " show aligned signals", distributionNone: ", no candidate distribution", distributionSingle: ", a single candidate", distributionClustered: ", a clustered leading group", distributionDistinct: ", a distinct leading group", evidenceUnavailable: ", unavailable featured evidence", evidenceContextual: ", contextual featured evidence", evidenceSupported: ", supported evidence", focusNone: ", and no research focus", focusInsufficient: ", and an insufficient research focus", focusConstrained: ", and a constrained research focus", focusFormed: ", and a formed research focus", contextUnavailable: " in unavailable context.", contextLimited: " in limited context.", contextObserved: " in observed context." },
  journey: { kicker: "Research Journey", heading: "From market change to evidence verification", flow: "Understand → Explore → Verify", whyExplore: "Why explore: understand current conditions, explore candidates, then verify against evidence.", marketNoise: { title: "Market Noise", description: "Separate distracting market noise from useful context." }, signalRecognition: { title: "Signal Recognition", description: "Recognize consistent signals worth observing further." }, researchFocus: { title: "Research Focus", description: "Condense available signals into a clear research subject." }, verification: { title: "Verification", description: "Return to recorded evidence to verify the judgment and its limits." } },
  request: { loading: "Loading exact-date research evidence…", emptyTitle: "No research snapshot", availableDates: "Available dates", errorTitle: "Research evidence unavailable", code: "Code", status: "Status", request: "Request", retry: "Retry evidence request", loadingSnapshot: "Loading exact-date snapshot.", noSnapshot: "No research snapshot is available for this request.", unavailableSnapshot: "Research snapshot unavailable.", incompleteSnapshot: "Persisted evidence is incomplete for this exact-date snapshot.", availableSnapshot: "Persisted exact-date workspace is available." },
  sections: { researchNetwork: "Research Network", marketContext: "Market / Daily Context", researchState: "Research Engine / State", evidenceOverview: "Evidence Overview", signals: "Research Journey", researchOutputs: "Research Outputs", systemProof: "System Proof" },
  market: { kicker: "Market Context", title: "Do current conditions support further verification?", marketState: "Market state", forDate: " for research date ", themeIndex: ". The theme index is ", unavailable: "Unavailable", trajectoryLabel: "Recorded condition trajectory", dateLabel: "Research date", themeObserved: "Theme context supports further verification", themeLimited: "Theme context is available, but evidence remains limited", themePoint: "Recorded theme context", currentState: "Current state", latestRecord: "Latest record", unavailableContext: "No usable market or theme context is available, so further verification cannot yet be assessed." },
  evidence: { kicker: "Evidence Summary", title: "Dynamic Research Universe", summaryBefore: "The candidate universe reflects research state", summaryMiddle: "for", summaryAfter: "and can change with each snapshot. Stocks, Scores, and Indices contribute without defining a fixed universe size.", rankingPreview: "Ranking Preview", viewFullRanking: "View Full Ranking", secondaryKicker: "Continue verification", secondaryTitle: "Research evidence", secondaryDescription: "Continue to candidate evidence, the full ranking, or research methodology.", continueVerification: "Continue verification", methodology: "Methodology" },
  ranking: { previewSection: "Current candidate score distribution", previewHeading: "Score distribution", previewSupporting: "Ranking preview subjects", previewEmpty: "Score distribution unavailable", previewSubjects: "Ranking preview subjects", previewTable: "The ranking preview table below contains the same candidate subjects.", fullSection: "Persisted ranking distribution", fullHeading: "Configured-universe position", fullSupporting: "All persisted exact-date subjects", fullEmpty: "Ranking distribution unavailable", fullSubjects: "All persisted ranking subjects", fullEmptyCount: "0 persisted subjects", fullTable: "The semantic ranking table below contains the same persisted subjects.", detailUnavailable: "detail unavailable", relative: "Relative standing among current candidates", subjects: "subjects", caption: "Exact-date research ranking for", rank: "Rank", company: "Company / Code", rating: "Rating", final: "Final", factors: "Factor availability", openRank: "Open rank", score: "score" },
  outputs: { kicker: "Research Outputs", title: "Research Outputs", available: "Available", reportBefore: "Report is", unavailable: "Unavailable", secondaryUnavailable: "Daily Review and Intraday Assistant are not represented for this snapshot.", description: "Open research outputs that are available for this snapshot.", ranking: "Full ranking", report: "Research report", themeIndex: "Theme context", signals: "Research signals" },
  proof: { kicker: "Audit Record", summary: "Methodology and system record", unavailable: "System audit record unavailable for this request." },
};

export type HomepageCopy = LocalizedShape<typeof zh>;

const FULL_RANKING_COPY = Object.freeze({
  zh: Object.freeze({
    loadingTitle: "正在载入完整排序",
    loadingDetail: "正在载入当前指定日期的研究顺序…",
    suspenseDetail: "正在准备当前研究顺序…",
    emptyTitle: "暂无完整排序",
    emptyDetail: "当前研究快照没有可用的完整排序。",
    availableDates: "可用日期",
    errorTitle: "研究证据暂不可用",
    errorDetail: "无法载入此研究快照的完整排序。",
    requestId: "请求 ID",
    retry: "重试完整排序",
    back: "返回研究概览",
    kicker: "完整排序",
    heading: "动态研究范围",
    introBefore: "以下为",
    introAfter: "的完整当前研究顺序。精确记录与覆盖明细保留在研究方法中。",
    theme: "主题",
    researchDate: "研究日期",
    rankingHeading: "完整排序",
  }),
  en: Object.freeze({
    loadingTitle: "Loading Full Ranking",
    loadingDetail: "Loading the current exact-date research order…",
    suspenseDetail: "Preparing the current research order…",
    emptyTitle: "No Full Ranking Available",
    emptyDetail: "No Full Ranking is available for this research snapshot.",
    availableDates: "Available dates",
    errorTitle: "Research evidence unavailable",
    errorDetail: "We could not load the Full Ranking for this research snapshot.",
    requestId: "Request ID",
    retry: "Retry Full Ranking",
    back: "Back to Research Overview",
    kicker: "Full Ranking",
    heading: "Dynamic Research Universe",
    introBefore: "Complete current research order for",
    introAfter: ". Exact record and coverage details remain in Methodology.",
    theme: "Theme",
    researchDate: "Research date",
    rankingHeading: "Full Ranking",
  }),
} as const);

export function getFullRankingCopy(locale: HomepageLocale) {
  return FULL_RANKING_COPY[locale];
}

export function resolveProductLocaleValue(value?: string | null): HomepageLocale {
  return value === "en" ? "en" : "zh";
}

export function resolveProductLocaleQuery(values: readonly string[]): HomepageLocale {
  return values.length === 1 && (values[0] === "zh" || values[0] === "en")
    ? resolveProductLocaleValue(values[0])
    : "zh";
}

export function resolveHomepageLocale(value?: string | string[]): HomepageLocale {
  return Array.isArray(value)
    ? resolveProductLocaleQuery(value)
    : resolveProductLocaleValue(value);
}

export type ProductRouteKind = "homepage" | "stock" | "full-ranking";

function decodeSingleRouteSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.trim() !== "" && !decoded.includes("/") ? decoded : null;
  } catch {
    return null;
  }
}

export function resolveProductRouteKind(pathname: string): ProductRouteKind | null {
  if (pathname === "/") return "homepage";
  const stockMatch = pathname.match(/^\/stocks\/([^/]+)$/);
  if (stockMatch && decodeSingleRouteSegment(stockMatch[1]!) !== null) return "stock";
  const rankingMatch = pathname.match(/^\/themes\/([^/]+)\/ranking$/);
  if (rankingMatch && decodeSingleRouteSegment(rankingMatch[1]!) !== null) return "full-ranking";
  return null;
}

export type ProductHeaderPresentation = Readonly<{
  visualHeader: "visible" | "suppressed";
  documentLocaleSync: true;
}>;

export function resolveProductHeaderPresentation(pathname: string): ProductHeaderPresentation {
  return Object.freeze({
    visualHeader: resolveProductRouteKind(pathname) === "stock" ? "suppressed" : "visible",
    documentLocaleSync: true,
  });
}

export function resolveProductRouteLocale(pathname: string, values: readonly string[]): HomepageLocale {
  if (resolveProductRouteKind(pathname) === null) return "en";
  return resolveProductLocaleQuery(values);
}

export function resolveProductRouteTheme(pathname: string): string | null {
  if (resolveProductRouteKind(pathname) !== "full-ranking") return null;
  const match = pathname.match(/^\/themes\/([^/]+)\/ranking$/);
  return match ? decodeSingleRouteSegment(match[1]!) : null;
}

export function resolveHomepageDocumentLocale(pathname: string, values: string[]): HomepageLocale {
  return resolveProductRouteLocale(pathname, values);
}

export function resolveProductDocumentLocaleHeader(value: string | null): HomepageLocale {
  return value === "zh" || value === "en" ? value : "zh";
}

export function resolveHomepageDocumentLocaleHeader(value: string | null): HomepageLocale {
  return resolveProductDocumentLocaleHeader(value);
}

export function formatHomepageResearchState(locale: HomepageLocale, state: ResearchState) {
  const labels: Record<ResearchState, { zh: string; en: string }> = {
    COMPLETE: { zh: "研究完整", en: "Complete" },
    CONSTRAINED: { zh: "研究受限", en: "Constrained" },
    INSUFFICIENT: { zh: "证据不足", en: "Insufficient" },
  };
  return labels[state][locale];
}

type HomepageMarketState = NonNullable<EvidenceWorkspace["market_context"]>["status"];

export function formatHomepageMarketState(locale: HomepageLocale, state: HomepageMarketState) {
  const labels: Record<HomepageMarketState, { zh: string; en: string }> = {
    GREEN: { zh: "平稳", en: "Green" },
    YELLOW: { zh: "谨慎", en: "Caution" },
    ORANGE: { zh: "承压", en: "Elevated caution" },
    RED: { zh: "高风险", en: "Red" },
  };
  return labels[state][locale];
}

const HOMEPAGE_AVAILABILITY_LABELS: Record<
  Availability,
  Record<HomepageLocale, string>
> = {
  AVAILABLE: { zh: "可用", en: "Available" },
  UNAVAILABLE: { zh: "不可用", en: "Unavailable" },
  NOT_APPLICABLE: { zh: "不适用", en: "Not applicable" },
};

export function formatHomepageAvailability(locale: HomepageLocale, availability: Availability) {
  return HOMEPAGE_AVAILABILITY_LABELS[availability][locale];
}

export function getHomepageCopy(locale: HomepageLocale): HomepageCopy {
  return locale === "en" ? en : zh;
}

export function buildHomepageLocaleHref(currentUrl: string, locale: HomepageLocale) {
  if (locale !== "zh" && locale !== "en") throw new Error("lang must be zh or en");
  const url = new URL(currentUrl, "https://theme-alpha.local");
  if (locale === "zh" && url.pathname === "/") url.searchParams.delete("lang");
  else url.searchParams.set("lang", locale);
  return `${url.pathname}${url.search}${url.hash}`;
}
