export const HOME_SECTION_IDS = [
  "research-network",
  "market-context",
  "research-state",
  "evidence-overview",
  "signals",
  "research-outputs",
  "system-proof",
] as const;

export const HOME_POSITION_ALIAS_IDS = Object.freeze([
  "current-focus",
  "research-subjects",
  "research-evidence",
  "configured-research-search",
  "theme-strength",
] as const);

export const HOME_NAVIGATION_TARGET_IDS = Object.freeze([
  ...HOME_SECTION_IDS,
  ...HOME_POSITION_ALIAS_IDS,
] as const);

export type HomeSection = (typeof HOME_NAVIGATION_TARGET_IDS)[number];

export const HOME_PRIMARY_SECTION_CONTRACT = Object.freeze({
  currentFocus: "current-focus",
  researchSubjects: "research-subjects",
  researchEvidence: "research-evidence",
  search: "configured-research-search",
} as const);

export const HOME_PRIMARY_STAGE_CONTRACT: Readonly<Record<(typeof HOME_POSITION_ALIAS_IDS)[number], (typeof HOME_SECTION_IDS)[number]>> = Object.freeze({
  "current-focus": "evidence-overview",
  "research-subjects": "evidence-overview",
  "research-evidence": "signals",
  "configured-research-search": "research-network",
  "theme-strength": "evidence-overview",
});

export const HEADER_SECTION_CONTRACT = {
  researchSystem: "research-network",
  researchEvidence: "evidence-overview",
  methodology: "system-proof",
} as const;

export const HERO_STAGE_SECTION_CONTRACT = {
  "market-data": "market-context",
  "decision-engine": "research-state",
  evidence: "evidence-overview",
  "research-output": "research-outputs",
} as const;

export const STOCK_DETAIL_ANCHORS = [
  "evidence-summary",
  "price-activity",
  "score-decomposition",
  "market-context",
  "timeline",
  "raw-evidence",
] as const;

export type StockDetailAnchor = (typeof STOCK_DETAIL_ANCHORS)[number];
export type ResearchLocale = "zh" | "en";

export const STOCK_WORKSPACE_SEARCH_TARGET_ID = "workspace-configured-search" as const;
export const STOCK_WORKSPACE_SEARCH_INPUT_ID = "workspace-configured-search-input" as const;

function assertResearchLocale(value: string): asserts value is ResearchLocale {
  if (value !== "zh" && value !== "en") throw new Error("lang must be zh or en");
}

function assertNonEmpty(value: string, label: "theme" | "code" | "stock") {
  if (value.trim() === "") throw new Error(`${label} must be non-empty`);
}

export function assertRealIsoDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("date must be a real ISO date");
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("date must be a real ISO date");
  }
}

export function buildFullRankingHref(input: {
  theme: string;
  date?: string;
  lang?: ResearchLocale;
}): string {
  assertNonEmpty(input.theme, "theme");
  if (input.date !== undefined) assertRealIsoDate(input.date);
  if (input.lang !== undefined) assertResearchLocale(input.lang);

  const query = new URLSearchParams();
  if (input.date !== undefined) query.set("date", input.date);
  if (input.lang !== undefined) query.set("lang", input.lang);
  return `/themes/${encodeURIComponent(input.theme)}/ranking${
    query.size ? `?${query.toString()}` : ""
  }`;
}

export function buildHomeSectionHref(input: {
  theme?: string;
  date?: string;
  lang?: ResearchLocale;
  section: HomeSection;
}): string {
  if (!(HOME_NAVIGATION_TARGET_IDS as readonly string[]).includes(input.section)) {
    throw new Error("unknown Homepage section");
  }
  if (input.theme !== undefined) assertNonEmpty(input.theme, "theme");
  if (input.date !== undefined) assertRealIsoDate(input.date);
  if (input.lang !== undefined) assertResearchLocale(input.lang);

  const query = new URLSearchParams();
  if (input.theme !== undefined) query.set("theme", input.theme);
  if (input.date !== undefined) query.set("date", input.date);
  if (input.lang !== undefined) query.set("lang", input.lang);
  return `/${query.size ? `?${query.toString()}` : ""}#${input.section}`;
}

export function buildStockDetailHref(input: {
  code: string;
  theme: string;
  date: string;
  lang?: ResearchLocale;
  anchor?: StockDetailAnchor;
}): string {
  assertNonEmpty(input.code, "code");
  assertNonEmpty(input.theme, "theme");
  assertRealIsoDate(input.date);
  if (input.lang !== undefined) assertResearchLocale(input.lang);
  const anchor = input.anchor ?? "evidence-summary";
  if (!(STOCK_DETAIL_ANCHORS as readonly string[]).includes(anchor)) {
    throw new Error("unknown Stock Detail anchor");
  }

  const query = new URLSearchParams();
  query.set("theme", input.theme);
  query.set("date", input.date);
  if (input.lang !== undefined) query.set("lang", input.lang);
  return `/stocks/${encodeURIComponent(input.code)}?${query.toString()}#${anchor}`;
}

export function buildStockDetailTopHref(input: {
  code: string;
  theme: string;
  date: string;
  lang?: ResearchLocale;
}): string {
  assertNonEmpty(input.code, "code");
  assertNonEmpty(input.theme, "theme");
  assertRealIsoDate(input.date);
  if (input.lang !== undefined) assertResearchLocale(input.lang);

  const query = new URLSearchParams();
  query.set("theme", input.theme);
  query.set("date", input.date);
  if (input.lang !== undefined) query.set("lang", input.lang);
  return `/stocks/${encodeURIComponent(input.code)}?${query.toString()}`;
}

export function buildStockWorkspaceNavigation(input: {
  code: string;
  theme: string;
  date: string;
  lang: ResearchLocale;
}) {
  return Object.freeze({
    todayResearch: buildHomeSectionHref({
      theme: input.theme,
      date: input.date,
      lang: input.lang,
      section: "current-focus",
    }),
    researchEvidence: buildStockDetailHref({ ...input, anchor: "evidence-summary" }),
    search: `${buildStockDetailTopHref(input)}#${STOCK_WORKSPACE_SEARCH_TARGET_ID}`,
  });
}

export function buildStockWorkspaceLocaleHref(currentUrl: string, lang: ResearchLocale) {
  assertResearchLocale(lang);
  const current = new URL(currentUrl, "https://theme-alpha.invalid");
  const match = current.pathname.match(/^\/stocks\/([^/]+)$/);
  if (!match) throw new Error("locale switch requires a Stock Detail route");
  const readRequired = (name: "theme" | "date") => {
    const values = current.searchParams.getAll(name);
    if (values.length !== 1) throw new Error(`locale switch requires one ${name}`);
    return values[0]!;
  };
  const localeValues = current.searchParams.getAll("lang");
  if (localeValues.length > 1) throw new Error("ambiguous repeated locale context");
  if (localeValues.length === 1) assertResearchLocale(localeValues[0]!);
  const inspectValues = current.searchParams.getAll("inspect");
  if (inspectValues.length > 1) throw new Error("ambiguous repeated inspection context");
  if (inspectValues.length === 1) assertRealIsoDate(inspectValues[0]!);
  let code: string;
  try {
    code = decodeURIComponent(match[1]!);
  } catch (error) {
    if (error instanceof URIError) throw new Error("invalid Stock Detail code encoding");
    throw error;
  }
  const theme = readRequired("theme");
  const date = readRequired("date");
  assertRealIsoDate(date);
  if (inspectValues.length === 1 && inspectValues[0]! > date) {
    throw new Error("inspection date cannot be after the research date");
  }
  const anchor = current.hash.replace(/^#/, "") || "evidence-summary";
  if (
    anchor !== STOCK_WORKSPACE_SEARCH_TARGET_ID
    && !(STOCK_DETAIL_ANCHORS as readonly string[]).includes(anchor)
  ) {
    throw new Error("locale switch requires an owned Stock Detail anchor");
  }
  const baseHref = anchor === STOCK_WORKSPACE_SEARCH_TARGET_ID
    ? `${buildStockDetailTopHref({ code, theme, date, lang })}#${anchor}`
    : buildStockDetailHref({
      code,
      theme,
      date,
      lang,
      anchor: anchor as StockDetailAnchor,
    });
  if (inspectValues.length === 0) return baseHref;
  const destination = new URL(baseHref, "https://theme-alpha.invalid");
  destination.searchParams.set("inspect", inspectValues[0]!);
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

type LegacyRouteInput = {
  pathname: string;
  theme?: string;
  date?: string;
  stock?: string;
  lang?: ResearchLocale;
};

function mergeContext(
  name: "theme" | "date" | "stock" | "lang",
  explicit: string | undefined,
  fromQuery: string | null,
): string | undefined {
  if (explicit !== undefined && fromQuery !== null && explicit !== fromQuery) {
    throw new Error(`${name} conflict`);
  }
  return explicit ?? fromQuery ?? undefined;
}

function readSingleContext(
  query: URLSearchParams,
  name: "theme" | "date" | "stock" | "lang",
): string | null {
  const values = query.getAll(name);
  if (values.length > 1) throw new Error("ambiguous repeated context");
  return values[0] ?? null;
}

export function resolveLegacyRoute(input: LegacyRouteInput): string {
  const source = new URL(input.pathname, "https://theme-alpha.invalid");
  if (source.origin !== "https://theme-alpha.invalid") {
    throw new Error("unsupported legacy route");
  }
  const theme = mergeContext(
    "theme",
    input.theme,
    readSingleContext(source.searchParams, "theme"),
  );
  const date = mergeContext(
    "date",
    input.date,
    readSingleContext(source.searchParams, "date"),
  );
  const stock = mergeContext(
    "stock",
    input.stock,
    readSingleContext(source.searchParams, "stock"),
  );
  const lang = mergeContext(
    "lang",
    input.lang,
    readSingleContext(source.searchParams, "lang"),
  );

  if (theme !== undefined) assertNonEmpty(theme, "theme");
  if (date !== undefined) assertRealIsoDate(date);
  if (stock !== undefined) assertNonEmpty(stock, "stock");
  if (lang !== undefined) assertResearchLocale(lang);

  if (source.pathname === "/report") {
    if (stock !== undefined) throw new Error("stock is not valid for this legacy route");
    return buildHomeSectionHref({ theme, date, lang, section: "research-outputs" });
  }
  if (source.pathname === "/signals") {
    if (stock !== undefined) throw new Error("stock is not valid for this legacy route");
    return buildHomeSectionHref({ theme, date, lang, section: "signals" });
  }

  const match = source.pathname.match(/^\/themes\/([^/]+)\/(index|ranking)$/);
  if (!match) throw new Error("unsupported legacy route");
  let pathTheme: string;
  try {
    pathTheme = decodeURIComponent(match[1]);
  } catch (error) {
    if (error instanceof URIError) throw new Error("invalid legacy theme encoding");
    throw error;
  }
  assertNonEmpty(pathTheme, "theme");
  if (theme !== undefined && theme !== pathTheme) throw new Error("theme conflict");

  if (match[2] === "index") {
    if (stock !== undefined) throw new Error("stock is not valid for Theme Index");
    return buildHomeSectionHref({ theme: pathTheme, date, lang, section: "market-context" });
  }
  if (stock !== undefined) {
    if (date === undefined) throw new Error("date is required for a stock destination");
    return buildStockDetailHref({ code: stock, theme: pathTheme, date, lang });
  }
  return buildHomeSectionHref({ theme: pathTheme, date, lang, section: "evidence-overview" });
}
