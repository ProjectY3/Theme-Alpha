export const HOME_SECTION_IDS = [
  "research-network",
  "market-context",
  "research-state",
  "evidence-overview",
  "signals",
  "research-outputs",
  "system-proof",
] as const;

export type HomeSection = (typeof HOME_SECTION_IDS)[number];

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

export function buildHomeSectionHref(input: {
  theme?: string;
  date?: string;
  section: HomeSection;
}): string {
  if (!(HOME_SECTION_IDS as readonly string[]).includes(input.section)) {
    throw new Error("unknown Homepage section");
  }
  if (input.theme !== undefined) assertNonEmpty(input.theme, "theme");
  if (input.date !== undefined) assertRealIsoDate(input.date);

  const query = new URLSearchParams();
  if (input.theme !== undefined) query.set("theme", input.theme);
  if (input.date !== undefined) query.set("date", input.date);
  return `/${query.size ? `?${query.toString()}` : ""}#${input.section}`;
}

export function buildStockDetailHref(input: {
  code: string;
  theme: string;
  date: string;
  anchor?: StockDetailAnchor;
}): string {
  assertNonEmpty(input.code, "code");
  assertNonEmpty(input.theme, "theme");
  assertRealIsoDate(input.date);
  const anchor = input.anchor ?? "evidence-summary";
  if (!(STOCK_DETAIL_ANCHORS as readonly string[]).includes(anchor)) {
    throw new Error("unknown Stock Detail anchor");
  }

  const query = new URLSearchParams();
  query.set("theme", input.theme);
  query.set("date", input.date);
  return `/stocks/${encodeURIComponent(input.code)}?${query.toString()}#${anchor}`;
}

type LegacyRouteInput = {
  pathname: string;
  theme?: string;
  date?: string;
  stock?: string;
};

function mergeContext(
  name: "theme" | "date" | "stock",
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
  name: "theme" | "date" | "stock",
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

  if (theme !== undefined) assertNonEmpty(theme, "theme");
  if (date !== undefined) assertRealIsoDate(date);
  if (stock !== undefined) assertNonEmpty(stock, "stock");

  if (source.pathname === "/report") {
    if (stock !== undefined) throw new Error("stock is not valid for this legacy route");
    return buildHomeSectionHref({ theme, date, section: "research-outputs" });
  }
  if (source.pathname === "/signals") {
    if (stock !== undefined) throw new Error("stock is not valid for this legacy route");
    return buildHomeSectionHref({ theme, date, section: "signals" });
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
    return buildHomeSectionHref({ theme: pathTheme, date, section: "market-context" });
  }
  if (stock !== undefined) {
    if (date === undefined) throw new Error("date is required for a stock destination");
    return buildStockDetailHref({ code: stock, theme: pathTheme, date });
  }
  return buildHomeSectionHref({ theme: pathTheme, date, section: "evidence-overview" });
}
