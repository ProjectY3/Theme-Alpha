import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

import {
  buildConfiguredSearchOwnerKey,
  createConfiguredSearchRequestGuard,
  loadConfiguredResearchCatalog,
  normalizeConfiguredResearchCatalog,
  resolveConfiguredSearchAria,
  resolveConfiguredSearchInteraction,
  searchConfiguredResearchCatalog,
} from "../.test-build/configured-search/research-dashboard/configured-research-search.js";

const context = Object.freeze({ date: "2026-08-10", locale: "en" });
const themes = Object.freeze([
  Object.freeze({ name: "robotics", display_name: "机器人", stock_count: 2 }),
  Object.freeze({ name: "AI", display_name: "人工智能", stock_count: 2 }),
]);
const memberships = Object.freeze([
  Object.freeze({
    theme: "AI",
    display_name: "人工智能",
    total: 2,
    stocks: Object.freeze([
      Object.freeze({ code: "002049", name: "紫光国微", market: "sz" }),
      Object.freeze({ code: "300124", name: "汇川技术", market: "sz" }),
    ]),
  }),
  Object.freeze({
    theme: "robotics",
    display_name: "机器人",
    total: 2,
    stocks: Object.freeze([
      Object.freeze({ code: "300124", name: "汇川技术", market: "sz" }),
      Object.freeze({ code: "688017", name: "绿的谐波", market: "sh" }),
    ]),
  }),
  Object.freeze({ theme: "unknown", display_name: "Unknown", total: 1, stocks: Object.freeze([]) }),
]);

test("configured catalog is immutable, unique, deterministic, and fails closed", () => {
  const before = structuredClone({ themes, memberships });
  const catalog = normalizeConfiguredResearchCatalog(themes, memberships, context);

  assert.deepEqual(catalog.themes.map((item) => item.id), ["AI", "robotics"]);
  assert.deepEqual(catalog.themes.map((item) => item.stockCount), [2, 2]);
  assert.deepEqual(catalog.subjects.map((item) => item.code), ["002049", "300124", "688017"]);
  assert.equal(new Set(catalog.themes.map((item) => item.id)).size, catalog.themes.length);
  assert.equal(new Set(catalog.subjects.map((item) => item.code)).size, catalog.subjects.length);
  assert.equal(catalog.subjects.find((item) => item.code === "300124").theme, "AI");
  assert.equal(catalog.themes[0].href, "/?theme=AI&date=2026-08-10&lang=en#research-network");
  assert.equal(catalog.subjects[0].href, "/stocks/002049?theme=AI&date=2026-08-10&lang=en");
  assert.equal(Object.isFrozen(catalog), true);
  assert.equal(catalog.themes.every(Object.isFrozen), true);
  assert.equal(catalog.subjects.every(Object.isFrozen), true);
  assert.deepEqual({ themes, memberships }, before);
});

test("configured search matches only normalized theme and subject identity fields", () => {
  const catalog = normalizeConfiguredResearchCatalog(themes, memberships, context);

  assert.deepEqual(searchConfiguredResearchCatalog(catalog, "人工智能").map((item) => item.id), ["AI"]);
  assert.deepEqual(searchConfiguredResearchCatalog(catalog, "300124").map((item) => item.id), ["300124"]);
  assert.deepEqual(searchConfiguredResearchCatalog(catalog, "汇川").map((item) => item.id), ["300124"]);
  assert.deepEqual(searchConfiguredResearchCatalog(catalog, "sector"), []);
  assert.deepEqual(searchConfiguredResearchCatalog(catalog, "   "), []);
});

test("catalog loading requests configured theme membership once and reports partial failures", async () => {
  const calls = [];
  const result = await loadConfiguredResearchCatalog({
    ...context,
    fetchThemes: async () => themes.slice(0, 2),
    fetchThemeStocks: async (theme) => {
      calls.push(theme);
      if (theme === "robotics") throw new Error("bounded failure");
      return memberships[0];
    },
  });

  assert.deepEqual(calls, ["AI", "robotics"]);
  assert.equal(result.state, "partial");
  assert.deepEqual(result.failedThemes, ["robotics"]);
  assert.deepEqual(result.catalog.subjects.map((item) => item.code), ["002049", "300124"]);
});

test("catalog loading keeps empty and total source failure distinct without fabricating results", async () => {
  let membershipCalls = 0;
  const empty = await loadConfiguredResearchCatalog({
    ...context,
    fetchThemes: async () => [],
    fetchThemeStocks: async () => {
      membershipCalls += 1;
      throw new Error("must not run");
    },
  });
  assert.equal(empty.state, "empty");
  assert.equal(membershipCalls, 0);
  assert.deepEqual(empty.catalog, { themes: [], subjects: [] });

  const unavailable = await loadConfiguredResearchCatalog({
    ...context,
    fetchThemes: async () => themes.slice(0, 2),
    fetchThemeStocks: async () => {
      throw new Error("unavailable");
    },
  });
  assert.equal(unavailable.state, "error");
  assert.deepEqual(unavailable.failedThemes, ["AI", "robotics"]);
  assert.deepEqual(unavailable.catalog.themes, []);
  assert.deepEqual(unavailable.catalog.subjects, []);

  await assert.rejects(
    loadConfiguredResearchCatalog({
      ...context,
      fetchThemes: async () => { throw new Error("themes unavailable"); },
      fetchThemeStocks: async () => memberships[0],
    }),
    /themes unavailable/,
  );
});

test("loader treats malformed registry separately from a legitimate empty configuration", async () => {
  let membershipCalls = 0;
  const malformed = await loadConfiguredResearchCatalog({
    ...context,
    fetchThemes: async () => [themes[0], { name: "", display_name: "bad", stock_count: 1 }],
    fetchThemeStocks: async () => {
      membershipCalls += 1;
      return memberships[1];
    },
  });
  assert.equal(malformed.state, "error");
  assert.equal(malformed.issue, "MALFORMED_THEME_REGISTRY");
  assert.equal(membershipCalls, 0);
  assert.deepEqual(malformed.catalog, { themes: [], subjects: [] });
  assert.throws(
    () => normalizeConfiguredResearchCatalog([themes[0], themes[0]], [], context),
    /theme registry/i,
  );
});

test("fulfilled mismatched truncated or invalid membership payloads count as failed", async () => {
  const cases = [
    { ...memberships[0], theme: "robotics" },
    { ...memberships[0], total: 1 },
    { ...memberships[0], stocks: memberships[0].stocks.slice(0, 1), total: 1 },
    { ...memberships[0], stocks: [{ code: "bad", name: "invalid", market: "sz" }, memberships[0].stocks[1]] },
  ];
  for (const payload of cases) {
    const result = await loadConfiguredResearchCatalog({
      ...context,
      fetchThemes: async () => [themes[1]],
      fetchThemeStocks: async () => payload,
    });
    assert.equal(result.state, "error");
    assert.deepEqual(result.failedThemes, ["AI"]);
    assert.deepEqual(result.catalog, { themes: [], subjects: [] });
  }

  const partial = await loadConfiguredResearchCatalog({
    ...context,
    fetchThemes: async () => themes,
    fetchThemeStocks: async (theme) => theme === "AI" ? memberships[0] : { ...memberships[1], total: 1 },
  });
  assert.equal(partial.state, "partial");
  assert.deepEqual(partial.failedThemes, ["robotics"]);
  assert.deepEqual(partial.catalog.subjects.map((item) => item.code), ["002049", "300124"]);
});

test("keyed request owner rejects out-of-order and unmounted commits across date or locale changes", async () => {
  assert.notEqual(
    buildConfiguredSearchOwnerKey("2026-08-10", "en"),
    buildConfiguredSearchOwnerKey("2026-08-11", "en"),
  );
  assert.notEqual(
    buildConfiguredSearchOwnerKey("2026-08-10", "en"),
    buildConfiguredSearchOwnerKey("2026-08-10", "zh"),
  );

  const guard = createConfiguredSearchRequestGuard();
  guard.activate();
  const first = guard.begin();
  const second = guard.begin();
  const commits = [];
  assert.equal(first.signal.aborted, true);
  assert.equal(first.commit(() => commits.push("stale")), false);
  assert.equal(second.commit(() => commits.push("current")), true);
  guard.deactivate();
  assert.equal(second.signal.aborted, true);
  assert.equal(second.commit(() => commits.push("unmounted")), false);
  assert.deepEqual(commits, ["current"]);
});

test("P11 workspace locale switch replaces the configured Search owner and its canonical result context", () => {
  const workspaceNavigation = readFileSync(
    "src/components/research-workspace/workspace-navigation.tsx",
    "utf8",
  );
  assert.match(
    workspaceNavigation,
    /import \{ buildConfiguredSearchOwnerKey \} from "@\/lib\/research-dashboard\/configured-research-search";/,
  );
  assert.match(
    workspaceNavigation,
    /<ConfiguredResearchSearch[\s\S]*?key=\{buildConfiguredSearchOwnerKey\(date, locale\)\}/,
  );

  let owner = null;
  const mountWorkspaceSearch = (locale) => {
    const key = buildConfiguredSearchOwnerKey(context.date, locale);
    if (owner?.key !== key) {
      owner = {
        key,
        query: "",
        catalog: normalizeConfiguredResearchCatalog(themes, memberships, {
          date: context.date,
          locale,
        }),
      };
    }
    return owner;
  };

  const zhOwner = mountWorkspaceSearch("zh");
  zhOwner.query = "002049";
  assert.equal(searchConfiguredResearchCatalog(zhOwner.catalog, zhOwner.query)[0]?.href,
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh");

  const enOwner = mountWorkspaceSearch("en");
  assert.notEqual(enOwner, zhOwner);
  assert.equal(enOwner.query, "");
  assert.equal(searchConfiguredResearchCatalog(enOwner.catalog, "002049")[0]?.href,
    "/stocks/002049?theme=AI&date=2026-08-10&lang=en");
});

test("request guard accepts immediate interaction and repeated activation is idempotent", () => {
  const guard = createConfiguredSearchRequestGuard();
  const immediate = guard.begin();
  const commits = [];
  assert.equal(immediate.signal.aborted, false);
  assert.equal(immediate.commit(() => commits.push("before-effect")), true);
  guard.activate();
  assert.equal(immediate.signal.aborted, false);
  assert.equal(immediate.commit(() => commits.push("after-idempotent-activate")), true);
  guard.deactivate();
  assert.equal(immediate.signal.aborted, true);
  assert.deepEqual(commits, ["before-effect", "after-idempotent-activate"]);
});

test("mounted interaction contract keeps empty arrows safe and handles Enter and Escape from a result", () => {
  let state = { open: false, query: "", activeIndex: -1 };
  const dispatch = (event, resultCount) => {
    const transition = resolveConfiguredSearchInteraction(state, event, resultCount);
    state = transition.state;
    return transition;
  };

  assert.deepEqual(dispatch({ type: "FOCUS" }, 0).state, { open: true, query: "", activeIndex: -1 });
  assert.equal(dispatch({ type: "ARROW_DOWN" }, 0).state.activeIndex, -1);
  assert.equal(dispatch({ type: "ARROW_UP" }, 0).state.activeIndex, -1);
  dispatch({ type: "QUERY", query: "002" }, 2);
  assert.equal(dispatch({ type: "ARROW_DOWN" }, 2).state.activeIndex, 0);
  assert.equal(dispatch({ type: "ARROW_DOWN" }, 2).state.activeIndex, 1);
  assert.equal(dispatch({ type: "ENTER" }, 2).activateIndex, 1);
  dispatch({ type: "RESULT_FOCUS", index: 0 }, 2);
  const escaped = dispatch({ type: "ESCAPE" }, 2);
  assert.deepEqual(escaped.state, { open: false, query: "", activeIndex: -1 });
  assert.equal(escaped.focusInput, true);
});

test("ARIA ownership remains stable for closed loading error empty and no-match states", () => {
  const listboxId = "configured-options";
  const optionIds = ["option-0", "option-1"];
  for (const open of [false, true]) {
    const aria = resolveConfiguredSearchAria(
      { open, query: "AI", activeIndex: open ? 1 : -1 },
      listboxId,
      optionIds,
    );
    assert.equal(aria.controls, listboxId);
    assert.equal(aria.expanded, open);
    assert.equal(aria.listboxHidden, !open);
    assert.equal(aria.activeDescendant, open ? "option-1" : undefined);
  }
  for (const optionIdsForState of [[], [], [], []]) {
    const aria = resolveConfiguredSearchAria(
      { open: true, query: "missing", activeIndex: -1 },
      listboxId,
      optionIdsForState,
    );
    assert.equal(aria.controls, listboxId);
    assert.equal(aria.expanded, true);
    assert.equal(aria.activeDescendant, undefined);
  }
});

test("search surface owns lazy loading, keyboard dismissal, focus, and bounded copy", () => {
  const component = readFileSync("src/components/research-dashboard/configured-research-search.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const css = readFileSync("src/components/homepage-jawad/jawad-homepage.module.css", "utf8");

  assert.match(component, /onFocus=\{\(\) => \{[\s\S]*void ensureLoaded\(\)/);
  assert.match(component, /event\.key === "Escape"/);
  assert.match(component, /event\.key === "ArrowDown"/);
  assert.match(component, /event\.key === "ArrowUp"/);
  assert.match(component, /event\.key === "Enter"/);
  assert.match(component, /suppressFocusOpenRef\.current = true[\s\S]*inputRef\.current\?\.focus\(\)/);
  assert.match(component, /if \(suppressFocusOpenRef\.current\)[\s\S]*suppressFocusOpenRef\.current = false/);
  assert.match(jawad, /key=\{buildConfiguredSearchOwnerKey/);
  assert.match(component, /onKeyDown=\{handleKeyDown\}/g);
  assert.match(component, /role="combobox"/);
  assert.match(component, /role="listbox"/);
  assert.match(component, /hidden=\{!interaction\.open\}/);
  assert.match(component, /aria-activedescendant/);
  assert.match(component, /Configured research subjects and themes/);
  assert.match(component, /已配置研究对象与主题/);
  assert.doesNotMatch(component, /\bsector\b|\bboard\b|whole market|all stocks|板块|全市场|全部股票/i);
  assert.match(css, /\.configuredSearch(?:Input|Trigger|Result)[\s\S]*min-height:\s*44px/);
});

test("P6 exposes one truthful first-class configured Search owner without sector coverage claims", () => {
  const component = readFileSync("src/components/research-dashboard/configured-research-search.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const nav = readFileSync("src/components/nav.tsx", "utf8");
  const client = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");

  assert.match(component, /label:\s*"已配置研究对象与主题"[\s\S]*placeholder:\s*"搜索研究对象 \/ 主题"/);
  assert.match(component, /label:\s*"Configured research subjects and themes"[\s\S]*placeholder:\s*"Search research subjects \/ themes"/);
  assert.doesNotMatch(component, /\bsector(?:s)?\b|\bboard(?:s)?\b|whole market|all stocks|板块|全市场|全部股票/i);
  assert.equal((jawad.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.match(component, /targetId\s*=\s*"configured-research-search"/);
  assert.match(component, /inputId\s*=\s*"configured-research-search-input"/);
  assert.match(component, /<label[^>]*htmlFor=\{inputId\}/);
  assert.match(component, /id=\{inputId\}[\s\S]*role="combobox"[\s\S]*onKeyDown=\{handleKeyDown\}/);
  assert.match(component, /<Link[\s\S]*href=\{result\.href\}/);
  assert.match(nav, /HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT[\s\S]*announceHomepageLinkFocus/);
  assert.match(client, /coordinateHomepageSearchIntent/);
  assert.match(client, /focusHomepageSearchTarget/);
  assert.match(client, /coordinateHomepageGenericFocus/);
});

test("popup keeps status and retry outside a dedicated option-only listbox", () => {
  const component = readFileSync("src/components/research-dashboard/configured-research-search.tsx", "utf8");
  const popupStart = component.indexOf('data-configured-search-popup');
  const listboxStart = component.indexOf('role="listbox"', popupStart);
  const listboxEnd = component.indexOf("</div>", listboxStart);
  const popupEnd = component.indexOf("</div>", listboxEnd + 6);
  const statusOwner = component.slice(popupStart, listboxStart);
  const listbox = component.slice(listboxStart, listboxEnd);
  const popup = component.slice(popupStart, popupEnd);

  assert.ok(popupStart >= 0 && listboxStart > popupStart && listboxEnd > listboxStart);
  assert.match(statusOwner, /data-configured-search-status/);
  assert.match(statusOwner, /role="status"|role="alert"/);
  assert.match(popup, /configuredSearchTrigger/);
  assert.match(listbox, /results\.map/);
  assert.match(listbox, /<Link[\s\S]*role="option"[\s\S]*href=\{result\.href\}/);
  assert.doesNotMatch(listbox, /role="status"|role="alert"|<button|configuredSearchTrigger/);
  assert.match(component, /aria-controls=\{aria\.controls\}/);
  assert.match(component, /data-configured-search-popup[\s\S]*hidden=\{!interaction\.open\}[\s\S]*role="listbox"/);
});

test("option-model links retain native canonical navigation and composite keyboard bindings", () => {
  const component = readFileSync("src/components/research-dashboard/configured-research-search.tsx", "utf8");
  const linkStart = component.indexOf("<Link", component.indexOf("results.map"));
  const linkEnd = component.indexOf("</Link>", linkStart);
  const link = component.slice(linkStart, linkEnd);

  assert.match(link, /role="option"/);
  assert.match(link, /href=\{result\.href\}/);
  assert.match(link, /onFocus=/);
  assert.match(link, /onKeyDown=\{handleKeyDown\}/);
  assert.doesNotMatch(link, /tabIndex=\{-1\}|preventDefault[^]*onClick/);
});

test("mobile search popup promotes its open Hero core above the overview sibling", () => {
  const css = readFileSync("src/components/homepage-jawad/jawad-homepage.module.css", "utf8");
  const mobileStart = css.indexOf("@media (max-width: 47.99rem)");
  const nextMedia = css.indexOf("@media", mobileStart + 1);
  const mobile = css.slice(mobileStart, nextMedia);

  assert.ok(mobileStart >= 0 && nextMedia > mobileStart);
  assert.match(mobile, /\.a2MarketComposition\s*\{[^}]*isolation:\s*isolate/);
  assert.match(mobile, /\.a2HeroCore\s*\{[^}]*position:\s*relative/);

  const openOwner = mobile.match(
    /\.a2HeroCore:has\(\.configuredSearchPanel:not\(\[hidden\]\)\)\s*\{([^}]*)\}/,
  );
  assert.ok(openOwner, "the open popup must promote its containing grid item");
  const layer = openOwner[1].match(/z-index:\s*(-?\d+)/);
  assert.ok(layer && Number(layer[1]) > 0, "the open Hero core must paint above auto-level siblings");
});

test("current mobile narrative owns both searches and promotes an open popup above its Pulse sibling", () => {
  // Source-contract regression only: production native hit-testing is a separate gate.
  const filename = "src/components/homepage-jawad/jawad-homepage.tsx";
  const source = ts.createSourceFile(filename, readFileSync(filename, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const elements = [];
  const visit = (node) => {
    if (ts.isJsxElement(node)) elements.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  const attribute = (element, name) => element.openingElement.attributes.properties.find(
    (item) => ts.isJsxAttribute(item) && item.name.getText(source) === name,
  );
  const hero = elements.find((element) => attribute(element, "data-jawad-hero-copy"));
  assert.ok(hero, "the actual Hero composition must exist");
  const siblings = hero.children.filter(ts.isJsxElement);
  const narrative = siblings.find((element) => attribute(element, "data-stage-one-narrative"));
  const pulse = siblings.find((element) => attribute(element, "data-stage-one-spatial-pulse"));
  assert.ok(narrative && pulse, "narrative and Pulse must be direct siblings of the same Hero");
  assert.equal(attribute(narrative, "className")?.initializer?.getText(source), "{styles.heroNarrative}");
  assert.equal(attribute(pulse, "className")?.initializer?.getText(source), "{styles.heroSpatialPulse}");
  const searchKinds = new Set();
  const inspectSearch = (node) => {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "ConfiguredResearchSearch") searchKinds.add("configured");
    if (ts.isJsxExpression(node) && node.expression?.getText(source) === "provider.search") searchKinds.add("provider");
    ts.forEachChild(node, inspectSearch);
  };
  inspectSearch(narrative);
  assert.deepEqual([...searchKinds].sort(), ["configured", "provider"], "both search branches must descend from the promoted owner");

  const css = readFileSync("src/components/homepage-jawad/jawad-homepage.module.css", "utf8");
  const mobileStart = css.indexOf("@media (max-width: 47.99rem)");
  const nextMedia = css.indexOf("@media", mobileStart + 1);
  assert.ok(mobileStart >= 0 && nextMedia > mobileStart);
  const mobile = css.slice(mobileStart, nextMedia);
  const outsideMobile = css.slice(0, mobileStart) + css.slice(nextMedia);
  const narrativeBase = css.match(/\.heroNarrative\s*\{([^}]*)\}/)?.[1];
  const pulseBase = css.match(/\.heroSpatialPulse\s*\{([^}]*)\}/)?.[1];
  assert.match(narrativeBase, /position:\s*relative/);
  assert.match(narrativeBase, /z-index:\s*2\s*;/);
  assert.match(pulseBase, /position:\s*relative/);
  const pulseLayer = Number(pulseBase.match(/z-index:\s*(\d+)/)?.[1]);
  assert.equal(pulseLayer, 3);
  const openSelector = /\.heroNarrative:has\(\.configuredSearchPanel:not\(\[hidden\]\)\)\s*\{([^}]*)\}/;
  const openOwner = mobile.match(openSelector);
  assert.ok(openOwner, "the open popup must promote its actual narrative ancestor within the mobile breakpoint");
  assert.match(openOwner[1], /^\s*z-index:\s*4;\s*$/, "only the minimum layer promotion is permitted");
  assert.ok(Number(openOwner[1].match(/z-index:\s*(\d+)/)[1]) > pulseLayer);
  assert.doesNotMatch(outsideMobile, openSelector, "desktop must not receive the mobile open-state override");
  for (const rule of mobile.matchAll(/\.heroNarrative\s*\{([^}]*)\}/g)) {
    assert.doesNotMatch(rule[1], /z-index/, "closed mobile narrative must retain the default layer2");
  }
  assert.deepEqual(
    [...outsideMobile.matchAll(/\.heroNarrative\s*\{[^}]*z-index:\s*(\d+)/g)].map((match) => Number(match[1])),
    [2],
    "the original default layer must remain the only unconditional narrative layer",
  );
});

test("short-height Homepage search opens upward without changing generic popup or target contracts", () => {
  // The preceding AST regression proves this is the actual owner of both search branches.
  // Native full-panel/header fit remains a separate real-viewport acceptance gate.
  const component = readFileSync("src/components/research-dashboard/configured-research-search.tsx", "utf8");
  assert.match(component, /className=\{styles\.configuredSearch\}/);
  assert.match(component, /data-configured-search-popup\s+hidden=\{!interaction\.open\}\s+className=\{styles\.configuredSearchPanel\}/);
  const css = readFileSync("src/components/homepage-jawad/jawad-homepage.module.css", "utf8");
  const shortMedia = "@media (max-width: 47.99rem) and (max-height: 30rem)";
  assert.equal(css.split(shortMedia).length - 1, 1, "reuse the existing single short-height breakpoint");
  const shortStart = css.indexOf(shortMedia);
  const nextMedia = css.indexOf("@media", shortStart + shortMedia.length);
  assert.ok(shortStart >= 0 && nextMedia > shortStart);
  const short = css.slice(shortStart, nextMedia);
  const outsideShort = css.slice(0, shortStart) + css.slice(nextMedia);
  const owner = css.match(/\.configuredSearch\s*\{([^}]*)\}/)?.[1];
  const panel = css.match(/\.configuredSearchPanel\s*\{([^}]*)\}/)?.[1];
  const option = css.match(/\.configuredSearchResult\s*\{([^}]*)\}/)?.[1];
  assert.match(owner, /position:\s*relative;/);
  assert.match(panel, /position:\s*absolute;/);
  assert.match(panel, /top:\s*calc\(100% \+ 0\.45rem\);/);
  assert.doesNotMatch(panel, /bottom\s*:/, "generic popup keeps its original downward placement");
  assert.match(panel, /max-height:\s*min\(22rem, 45vh\);/);
  assert.match(panel, /overflow-y:\s*auto;/);
  assert.match(option, /min-height:\s*44px;/);
  const scopedSelector = /\.heroNarrative\s+\.configuredSearchPanel:not\(\[hidden\]\)\s*\{([^}]*)\}/;
  const upward = short.match(scopedSelector);
  assert.ok(upward, "only the open actual Homepage popup gets the short-height upward fallback");
  assert.match(upward[1], /^\s*top:\s*auto;\s*bottom:\s*calc\(100% \+ 0\.45rem\);\s*$/,
    "only vertical anchors change; preserve existing gap, size, scroll, layer and material");
  assert.doesNotMatch(outsideShort, scopedSelector, "full-height and desktop must keep their original placement");
  assert.equal([...short.matchAll(/\.configuredSearchPanel/g)].length, 1,
    "no generic, closed-state or second popup override in the short-height block");
});
