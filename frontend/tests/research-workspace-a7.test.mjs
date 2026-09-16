import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(path, "utf8");
const standaloneModules = new Map();

function loadStandaloneTs(path) {
  if (standaloneModules.has(path)) return standaloneModules.get(path);
  assert.equal(existsSync(path), true, `${path} must exist`);
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  standaloneModules.set(path, loaded.exports);
  const localRequire = (specifier) => specifier === "@/lib/research-dashboard/homepage-locale"
    ? loadStandaloneTs("src/lib/research-dashboard/homepage-locale.ts")
    : specifier === "../research-evidence/price-presentation"
      ? loadStandaloneTs("src/lib/research-evidence/price-presentation.ts")
      : specifier === "./navigation"
        ? { STOCK_WORKSPACE_SEARCH_INPUT_ID: "workspace-configured-search-input", STOCK_WORKSPACE_SEARCH_TARGET_ID: "workspace-configured-search" }
    : require(specifier);
  Function("exports", "module", "require", output)(loaded.exports, loaded, localRequire);
  standaloneModules.set(path, loaded.exports);
  return loaded.exports;
}

const paths = {
  presentation: "src/lib/research-dashboard/workspace-presentation.ts",
  context: "src/components/research-workspace/context-visualization.tsx",
  contextStyles: "src/components/research-workspace/context-visualization.module.css",
  evidenceList: "src/components/research-workspace/evidence-list.tsx",
  evidenceStyles: "src/components/research-workspace/evidence-list.module.css",
  retiredGraph: "src/components/research-workspace/evidence-graph.tsx",
  retiredGraphStyles: "src/components/research-workspace/evidence-graph.module.css",
  dashboard: "src/components/research-dashboard/stock-research-dashboard.tsx",
  locale: "src/components/research-workspace/workspace-locale.ts",
  browserRunner: "tests/browser-support/capture_research_workspace_a7.py",
};

function contextWorkspace(overrides = {}) {
  return {
    research_date: "2026-08-10",
    theme: { display_name: "Artificial Intelligence" },
    theme_context: {
      date: "2026-08-10",
      index_availability: "AVAILABLE",
      index_history: [
        { date: "2026-08-01", value: 90, change_pct: null },
        { date: "2026-08-10", value: 105, change_pct: 1.2 },
      ],
      strength_score: 62,
      strength_availability: "AVAILABLE",
      strength_components: [{ availability: "AVAILABLE", calculation_state: "OBSERVED" }],
      evidence_quality: "FULL",
    },
    market_context: {
      date: "2026-08-10",
      availability: "AVAILABLE",
      weighted_change_pct: 0.45,
      status: "GREEN",
      evidence_quality: "FULL",
    },
    ...overrides,
  };
}

function evidenceWorkspace(overrides = {}) {
  const base = {
    research_date: "2026-08-10",
    provenance: [
      { id: "source-a", source_name: "Price record", logical_resource: "stock_daily", fields: ["ohlcv", "change_pct"], source_date: "2026-08-10", availability: "AVAILABLE", observed_source: "stock_daily", observed_source_availability: "AVAILABLE" },
      { id: "source-b", source_name: "Theme record", logical_resource: "theme_index", fields: ["index_value", "change_pct"], source_date: "2026-08-10", availability: "AVAILABLE", observed_source: "theme_index", observed_source_availability: "AVAILABLE" },
      { id: "source-c", source_name: "Missing score record", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], source_date: null, availability: "UNAVAILABLE", observed_source: null, observed_source_availability: "UNAVAILABLE" },
      { id: "source-score", source_name: "Score record", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], source_date: "2026-08-10", availability: "AVAILABLE", observed_source: "stock_scores", observed_source_availability: "AVAILABLE" },
      { id: "source-rank", source_name: "Ranking record", logical_resource: "stock_scores", fields: ["rank", "universe_size", "final_score", "rating"], source_date: "2026-08-10", availability: "AVAILABLE", observed_source: "stock_scores", observed_source_availability: "AVAILABLE" },
      { id: "source-market", source_name: "Market record", logical_resource: "market_status", fields: ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"], source_date: "2026-08-10", availability: "AVAILABLE", observed_source: "market_status", observed_source_availability: "AVAILABLE" },
    ],
    selected_company: {
      evidence_summary: [
        { id: "rank", category: "CONTEXT", text: "Rank 1/91, rating AAA, persisted score 59.014.", source_refs: ["source-rank"] },
        { id: "factor", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548.", source_refs: ["source-score", "source-a", "source-b"] },
        { id: "theme-direct", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b"] },
        { id: "context", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["source-market", "source-b"] },
        { id: "gap", category: "DATA_GAP", text: "Unavailable factors: valuation; neutral fallback values only explain the persisted score.", source_refs: ["source-c"] },
        { id: "constraint", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["source-a", "source-score"] },
        { id: "sixth", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["source-market", "source-b"] },
      ],
    },
  };
  return { ...base, ...overrides };
}

function rawAuditInput(input) {
  const metric = { expected: 1, observed: 1, status: "COMPLETE", source_date: "2026-08-10" };
  return {
    schema_version: "research-evidence-v2",
    methodology_version: "method-v1",
    methodology_fingerprint: "fingerprint",
    pipeline_version: "pipeline-v1",
    pipeline_version_availability: "AVAILABLE",
    request: {
      requested_date: "2026-08-10",
      requested_code: "002049",
      date_resolution: "EXACT",
      code_resolution: "EXACT",
    },
    coverage: {
      stock_rows: metric,
      score_rows: metric,
      market_indices: metric,
      theme_index: metric,
    },
    selected_company: {
      evidence_summary: input.selected_company.evidence_summary,
      price: null,
      score: {
        factors: [{
          id: "correlation",
          label: "Correlation",
          stored_score: 36.548,
          effective_score: 36.548,
          display_score: 36.548,
          weight: 1,
          contribution: 36.548,
          availability: "AVAILABLE",
          calculation_state: "OBSERVED",
          fallback_applied: false,
          fallback_value: null,
          fallback_reason: null,
          method: "recorded",
          inputs: [{ name: "close", value: 12, unit: "price", source_date: "2026-08-10", availability: "AVAILABLE" }],
          source_refs: ["source-score", "source-a", "source-b"],
        }],
      },
    },
  };
}

test("F4 Context reader exposes only one truthful trajectory interpretation while audit retains exact facts", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const projected = presentation.projectWorkspaceContextInterpretation(contextWorkspace());
  assert.deepEqual(projected, {
    state: "partial",
    themeName: "Artificial Intelligence",
    direction: "rising",
  });
  const partial = presentation.projectWorkspaceContextInterpretation(contextWorkspace({ market_context: null }));
  assert.equal(partial.state, "partial");
  assert.equal(partial.direction, "rising");
  assert.doesNotMatch(JSON.stringify(partial), /pointCount|first|latest|market|status|limitation|90|105|0\.45/);
  const unavailable = presentation.projectWorkspaceContextInterpretation(contextWorkspace({
    theme_context: { ...contextWorkspace().theme_context, index_availability: "UNAVAILABLE", index_history: [] },
  }));
  assert.equal(unavailable.state, "unavailable");
  assert.equal(unavailable.direction, null);
  assert.doesNotMatch(JSON.stringify(projected), /opportunity|fund.?flow|capital.?flow|bullish|bearish|score|rank/i);
  const audit = presentation.projectWorkspaceContext(contextWorkspace());
  assert.deepEqual(audit.points.map(({ date, value }) => ({ date, value })), [
    { date: "2026-08-01", value: 90 },
    { date: "2026-08-10", value: 105 },
  ]);
  assert.equal(audit.market.status, "GREEN");
  assert.equal(audit.market.weightedChangePct, 0.45);
});

test("V3 context preserves valid partial history without synthesis", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const makeHistory = (count) => Array.from({ length: count }, (_, index) => ({
    date: new Date(Date.UTC(2026, 7, 10 - count + index + 1)).toISOString().slice(0, 10),
    value: 80 + index,
    change_pct: index === count - 1 ? 0.2 : null,
  }));
  for (const count of [2, 59]) {
    const history = makeHistory(count);
    const view = presentation.projectWorkspaceContext(contextWorkspace({
      theme_context: { ...contextWorkspace().theme_context, index_history: history },
    }));
    assert.equal(view.state, "partial");
    assert.ok(view.limitations.includes("THEME_HISTORY_PARTIAL"));
    assert.deepEqual(view.points, history);
  }
  const sixty = Array.from({ length: 60 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 5, 12 + index)).toISOString().slice(0, 10);
    return { date, value: 50 + index, change_pct: null };
  });
  const complete = presentation.projectWorkspaceContext(contextWorkspace({
    theme_context: { ...contextWorkspace().theme_context, index_history: sixty },
  }));
  assert.equal(complete.limitations.includes("THEME_HISTORY_PARTIAL"), false);
  const malformed = presentation.projectWorkspaceContext(contextWorkspace({
    theme_context: { ...contextWorkspace().theme_context, index_history: [
      { date: "2026-08-10", value: 1, change_pct: null },
      { date: "2026-08-10", value: 2, change_pct: null },
    ] },
  }));
  assert.equal(malformed.state, "unavailable");
});

test("V3 supporting evidence excludes gaps before applying the five item cap", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const base = evidenceWorkspace();
  const view = presentation.projectWorkspaceEvidenceList(base);
  assert.equal(view.items.some((item) => item.semantic === "dataGap" || item.state === "limited"), false);
  assert.ok(view.items.some((item) => item.id === "sixth"));
  const gaps = presentation.projectWorkspaceEvidenceList({
    ...base,
    selected_company: { evidence_summary: base.selected_company.evidence_summary.filter((item) => item.id === "gap") },
  });
  assert.equal(gaps.items.length, 0);
  assert.equal(gaps.state, "unavailable");
  assert.ok(base.selected_company.evidence_summary.some((item) => item.id === "gap" && item.source_refs.length > 0));
});

test("V3 context interpretation requires two exact points before deriving direction", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const one = presentation.projectWorkspaceContextInterpretation(contextWorkspace({
    theme_context: { ...contextWorkspace().theme_context, index_history: [
      { date: "2026-08-10", value: 105, change_pct: 1.2 },
    ] },
  }));
  assert.deepEqual(one, { state: "partial", themeName: "Artificial Intelligence", direction: null });
  for (const [values, direction] of [[[90, 105], "rising"], [[105, 90], "falling"], [[90, 90], "stable"]]) {
    const view = presentation.projectWorkspaceContextInterpretation(contextWorkspace({
      theme_context: { ...contextWorkspace().theme_context, index_history: [
        { date: "2026-08-01", value: values[0], change_pct: null },
        { date: "2026-08-10", value: values[1], change_pct: null },
      ] },
    }));
    assert.equal(view.direction, direction);
  }
});

test("A7 evidence list preserves bounded backend truth and resolves source dates without inference", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const input = evidenceWorkspace();
  const before = structuredClone(input);
  const view = presentation.projectWorkspaceEvidenceList(input);
  assert.deepEqual(input, before);
  assert.equal(view.items.length, 4);
  assert.deepEqual(view.items.map((item) => item.id), ["theme-direct", "context", "constraint", "sixth"]);
  assert.equal(view.omittedEvidenceCount, 3);
  assert.equal(view.unprojectableEvidenceCount, 2);
  assert.equal(view.items.some((item) => item.id === "rank"), false);
  assert.equal(view.items[0].detail, "Theme index changed 1.20% on 2026-08-10.");
  assert.equal(view.items[0].category, "SUPPORT");
  assert.equal(view.items[0].state, "support");
  assert.equal(view.items[0].dateState, "single");
  assert.deepEqual(view.items[0].dates, ["2026-08-10"]);
  assert.deepEqual(view.items[0].sources, [
    { id: "source-b", name: "Theme record", date: "2026-08-10", availability: "AVAILABLE" },
  ]);
  assert.equal(view.items[0].sourceClass, "themeHistory");
  assert.equal(view.items[1].dateState, "single");
  assert.deepEqual(view.items[1].dates, ["2026-08-10"]);
  assert.deepEqual(view.integrity, {
    duplicateEvidenceIdCount: 0,
    duplicateProvenanceIdCount: 0,
    repeatedSourceRefCount: 0,
  });
  assert.doesNotMatch(JSON.stringify(view.items.map((item) => ({ ...item, detail: undefined }))), /fund.?flow|capital.?flow|direction|bullish|bearish/i);
});

test("F4 reader Evidence excludes factor contribution while closed audit truth remains exact", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const rawPresentation = loadStandaloneTs("src/lib/research-dashboard/stock-presentation.ts");
  const input = evidenceWorkspace();
  const rawFactor = input.selected_company.evidence_summary.find((item) => item.id === "factor");
  const view = presentation.projectWorkspaceEvidenceList(input);
  const raw = rawPresentation.projectRawEvidenceAudit(rawAuditInput(input));
  assert.equal(rawFactor.text, "Largest available contribution: Correlation 36.548.");
  assert.deepEqual(raw.factorAudit[0], {
    id: "correlation",
    label: "Correlation",
    storedScore: 36.548,
    effectiveScore: 36.548,
    displayScore: 36.548,
    weight: 1,
    contribution: 36.548,
    availability: "AVAILABLE",
    calculationState: "OBSERVED",
    fallbackApplied: false,
    fallbackValue: null,
    fallbackReason: null,
    method: "recorded",
    inputs: [{ name: "close", value: 12, unit: "price", sourceDate: "2026-08-10", availability: "AVAILABLE" }],
    sourceRefs: ["source-score", "source-a", "source-b"],
  });
  assert.deepEqual(raw.evidenceSummary.find((item) => item.id === "factor"), {
    id: "factor",
    category: "SUPPORT",
    text: "Largest available contribution: Correlation 36.548.",
    sourceRefs: ["source-score", "source-a", "source-b"],
  });
  assert.equal(view.items.some((item) => item.id === "factor"), false);
  assert.doesNotMatch(
    JSON.stringify(view.items.map(({ readerFact, category, state }) => ({ readerFact, category, state }))),
    /factor|contribution|correlation|concept.?overlap|status.?code/i,
  );
});

test("A7 evidence list fails support closed for ambiguous unresolved repeated unavailable and neutral sources", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const base = evidenceWorkspace();
  const projectSupport = (item, provenance = base.provenance) => presentation.projectWorkspaceEvidenceList({
    ...base,
    provenance,
    selected_company: { evidence_summary: [item] },
  });
  for (const view of [
    projectSupport({ id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b", "unknown"] }),
    projectSupport({ id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b", "source-b"] }),
    projectSupport({ id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10. Neutral fallback.", source_refs: ["source-b"] }),
    projectSupport({ id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-c"] }),
    projectSupport(
      { id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b"] },
      [...base.provenance, { ...base.provenance.find((source) => source.id === "source-b") }],
    ),
  ]) {
    assert.notEqual(view.state, "available");
    assert.equal(view.items.length, 0);
  }
  const duplicateEvidence = presentation.projectWorkspaceEvidenceList({
    ...base,
    selected_company: { evidence_summary: [
      { id: "same", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b"] },
      { id: "same", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b"] },
    ] },
  });
  assert.equal(duplicateEvidence.integrity.duplicateEvidenceIdCount, 1);
  assert.equal(duplicateEvidence.items.length, 0);
  const invalidDate = projectSupport(
    { id: "support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["source-b"] },
    base.provenance.map((source) => source.id === "source-b" ? { ...source, source_date: "2026-99-99" } : source),
  );
  assert.equal(invalidDate.items.length, 0);
});

test("A7 evidence list reveal is finite staggered once and Reduced Motion is final", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  assert.deepEqual(presentation.resolveEvidenceListRevealFrame(0, 3, false), {
    state: "initial", progress: 0, itemProgress: [0, 0, 0],
  });
  const middle = presentation.resolveEvidenceListRevealFrame(0.5, 3, false);
  assert.equal(middle.state, "revealing");
  assert.ok(middle.itemProgress[0] > middle.itemProgress[1]);
  assert.ok(middle.itemProgress[1] > middle.itemProgress[2]);
  assert.deepEqual(presentation.resolveEvidenceListRevealFrame(0, 3, true), {
    state: "final", progress: 1, itemProgress: [1, 1, 1],
  });
});

test("V3 second screen owns one accessible Theme Strength chart without primary audit chrome", () => {
  const context = read(paths.context);
  const sharedChart = read("src/components/research-visualizations/theme-strength-chart.tsx");
  const css = read(paths.contextStyles);
  assert.equal((context.match(/<svg/g) ?? []).length, 0);
  assert.match(context, /data-context-interpretation/);
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  assert.match(locale, /trendTitle:\s*"所属主题近期走势"/);
  assert.match(locale, /trendTitle:\s*"Recent theme trend"/);
  assert.match(context, /60日强度/);
  assert.match(context, /60-day strength/);
  assert.match(context, /projectWorkspaceContextInterpretation/);
  assert.match(context, /ThemeStrengthChart/);
  assert.match(context, /data-theme-strength-point-date/);
  assert.match(context, /data-theme-strength-point-value/);
  assert.match(sharedChart, /keydown/);
  assert.match(sharedChart, /ArrowLeft/);
  assert.match(sharedChart, /setCrosshairPosition/);
  assert.match(sharedChart, /mouseleave/);
  assert.doesNotMatch(context, /exactRecords|data-context-exact-audit|themeEvidenceQuality|marketEvidenceQuality|limitations/);
  const dashboard = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const themeScreen = dashboard.slice(dashboard.indexOf('data-secondary-screen="theme"'), dashboard.indexOf('data-secondary-screen="evidence"'));
  assert.doesNotMatch(themeScreen, /HistoricalRecord|marketContext\.status|border-l-2|data-context-audit/);
  assert.doesNotMatch(css, /\.composition\s*\{[^}]*grid-template-columns:[^;]*repeat\(/);
  assert.match(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)[\s\S]*\.interpretation[\s\S]*background:\s*var\(--ta-canvas\)[\s\S]*backdrop-filter:\s*none/);
  const chartCss = read("src/components/research-visualizations/theme-strength-chart.module.css");
  assert.match(chartCss, /@media\s*\(prefers-reduced-transparency:\s*reduce\)[\s\S]*\.tooltip[\s\S]*background:\s*var\(--ta-canvas\)[\s\S]*backdrop-filter:\s*none/);
  assert.ok(chartCss.lastIndexOf("@media (prefers-reduced-transparency: reduce)") > chartCss.indexOf(".tooltip {"), "reduced-transparency tooltip override must follow the base tooltip rule");
  assert.doesNotMatch(css, /\.auditSummary\s*\{/);
});

test("V3 T4 keeps historical same-date context in deep audit and isolates the aligned theme viewport", () => {
  const dashboard = readFileSync(new URL("../src/components/research-dashboard/stock-research-dashboard.tsx", import.meta.url), "utf8");
  const contextCss = readFileSync(new URL("../src/components/research-workspace/context-visualization.module.css", import.meta.url), "utf8");
  assert.doesNotMatch(dashboard, /data-historical-context-audit|<RawEvidenceMethodology|<HistoricalContextAudit/);
  assert.match(dashboard, /projectHistoricalTimelinePresentation\(workspace, snapshot\.eventRecords, snapshot\.date, locale\)/);
  assert.match(dashboard, /selectedDate=\{snapshot\.date\}/);
  assert.match(contextCss, /\.figure\s*\{[^}]*min-height:\s*100svh/);
  assert.match(contextCss, /scroll-margin-top:\s*0/);
});

test("V3 replaces audit disclosures with concise real-or-empty evidence presentation", () => {
  assert.equal(existsSync(paths.evidenceList), true);
  assert.equal(existsSync(paths.evidenceStyles), true);
  assert.equal(existsSync(paths.retiredGraph), false);
  assert.equal(existsSync(paths.retiredGraphStyles), false);
  const list = read(paths.evidenceList);
  const css = read(paths.evidenceStyles);
  const dashboard = read(paths.dashboard);
  assert.match(list, /projectWorkspaceEvidenceList/);
  assert.match(list, /data-data-state=/);
  assert.match(list, /formatEvidenceReaderFact\(item\.readerFact, locale\)/);
  assert.doesNotMatch(list, /<details|<summary|item\.sources\.map|source_refs|sourceRefs|href="#raw-evidence"/);
  assert.match(list, /new IntersectionObserver/);
  assert.match(list, /observer\.disconnect\(\)/);
  assert.match(list, /resolveEvidenceListRevealFrame/);
  assert.doesNotMatch(list, /<svg|connector|node|edge|aria-pressed|selectedId|setSelected|network/i);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(dashboard, /<EvidenceList|data-secondary-supporting-evidence/);
  assert.match(dashboard, /<SecondaryRelationship/);
  assert.doesNotMatch(dashboard, /EvidenceGraph|evidence-graph/);
});

test("A7 EvidenceList has a deterministic no-flash first frame and Reduced Motion is immediately usable", () => {
  const list = read(paths.evidenceList);
  const css = read(paths.evidenceStyles);
  assert.match(list, /data-evidence-list-reveal-state=\{reducedMotion \? "final" : "initial"\}/);
  assert.match(css, /data-evidence-list-reveal-state="initial"[\s\S]*\.list\s*>\s*li[\s\S]*opacity:\s*0[\s\S]*transform:\s*translate3d\(0,\s*12px,\s*0\)[\s\S]*visibility:\s*hidden[\s\S]*pointer-events:\s*none/);
  assert.match(css, /data-evidence-list-reveal-state="revealing"[\s\S]*\.list\s*>\s*li[\s\S]*visibility:\s*visible[\s\S]*pointer-events:\s*auto/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*data-evidence-list-reveal-state[\s\S]*\.list\s*>\s*li[\s\S]*opacity:\s*1\s*!important[\s\S]*transform:\s*none\s*!important[\s\S]*visibility:\s*visible[\s\S]*pointer-events:\s*auto/);
});

test("A7 owns a current browser runner for Context and native EvidenceList without rewriting legacy artifacts", () => {
  assert.equal(existsSync(paths.browserRunner), true);
  const runner = read(paths.browserRunner);
  for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) {
    assert.match(runner, new RegExp(`${width},\\s*${height}`));
  }
  assert.match(runner, /data-context-visualization-owner/);
  assert.match(runner, /data-context-interpretation/);
  assert.match(runner, /dataset\.contextRevealState/);
  assert.match(runner, /page\.locator\(EVIDENCE\)\.scroll_into_view_if_needed\(\)/);
  assert.match(runner, /data-evidence-list-owner/);
  assert.match(runner, /dataset\.evidenceListRevealState/);
  assert.match(runner, /summaries=page\.locator/);
  assert.match(runner, /details=page\.locator/);
  assert.match(runner, /reduced_motion="reduce" if reduced else "no-preference"/);
  assert.match(runner, /evidenceBefore[\s\S]*evidenceFinal[\s\S]*reentry/);
  assert.match(runner, /consoleErrors/);
  assert.match(runner, /pageErrors/);
  assert.match(runner, /scrollWidth/);
  assert.match(runner, /graphSelectors:document\.querySelectorAll\('\[data-evidence-graph-owner\],\[data-evidence-node\],\[data-evidence-edge\]'\)\.length/);
  assert.doesNotMatch(runner, /nodeProgress|edgeProgress|selectedEvidence/i);
});

test("A7 copy localizes context interpretation evidence state dates sources and bounded overflow", () => {
  const locale = loadStandaloneTs(paths.locale);
  for (const language of ["zh", "en"]) {
    const copy = locale.getWorkspaceCopy(language);
    assert.ok(copy.contextVisualization.interpretation);
    assert.ok(copy.contextVisualization.interpretationUnavailable);
    assert.equal(copy.evidenceList.evidence, language === "zh" ? "支持证据" : "Supporting evidence");
    assert.ok(copy.evidenceList.dateSingle);
    assert.ok(copy.evidenceList.dateMultiple);
    assert.ok(copy.evidenceList.dateUnavailable);
    assert.ok(copy.evidenceList.sources);
    assert.ok(copy.evidenceList.previewOverflow);
    assert.ok(copy.evidenceList.rawEvidence);
  }
});
