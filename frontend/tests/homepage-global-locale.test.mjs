import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const buildRoot = "../.test-build/unified-product/lib/research-dashboard";
const read = (path) => readFileSync(path, "utf8");

test("A5 one route-level resolver defaults every product route to Chinese and rejects ambiguous locale context", async () => {
  const {
    resolveProductLocaleQuery,
    resolveProductLocaleValue,
    resolveProductRouteLocale,
    resolveProductDocumentLocaleHeader,
  } = await import(`${buildRoot}/homepage-locale.js`);
  assert.equal(resolveProductLocaleValue("zh"), "zh");
  assert.equal(resolveProductLocaleValue("en"), "en");
  for (const value of [undefined, null, "", "invalid", "en-US", "en_US", "english"]) {
    assert.equal(resolveProductLocaleValue(value), "zh");
  }
  assert.equal(resolveProductLocaleQuery(["en"]), "en");
  assert.equal(resolveProductLocaleQuery(["zh"]), "zh");
  assert.equal(resolveProductLocaleQuery([]), "zh");
  assert.equal(resolveProductLocaleQuery(["en", "en"]), "zh");
  assert.equal(resolveProductLocaleQuery(["en-US"]), "zh");
  for (const pathname of ["/", "/stocks/002049", "/themes/AI/ranking"]) {
    assert.equal(resolveProductRouteLocale(pathname, []), "zh");
    assert.equal(resolveProductRouteLocale(pathname, ["zh"]), "zh");
    assert.equal(resolveProductRouteLocale(pathname, ["en"]), "en");
    assert.equal(resolveProductRouteLocale(pathname, ["invalid"]), "zh");
    assert.equal(resolveProductRouteLocale(pathname, ["en", "en"]), "zh");
    assert.equal(resolveProductRouteLocale(pathname, ["zh", "en"]), "zh");
  }
  assert.equal(resolveProductDocumentLocaleHeader(null), "zh");
  assert.equal(resolveProductDocumentLocaleHeader("invalid"), "zh");
  assert.equal(resolveProductDocumentLocaleHeader("en"), "en");
});

test("P5 Workspace locale helpers delegate to the exact shared product resolver", () => {
  const workspaceLocale = read("src/components/research-workspace/workspace-locale.ts");

  assert.match(workspaceLocale, /import\s*\{[\s\S]*resolveProductLocaleQuery[\s\S]*resolveProductLocaleValue[\s\S]*\}\s*from\s*["']@\/lib\/research-dashboard\/homepage-locale["']/);
  assert.match(workspaceLocale, /resolveWorkspaceLocale\([\s\S]*return resolveProductLocaleValue\(locale\)/);
  assert.match(workspaceLocale, /resolveWorkspaceLocaleQuery\([\s\S]*return resolveProductLocaleQuery\(values\)/);
  assert.doesNotMatch(workspaceLocale, /startsWith\(["']en["']\)/);
});

test("P5 Stock SSR and hydrated request states share route locale and localized primary copy", async () => {
  const { getHomepageCopy } = await import(`${buildRoot}/homepage-locale.js`);
  const page = read("src/app/stocks/[code]/page.tsx");
  const suspense = read("src/components/research-evidence/evidence-suspense-fallback.tsx");
  const client = read("src/components/research-evidence/stock-evidence-client.tsx");
  const panel = read("src/components/research-evidence/request-state-panel.tsx");

  assert.equal(getHomepageCopy("zh").request.loading.includes("载入"), true);
  assert.equal(getHomepageCopy("en").request.loading.startsWith("Loading"), true);
  assert.notEqual(getHomepageCopy("zh").request.errorTitle, getHomepageCopy("en").request.errorTitle);

  assert.match(page, /searchParams/);
  assert.match(page, /resolveProductRouteLocale/);
  assert.match(page, /<EvidenceSuspenseFallback\s+locale=\{locale\}/);
  assert.match(client, /resolveProductRouteLocale\(pathname, search\.getAll\(["']lang["']\)\)/);
  assert.match(client, /<RequestStatePanel\s+state=\{state\}\s+onRetry=\{load\}\s+locale=\{locale\}/);
  for (const source of [suspense, panel]) {
    assert.match(source, /getHomepageCopy\(locale\)\.request/);
    assert.doesNotMatch(source, />\s*(?:Loading research evidence|No research snapshot|Research evidence unavailable|Retry evidence request)\s*</);
  }
});

test("A5 non-product routes retain the established English document default", async () => {
  const { resolveProductRouteKind, resolveProductRouteLocale } = await import(`${buildRoot}/homepage-locale.js`);
  for (const pathname of ["/report", "/signals", "/themes/AI/index", "/unknown", "/stocks/002049/extra"]) {
    assert.equal(resolveProductRouteKind(pathname), null);
    assert.equal(resolveProductRouteLocale(pathname, []), "en");
    assert.equal(resolveProductRouteLocale(pathname, ["zh"]), "en");
    assert.equal(resolveProductRouteLocale(pathname, ["en"]), "en");
    assert.equal(resolveProductRouteLocale(pathname, ["zh", "en"]), "en");
  }
});

test("A5 Full Ranking Header derives its canonical theme from the encoded route", async () => {
  const { resolveProductRouteKind, resolveProductRouteTheme } = await import(`${buildRoot}/homepage-locale.js`);
  const { buildHomeSectionHref } = await import(`${buildRoot}/navigation.js`);
  assert.equal(resolveProductRouteKind("/themes/robotics/ranking"), "full-ranking");
  assert.equal(resolveProductRouteKind("/themes/%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD/ranking"), "full-ranking");
  assert.equal(resolveProductRouteTheme("/themes/robotics/ranking"), "robotics");
  assert.equal(resolveProductRouteTheme("/themes/%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD/ranking"), "人工智能");
  assert.equal(resolveProductRouteTheme("/themes/AI/index"), null);
  assert.equal(resolveProductRouteTheme("/themes/%E0%A4%A/ranking"), null);
  assert.equal(
    buildHomeSectionHref({
      theme: resolveProductRouteTheme("/themes/robotics/ranking") ?? undefined,
      date: "2026-08-10",
      lang: "en",
      section: "research-network",
    }),
    "/?theme=robotics&date=2026-08-10&lang=en#research-network",
  );
  assert.equal(
    buildHomeSectionHref({
      theme: resolveProductRouteTheme("/themes/%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD/ranking") ?? undefined,
      date: "2026-08-10",
      lang: "zh",
      section: "research-network",
    }),
    "/?theme=%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD&date=2026-08-10&lang=zh#research-network",
  );
});

test("A5 locale switching preserves product route query and hash while non-Homepage choices stay explicit", async () => {
  const { buildHomepageLocaleHref } = await import(`${buildRoot}/homepage-locale.js`);
  assert.equal(
    buildHomepageLocaleHref("https://local/stocks/002049?theme=AI&date=2026-08-10#raw-evidence", "zh"),
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh#raw-evidence",
  );
  assert.equal(
    buildHomepageLocaleHref("https://local/stocks/002049?theme=AI&date=2026-08-10&lang=zh#raw-evidence", "en"),
    "/stocks/002049?theme=AI&date=2026-08-10&lang=en#raw-evidence",
  );
  assert.equal(
    buildHomepageLocaleHref("https://local/themes/AI/ranking?date=2026-08-10&lang=en#ranking", "zh"),
    "/themes/AI/ranking?date=2026-08-10&lang=zh#ranking",
  );
  assert.equal(
    buildHomepageLocaleHref("https://local/?theme=AI&date=2026-08-10&lang=en#research-subjects", "zh"),
    "/?theme=AI&date=2026-08-10#research-subjects",
  );
});

test("A5 canonical Full Ranking and Stock chains preserve explicit locale", async () => {
  const {
    buildFullRankingHref,
    buildHomeSectionHref,
    buildStockDetailHref,
    buildStockWorkspaceNavigation,
  } = await import(`${buildRoot}/navigation.js`);
  for (const lang of ["zh", "en"]) {
    const ranking = buildFullRankingHref({ theme: "AI", date: "2026-08-10", lang });
    assert.equal(ranking, `/themes/AI/ranking?date=2026-08-10&lang=${lang}`);
    const stock = buildStockDetailHref({ code: "002049", theme: "AI", date: "2026-08-10", lang, anchor: "evidence-summary" });
    assert.equal(stock, `/stocks/002049?theme=AI&date=2026-08-10&lang=${lang}#evidence-summary`);
    const related = buildStockDetailHref({ code: "300124", theme: "AI", date: "2026-08-10", lang, anchor: "evidence-summary" });
    assert.equal(related.includes(`lang=${lang}`), true);
    const workspace = buildStockWorkspaceNavigation({ code: "002049", theme: "AI", date: "2026-08-10", lang });
    assert.equal(workspace.todayResearch.includes(`lang=${lang}`), true);
    assert.equal(workspace.researchEvidence.includes(`lang=${lang}`), true);
    assert.equal(buildHomeSectionHref({ theme: "AI", date: "2026-08-10", lang, section: "evidence-overview" }).includes(`lang=${lang}`), true);
  }
});

test("F4 route presentation keeps global locale ownership except for the composite Stock workspace", () => {
  const nav = read("src/components/nav.tsx");
  const workspace = read("src/components/research-workspace/workspace-navigation.tsx");
  const proxy = read("src/proxy.ts");
  const layout = read("src/app/layout.tsx");

  assert.match(nav, /isFullRanking/);
  assert.match(nav, /ownsProductLocale/);
  assert.match(nav, /resolveProductHeaderPresentation/);
  assert.match(nav, /resolveProductRouteLocale/);
  assert.match(nav, /resolveProductRouteKind/);
  assert.match(nav, /resolveProductRouteTheme/);
  assert.doesNotMatch(nav, /pathname\.startsWith\("\/stocks\/"\)/);
  assert.equal((workspace.match(/data-product-locale-control/g) ?? []).length, 1);
  assert.match(workspace, /buildStockWorkspaceLocaleHref/);
  assert.match(proxy, /resolveProductRouteLocale/);
  assert.match(layout, /resolveProductDocumentLocaleHeader/);
});

test("A5 Full Ranking localizes existing copy and propagates locale through entry back and subject links", () => {
  const page = read("src/app/themes/[name]/ranking/page.tsx");
  const client = read("src/components/research-dashboard/full-ranking-client.tsx");
  const presentation = read("src/lib/research-dashboard/home-presentation.ts");
  const unified = read("src/lib/research-dashboard/unified-home-presentation.ts");

  assert.match(page, /resolveProductRouteLocale/);
  assert.match(page, /resolveLegacyPageRoute\([\s\S]*\{ \.\.\.query, lang: locale \}/);
  assert.match(page, /<FullRankingClient\s+theme=\{name\}\s+date=\{date\}\s+locale=\{locale\}/);
  assert.match(client, /getFullRankingCopy\(locale\)/);
  assert.match(client, /projectEvidenceOverview\(state\.workspace, theme, locale\)/);
  assert.match(client, /buildHomeSectionHref\(\{\s*theme,[\s\S]*lang:\s*locale/);
  assert.match(client, /<RankingTable[\s\S]*copy=\{homepageCopy\.ranking\}/);
  assert.match(presentation, /projectEvidenceOverview\([\s\S]*locale:[\s\S]*lang:\s*locale/);
  assert.match(unified, /buildFullRankingHref\(\{[\s\S]*lang:\s*locale/);
});

test("A5 configured search states the exact truthful coverage boundary without adding market lookup", () => {
  const search = read("src/components/research-dashboard/configured-research-search.tsx");
  assert.match(search, /noMatches:\s*"当前研究范围未覆盖该对象。"/);
  assert.match(search, /noMatches:\s*"The current research scope does not cover this subject\."/);
  assert.doesNotMatch(search, /fetchMarket|external lookup|all-market|全市场检索/i);
});
