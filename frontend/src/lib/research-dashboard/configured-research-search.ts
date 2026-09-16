import type { ThemeStocksResponse } from "../api";
import { buildHomeSectionHref, buildStockDetailTopHref } from "./navigation";
import type { HomepageLocale } from "./homepage-locale";

export type ConfiguredThemeSearchItem = Readonly<{
  kind: "theme"; id: string; name: string; stockCount: number; href: string; searchText: string;
}>;
export type ConfiguredSubjectSearchItem = Readonly<{
  kind: "subject"; id: string; code: string; name: string; theme: string; themeName: string; href: string; searchText: string;
}>;
export type ConfiguredResearchSearchItem = ConfiguredThemeSearchItem | ConfiguredSubjectSearchItem;
export type ConfiguredResearchCatalog = Readonly<{
  themes: readonly ConfiguredThemeSearchItem[];
  subjects: readonly ConfiguredSubjectSearchItem[];
}>;
export type ConfiguredSearchInteractionState = Readonly<{
  open: boolean; query: string; activeIndex: number;
}>;
export type ConfiguredSearchInteractionEvent =
  | Readonly<{ type: "FOCUS" | "ARROW_DOWN" | "ARROW_UP" | "ENTER" | "ESCAPE" | "BLUR" }>
  | Readonly<{ type: "QUERY"; query: string }>
  | Readonly<{ type: "RESULT_FOCUS"; index: number }>;
export type ConfiguredSearchInteractionTransition = Readonly<{
  state: ConfiguredSearchInteractionState;
  focusInput?: boolean;
  activateIndex?: number;
}>;

type SearchContext = Readonly<{ date: string; locale: HomepageLocale }>;
type CatalogLoaderInput = SearchContext & Readonly<{
  fetchThemes: (signal?: AbortSignal) => Promise<unknown>;
  fetchThemeStocks: (theme: string, signal?: AbortSignal) => Promise<unknown>;
  signal?: AbortSignal;
}>;
type NormalizedTheme = Readonly<{ name: string; displayName: string; stockCount: number }>;

const EMPTY_CATALOG: ConfiguredResearchCatalog = Object.freeze({
  themes: Object.freeze([]), subjects: Object.freeze([]),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function compareIdentity(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}
function parseThemeRegistry(input: unknown): readonly NormalizedTheme[] {
  if (!Array.isArray(input)) throw new Error("Malformed configured theme registry");
  const byName = new Map<string, NormalizedTheme>();
  for (const value of input) {
    if (!isRecord(value)) throw new Error("Malformed configured theme registry");
    const name = typeof value.name === "string" ? value.name.trim() : "";
    const displayName = typeof value.display_name === "string" ? value.display_name.trim() : "";
    const stockCount = value.stock_count;
    if (
      !/^[A-Za-z0-9_-]+$/.test(name) || !displayName || !Number.isInteger(stockCount) ||
      (stockCount as number) < 0 || byName.has(name)
    ) throw new Error("Malformed configured theme registry");
    byName.set(name, Object.freeze({ name, displayName, stockCount: stockCount as number }));
  }
  return Object.freeze([...byName.values()].sort((left, right) => compareIdentity(left.name, right.name)));
}
function parseThemeMembership(value: unknown, theme: NormalizedTheme): ThemeStocksResponse | null {
  if (!isRecord(value)) return null;
  if (
    value.theme !== theme.name || value.display_name !== theme.displayName ||
    !Number.isInteger(value.total) || value.total !== theme.stockCount ||
    !Array.isArray(value.stocks) || value.stocks.length !== theme.stockCount
  ) return null;
  const seenCodes = new Set<string>();
  for (const stock of value.stocks) {
    if (!isRecord(stock)) return null;
    const code = typeof stock.code === "string" ? stock.code.trim() : "";
    const name = typeof stock.name === "string" ? stock.name.trim() : "";
    if (!/^\d{6}$/.test(code) || !name || (stock.market !== "sh" && stock.market !== "sz") || seenCodes.has(code)) return null;
    seenCodes.add(code);
  }
  return value as unknown as ThemeStocksResponse;
}

export function normalizeConfiguredResearchCatalog(
  themeInput: unknown,
  membershipInput: readonly unknown[],
  context: SearchContext,
): ConfiguredResearchCatalog {
  const themes = parseThemeRegistry(themeInput);
  const membershipByTheme = new Map<string, ThemeStocksResponse>();
  for (const theme of themes) {
    const candidates = membershipInput.filter((value) => isRecord(value) && value.theme === theme.name);
    if (candidates.length !== 1) continue;
    const membership = parseThemeMembership(candidates[0], theme);
    if (membership) membershipByTheme.set(theme.name, membership);
  }
  const themeItems = themes.map((theme) => Object.freeze({
    kind: "theme" as const,
    id: theme.name,
    name: theme.displayName,
    stockCount: theme.stockCount,
    href: buildHomeSectionHref({ theme: theme.name, date: context.date, lang: context.locale, section: "research-network" }),
    searchText: `${theme.name} ${theme.displayName}`.toLocaleLowerCase(),
  }));
  const subjectByCode = new Map<string, ConfiguredSubjectSearchItem>();
  for (const theme of themes) {
    const membership = membershipByTheme.get(theme.name);
    if (!membership) continue;
    for (const value of membership.stocks) {
      const code = value.code.trim();
      if (subjectByCode.has(code)) continue;
      subjectByCode.set(code, Object.freeze({
        kind: "subject" as const,
        id: code,
        code,
        name: value.name.trim(),
        theme: theme.name,
        themeName: theme.displayName,
        href: buildStockDetailTopHref({ code, theme: theme.name, date: context.date, lang: context.locale }),
        searchText: `${code} ${value.name.trim()}`.toLocaleLowerCase(),
      }));
    }
  }
  return Object.freeze({
    themes: Object.freeze(themeItems),
    subjects: Object.freeze([...subjectByCode.values()].sort((left, right) => compareIdentity(left.code, right.code))),
  });
}

export function searchConfiguredResearchCatalog(catalog: ConfiguredResearchCatalog, query: string): readonly ConfiguredResearchSearchItem[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return Object.freeze([]);
  return Object.freeze([...catalog.themes, ...catalog.subjects].filter((item) => item.searchText.includes(normalized)));
}

export async function loadConfiguredResearchCatalog(input: CatalogLoaderInput) {
  const themeInput = await input.fetchThemes(input.signal);
  let themes: readonly NormalizedTheme[];
  try {
    themes = parseThemeRegistry(themeInput);
  } catch {
    return Object.freeze({ state: "error" as const, issue: "MALFORMED_THEME_REGISTRY" as const, catalog: EMPTY_CATALOG, failedThemes: Object.freeze([]) });
  }
  if (themes.length === 0) {
    return Object.freeze({ state: "empty" as const, issue: null, catalog: EMPTY_CATALOG, failedThemes: Object.freeze([]) });
  }
  const settled = await Promise.allSettled(themes.map((theme) => input.fetchThemeStocks(theme.name, input.signal)));
  const memberships: ThemeStocksResponse[] = [];
  const failedThemes: string[] = [];
  settled.forEach((result, index) => {
    const theme = themes[index]!;
    const membership = result.status === "fulfilled" ? parseThemeMembership(result.value, theme) : null;
    if (membership) memberships.push(membership);
    else failedThemes.push(theme.name);
  });
  if (failedThemes.length === themes.length) {
    return Object.freeze({ state: "error" as const, issue: "MEMBERSHIP_UNAVAILABLE" as const, catalog: EMPTY_CATALOG, failedThemes: Object.freeze(failedThemes) });
  }
  return Object.freeze({
    state: failedThemes.length > 0 ? "partial" as const : "ready" as const,
    issue: failedThemes.length > 0 ? "MEMBERSHIP_PARTIAL" as const : null,
    catalog: normalizeConfiguredResearchCatalog(themeInput, memberships, input),
    failedThemes: Object.freeze(failedThemes),
  });
}

export function buildConfiguredSearchOwnerKey(date: string, locale: HomepageLocale) {
  return JSON.stringify([date, locale]);
}

export function createConfiguredSearchRequestGuard() {
  let active = true;
  let generation = 0;
  let controller: AbortController | null = null;
  return Object.freeze({
    activate() {
      if (active) return;
      active = true;
      generation += 1;
    },
    deactivate() { active = false; generation += 1; controller?.abort(); controller = null; },
    begin() {
      generation += 1;
      controller?.abort();
      controller = new AbortController();
      const requestGeneration = generation;
      const requestController = controller;
      return Object.freeze({
        signal: requestController.signal,
        commit(action: () => void) {
          if (!active || generation !== requestGeneration || requestController.signal.aborted) return false;
          action();
          return true;
        },
      });
    },
  });
}

export function resolveConfiguredSearchInteraction(
  state: ConfiguredSearchInteractionState,
  event: ConfiguredSearchInteractionEvent,
  resultCount: number,
): ConfiguredSearchInteractionTransition {
  const count = Number.isInteger(resultCount) && resultCount > 0 ? resultCount : 0;
  if (event.type === "FOCUS") return Object.freeze({ state: Object.freeze({ ...state, open: true }) });
  if (event.type === "QUERY") return Object.freeze({ state: Object.freeze({ open: true, query: event.query, activeIndex: -1 }) });
  if (event.type === "BLUR") return Object.freeze({ state: Object.freeze({ ...state, open: false, activeIndex: -1 }) });
  if (event.type === "ESCAPE") return Object.freeze({ state: Object.freeze({ open: false, query: "", activeIndex: -1 }), focusInput: true as const });
  if (event.type === "RESULT_FOCUS") {
    const activeIndex = count === 0 ? -1 : Math.max(0, Math.min(event.index, count - 1));
    return Object.freeze({ state: Object.freeze({ ...state, activeIndex }) });
  }
  if (event.type === "ARROW_DOWN") {
    const activeIndex = count === 0 ? -1 : Math.min(state.activeIndex + 1, count - 1);
    return Object.freeze({ state: Object.freeze({ ...state, open: true, activeIndex }) });
  }
  if (event.type === "ARROW_UP") {
    const activeIndex = count === 0 ? -1 : Math.max(state.activeIndex - 1, 0);
    return Object.freeze({ state: Object.freeze({ ...state, open: true, activeIndex }) });
  }
  const activateIndex = state.activeIndex >= 0 && state.activeIndex < count ? state.activeIndex : undefined;
  return Object.freeze({ state, activateIndex });
}

export function resolveConfiguredSearchAria(
  state: ConfiguredSearchInteractionState,
  listboxId: string,
  optionIds: readonly string[],
) {
  const activeDescendant = state.open && state.activeIndex >= 0 ? optionIds[state.activeIndex] : undefined;
  return Object.freeze({ controls: listboxId, expanded: state.open, listboxHidden: !state.open, activeDescendant });
}
