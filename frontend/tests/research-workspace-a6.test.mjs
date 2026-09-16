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
    : specifier === "./navigation"
      ? { STOCK_WORKSPACE_SEARCH_INPUT_ID: "workspace-configured-search-input", STOCK_WORKSPACE_SEARCH_TARGET_ID: "workspace-configured-search" }
      : specifier === "../research-evidence/price-presentation"
        ? { projectPriceMarketStructure: () => ({}) }
        : require(specifier);
  Function("exports", "module", "require", output)(loaded.exports, loaded, localRequire);
  standaloneModules.set(path, loaded.exports);
  return loaded.exports;
}

const paths = {
  shell: "src/components/research-workspace/workspace-shell.tsx",
  styles: "src/components/research-workspace/workspace.module.css",
  navigation: "src/components/research-workspace/workspace-navigation.tsx",
  entrance: "src/components/research-workspace/workspace-entrance.tsx",
  presentation: "src/lib/research-dashboard/workspace-presentation.ts",
  company: "src/components/research-dashboard/company-header.tsx",
  snapshot: "src/components/research-dashboard/snapshot-context.tsx",
  dashboard: "src/components/research-dashboard/stock-research-dashboard.tsx",
  globalNav: "src/components/nav.tsx",
  analysis: "src/components/research-dashboard/research-explanation.tsx",
  historical: "src/components/research-dashboard/historical-inspection-summary.tsx",
  linked: "src/components/research-dashboard/linked-inspection-panel.tsx",
  chart: "src/components/research-dashboard/interactive-price-activity.tsx",
  hook: "src/hooks/use-linked-inspection.ts",
  inspection: "src/lib/research-dashboard/inspection.ts",
  stockPresentation: "src/lib/research-dashboard/stock-presentation.ts",
  locale: "src/components/research-workspace/workspace-locale.ts",
};

test("V3 first screen is chart-first, Chinese-primary, and owns truthful four-part analysis", () => {
  const dashboard = read(paths.dashboard);
  const company = read(paths.company);
  const navigation = read(paths.navigation);
  const analysis = read(paths.analysis);
  const locale = read(paths.locale);
  const presentation = loadStandaloneTs(paths.stockPresentation);

  assert.match(dashboard, /data-secondary-screen="opening"/);
  const opening = dashboard.slice(dashboard.indexOf("<WorkspaceOpening"), dashboard.indexOf("</WorkspaceOpening>"));
  assert.match(opening, /<WorkspacePrimaryChart[\s\S]*<CompanyHeader/);
  assert.equal((navigation.match(/data-secondary-back/g) ?? []).length, 1);
  assert.doesNotMatch(`${company}\n${opening}`, /研究工作区|当前快照|固定检视日期|价格与交易活动|Current snapshot|Pinned inspection date|Price and trading activity/);
  for (const field of ["open", "high", "low", "close", "volume", "amount", "changePct"]) assert.match(opening, new RegExp(field));
  assert.equal(typeof presentation.formatWorkspaceAmount, "function");
  assert.equal(presentation.formatWorkspaceAmount(123456789, "zh"), "1.23亿人民币");
  assert.equal(presentation.formatWorkspaceAmount(123456789, "en"), "123.46M CNY");
  assert.equal((analysis.match(/data-analysis-kind=/g) ?? []).length, 4);
  for (const kind of ["fund-flow", "position", "catalyst", "watch"]) assert.match(analysis, new RegExp(`data-analysis-kind=[{\"']${kind}`));
  for (const copy of ["待接入资金流数据", "待接入位置判断", "待接入新闻与事件催化", "Fund-flow data not connected", "Position intelligence not connected", "News and catalyst data not connected"]) assert.match(locale, new RegExp(copy));
  assert.doesNotMatch(analysis, /themeDelta|marketDelta|主题涨跌|市场涨跌/);
});

const metric = (status) => ({ expected: 1, observed: status === "UNAVAILABLE" ? 0 : 1, status, source_date: "2026-08-10" });
const coverage = (...statuses) => ({
  stock_rows: metric(statuses[0]),
  score_rows: metric(statuses[1]),
  market_indices: metric(statuses[2]),
  theme_index: metric(statuses[3]),
});

test("A6 compact research context fails coverage closed and never projects evaluation or audit fields", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const base = {
    research_state: "COMPLETE",
    coverage: coverage("COMPLETE", "COMPLETE", "COMPLETE", "COMPLETE"),
    theme: { display_name: "Artificial Intelligence" },
    selected_company: { subject: { code: "002049", name: "Focus Optical" }, score: { final_score: 99, rank: 1 } },
    methodology_fingerprint: "audit-secret",
  };
  assert.deepEqual(presentation.projectWorkspaceResearchContext(base), {
    companyName: "Focus Optical",
    code: "002049",
    theme: "Artificial Intelligence",
    coverageState: "complete",
    researchState: "COMPLETE",
  });
  assert.equal(presentation.projectWorkspaceResearchContext({ ...base, coverage: coverage("COMPLETE", "INCOMPLETE", "COMPLETE", "COMPLETE") }).coverageState, "partial");
  assert.equal(presentation.projectWorkspaceResearchContext({ ...base, coverage: coverage("INCOMPLETE", "UNAVAILABLE", "COMPLETE", "COMPLETE") }).coverageState, "unavailable");
  assert.equal(presentation.projectWorkspaceResearchContext({ ...base, coverage: coverage("COMPLETE", "COMPLETE", "COMPLETE", "UNAVAILABLE") }).coverageState, "unavailable");
  for (const malformedCoverage of [
    undefined,
    null,
    {},
    { stock_rows: metric("COMPLETE") },
    { ...coverage("COMPLETE", "COMPLETE", "COMPLETE", "COMPLETE"), stock_rows: {} },
    { ...coverage("COMPLETE", "COMPLETE", "COMPLETE", "COMPLETE"), score_rows: { status: "UNKNOWN" } },
    { ...coverage("COMPLETE", "COMPLETE", "COMPLETE", "COMPLETE"), theme_index: "COMPLETE" },
  ]) {
    assert.equal(
      presentation.projectWorkspaceResearchContext({ ...base, coverage: malformedCoverage }).coverageState,
      "unavailable",
    );
  }
  assert.doesNotMatch(JSON.stringify(presentation.projectWorkspaceResearchContext(base)), /score|rank|audit|fingerprint|recommend/i);
});

test("V3 analysis trigger preserves historical context while copy exposes the four approved capability slots", () => {
  const locale = loadStandaloneTs("src/components/research-workspace/workspace-locale.ts");
  const shell = read(paths.shell);
  const dashboard = read(paths.dashboard);
  assert.equal(locale.getWorkspaceAnalysisTrigger("zh", "CURRENT_SNAPSHOT", "2026-08-10"), "机会分析");
  assert.equal(locale.getWorkspaceAnalysisTrigger("en", "CURRENT_SNAPSHOT", "2026-08-10"), "Opportunity Analysis");
  assert.deepEqual(locale.getWorkspaceCopy("zh").aiAnalysis, {
    title: "机会分析",
    fundFlow: "资金关注",
    fundFlowPending: "待接入资金流数据",
    position: "当前位置",
    positionPending: "待接入位置判断",
    catalyst: "新闻 / 事件催化",
    catalystPending: "待接入新闻与事件催化",
    watch: "观察条件",
  });
  assert.deepEqual(locale.getWorkspaceCopy("en").aiAnalysis, {
    title: "Opportunity Analysis",
    fundFlow: "Capital attention",
    fundFlowPending: "Fund-flow data not connected",
    position: "Current position",
    positionPending: "Position intelligence not connected",
    catalyst: "News / event catalysts",
    catalystPending: "News and catalyst data not connected",
    watch: "Watch conditions",
  });
  assert.equal(locale.getWorkspaceAnalysisTrigger("zh", "HISTORICAL_INSPECTION", "2026-08-09"), "历史检视 · 2026-08-09 · 仅展示价格");
  assert.equal(locale.getWorkspaceAnalysisTrigger("en", "HISTORICAL_INSPECTION", "2026-08-09"), "Historical inspection · 2026-08-09 · Price only");
  assert.match(shell, /getWorkspaceAnalysisTrigger\(resolvedLocale, inspectionMode, inspectionDate\)/);
  assert.match(shell, /data-analysis-trigger-summary/);
  assert.match(dashboard, /<WorkspaceAnalysis[\s\S]*inspectionMode=\{snapshot\.mode\}[\s\S]*inspectionDate=\{snapshot\.date\}/);
});

test("V3 keeps one Back path and configured Search while moving identity into the K-line surface", () => {
  const shell = read(paths.shell);
  const company = read(paths.company);
  const navigation = read(paths.navigation);
  const dashboard = read(paths.dashboard);
  const opening = dashboard.slice(dashboard.indexOf("<WorkspaceOpening"), dashboard.indexOf("</WorkspaceOpening>"));

  assert.doesNotMatch(shell, /data-research-context-row|data-workspace-identity-bar/);
  assert.equal((navigation.match(/data-secondary-back/g) ?? []).length, 1);
  assert.equal((navigation.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.match(opening, /<WorkspacePrimaryChart[\s\S]*<CompanyHeader/);
  assert.match(company, /data-price-identity/);
  assert.doesNotMatch(`${company}\n${navigation}`, /final_score|\.rank|methodology_fingerprint|coverageState|buildStockWorkspaceNavigation/);
});

test("F4 stock locale switching preserves theme date inspect and hash", () => {
  const navigationApi = loadStandaloneTs("src/lib/research-dashboard/navigation.ts");
  assert.equal(
    navigationApi.buildStockWorkspaceLocaleHref(
      "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=2026-08-09#price-activity",
      "en",
    ),
    "/stocks/002049?theme=AI&date=2026-08-10&lang=en&inspect=2026-08-09#price-activity",
  );
  for (const malformed of [
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=bad#price-activity",
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=2026-08-11#price-activity",
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=2026-08-09&inspect=2026-08-08#price-activity",
  ]) {
    assert.throws(() => navigationApi.buildStockWorkspaceLocaleHref(malformed, "en"));
  }
});

test("F4 product route presentation suppresses only the stock visual global Header", () => {
  const localeApi = loadStandaloneTs("src/lib/research-dashboard/homepage-locale.ts");
  assert.equal(typeof localeApi.resolveProductHeaderPresentation, "function");
  assert.deepEqual(localeApi.resolveProductHeaderPresentation("/stocks/002049"), {
    visualHeader: "suppressed",
    documentLocaleSync: true,
  });
  for (const pathname of ["/", "/themes/AI/ranking", "/report"]) {
    assert.deepEqual(localeApi.resolveProductHeaderPresentation(pathname), {
      visualHeader: "visible",
      documentLocaleSync: true,
    });
  }
  assert.deepEqual(localeApi.resolveProductHeaderPresentation("/stocks/002049/extra"), {
    visualHeader: "visible",
    documentLocaleSync: true,
  });
  const globalNav = read(paths.globalNav);
  assert.match(globalNav, /resolveProductHeaderPresentation/);
  assert.match(globalNav, /useHomepageChromeLocale/);
  assert.ok(
    globalNav.indexOf("document.documentElement.lang = copy.htmlLang")
      < globalNav.indexOf('headerPresentation.visualHeader === "suppressed"'),
    "document locale synchronization must run before the Stock visual Header suppression return",
  );
});

test("V3 product header is navigation-only and the chart owns the subject heading", () => {
  const shell = read(paths.shell);
  const company = read(paths.company);
  const navigation = read(paths.navigation);
  const dashboard = read(paths.dashboard);

  assert.equal((shell.match(/data-stock-product-header/g) ?? []).length, 1);
  assert.equal((shell.match(/<header\b/g) ?? []).length, 1);
  assert.match(shell, /data-stock-product-header[\s\S]*data-workspace-navigation/);
  assert.doesNotMatch(shell, /data-workspace-identity-bar|identity:\s*ReactNode/);
  assert.equal((dashboard.match(/<WorkspaceShell\b/g) ?? []).length, 1);
  assert.equal((dashboard.match(/<CompanyHeader\b/g) ?? []).length, 1);
  assert.equal((dashboard.match(/<WorkspaceNavigation\b/g) ?? []).length, 1);
  assert.equal((navigation.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((navigation.match(/data-product-locale-control/g) ?? []).length, 1);
  assert.equal((navigation.match(/data-secondary-back/g) ?? []).length, 1);
  assert.match(company, /data-price-identity/);
  assert.doesNotMatch(company, /<header\b|研究工作区|Research Workspace|coverageState/);
  const heading = company.match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? "";
  assert.match(heading, /tabIndex=\{-1\}/);
  assert.doesNotMatch(heading, /outline-none/);

  const opening = dashboard.slice(dashboard.indexOf("<WorkspaceOpening"), dashboard.indexOf("</WorkspaceOpening>"));
  assert.ok(opening.indexOf("<WorkspacePrimaryChart") < opening.indexOf("<WorkspaceAnalysis"));
  assert.ok(opening.indexOf("<CompanyHeader") > opening.indexOf("<WorkspacePrimaryChart"));
});

test("P6 owns one chart-first Research Canvas with a reserved non-overlapping AI dock", () => {
  const shell = read(paths.shell);
  const dashboard = read(paths.dashboard);
  const styles = read(paths.styles);
  assert.equal((shell.match(/data-research-canvas/g) ?? []).length, 1);
  assert.equal((dashboard.match(/<WorkspacePrimaryChart\b/g) ?? []).length, 1);
  assert.equal((dashboard.match(/<WorkspaceAnalysis\b/g) ?? []).length, 1);
  assert.match(shell, /data-ai-intelligence-dock/);
  assert.match(styles, /\.opening\s*\{[\s\S]*display:\s*grid[\s\S]*grid-template-columns:\s*minmax\(0,\s*74fr\)\s+minmax\(19rem,\s*26fr\)/);
  assert.match(styles, /\.analysis\s*\{[\s\S]*position:\s*relative[\s\S]*width:\s*auto/);
  assert.doesNotMatch(styles, /\.analysis\s*\{[\s\S]{0,180}position:\s*absolute/);
  assert.match(styles, /\.primaryChart\s*\{[\s\S]*var\(--ta-glass-primary\)/);
  assert.match(styles, /\.analysis\s*\{[\s\S]*var\(--ta-glass-overlay\)/);
  assert.doesNotMatch(styles, /\.opening\s*\{[\s\S]*grid-template-columns:\s*repeat\(2/);
  const opening = dashboard.slice(dashboard.indexOf("<WorkspaceOpening"), dashboard.indexOf("</WorkspaceOpening>"));
  assert.ok(opening.indexOf("<WorkspacePrimaryChart") < opening.indexOf("<WorkspaceAnalysis"));
  assert.doesNotMatch(opening, /WorkspaceStatusRail|EngineScorePanel|score-decomposition|correlation|contribution|overlap/i);
});

test("V3 mobile analysis dock is accessible and keeps exactly four truthful capability topics", () => {
  const shell = read(paths.shell);
  const styles = read(paths.styles);
  const analysis = read(paths.analysis);
  assert.match(shell, /<button[\s\S]*aria-expanded=\{expanded\}[\s\S]*aria-controls=\{contentId\}/);
  assert.match(shell, /data-mobile-analysis-toggle/);
  assert.match(shell, /data-mobile-collapsed=\{!expanded \? "true" : "false"\}/);
  assert.match(styles, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\[data-mobile-collapsed="true"\][\s\S]*display:\s*none/);
  assert.equal((analysis.match(/data-analysis-kind=/g) ?? []).length, 4);
  for (const kind of ["fund-flow", "position", "catalyst", "watch"]) assert.match(analysis, new RegExp(`data-analysis-kind=[{\\"']${kind}`));
  assert.match(analysis, /fundFlowPending/);
  assert.match(analysis, /positionPending/);
  assert.match(analysis, /catalystPending/);
  assert.doesNotMatch(analysis, /BUY|SELL|target price|目标价|建议买入/i);
});

test("A6 chart chrome is compact and linked inspection remains exact-date and focus-restoring", async () => {
  const chart = read(paths.chart);
  const hook = read(paths.hook);
  const historical = read(paths.historical);
  const linked = read(paths.linked);
  const inspection = await import("../.test-build/research-dashboard-v2/research-dashboard/inspection.js");
  const dates = ["2026-08-08", "2026-08-09", "2026-08-10"];
  assert.equal(inspection.resolveInspectionDate("2026-08-10", "2026-08-09", dates), "2026-08-09");
  assert.equal(inspection.resolveInspectionDate("2026-08-10", "2026-08-07", dates), null);
  assert.equal(inspection.resolveInspectionDate("2026-08-10", "invalid", dates), null);
  const pinned = inspection.withInspectionDate("/stocks/002049?theme=AI&date=2026-08-10&lang=zh#price-activity", "2026-08-09");
  assert.equal(pinned, "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=2026-08-09#price-activity");
  assert.equal(inspection.withoutInspectionDate(pinned), "/stocks/002049?theme=AI&date=2026-08-10&lang=zh#price-activity");
  assert.match(chart, /data-chart-chrome/);
  assert.doesNotMatch(chart.slice(chart.indexOf("function PriceReadout"), chart.indexOf("export function InteractivePriceActivity")), /grid-cols-4|bg-\[#0b1726\]/);
  assert.match(hook, /window\.history\.pushState[\s\S]*withoutInspectionDate[\s\S]*data-price-chart-owner/);
  assert.match(hook, /useSearchParams\(\)[\s\S]*search\.get\("inspect"\)/);
  assert.match(historical, /price-only|仅展示价格|仅显示价格/i);
  assert.match(linked, /onClick=\{onReturn\}/);
});

test("V3 current view omits historical chrome while historical inspection owns one chart-native return", () => {
  const dashboard = read(paths.dashboard);
  const chart = read(paths.chart);
  assert.match(dashboard, /onReturnLatest=\{current \? undefined : returnToSnapshot\}/);
  assert.equal((chart.match(/data-pinned-inspection-date/g) ?? []).length, 1);
  assert.match(chart, /\{onReturnLatest && \([\s\S]*copy\.returnToSnapshot/);
  assert.match(chart, /onReturnLatest \? "selected" : "latest"/);
  assert.match(chart, /\(\) => onReturnLatest[\s\S]*pinnedMarker[\s\S]*:\s*null/);
});

test("V3 opening sequences chart-owned identity to Kline to Volume to dock", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const entrance = read(paths.entrance);
  const chart = read(paths.chart);
  assert.ok(presentation.WORKSPACE_ENTRANCE_DURATION_MS >= 800 && presentation.WORKSPACE_ENTRANCE_DURATION_MS <= 1300);
  const frame = presentation.resolveWorkspaceEntranceFrame(0.65, false);
  assert.deepEqual(Object.keys(frame), ["progress", "state", "identityProgress", "klineProgress", "volumeProgress", "dockProgress"]);
  assert.equal(presentation.resolveWorkspaceEntranceFrame(0, true).state, "final");
  assert.match(entrance, /querySelector<HTMLElement>\("\[data-price-identity\]"\)[\s\S]*querySelector<HTMLElement>\("\[data-workspace-primary-chart\]"\)/);
  assert.doesNotMatch(entrance, /querySelector<HTMLElement>\("\[data-workspace-analysis\]"\)/);
  assert.doesNotMatch(entrance, /data-workspace-score|data-evidence-graph-target/);
  assert.match(chart, /coordinator\?\.subscribe\(applySnapshot\)/);
  assert.match(chart, /snapshot\.klineProgress[\s\S]*snapshot\.volumeProgress/);
});

test("A6 shared entrance timing catches late charts up and settles idempotently", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const entrance = read(paths.entrance);
  const chart = read(paths.chart);
  const events = [];
  const target = {
    dataset: { workspaceEntranceState: "kline", workspaceEntranceProgress: "0.4" },
    dispatchEvent(event) { events.push(event.type); return true; },
  };
  assert.equal(presentation.settleWorkspaceEntrance(target), true);
  assert.equal(presentation.settleWorkspaceEntrance(target), false);
  assert.equal(target.dataset.workspaceEntranceState, "final");
  assert.equal(target.dataset.workspaceEntranceProgress, "1");
  assert.deepEqual(events, [presentation.WORKSPACE_ENTRANCE_SETTLE_EVENT]);

  assert.equal(presentation.resolveWorkspaceEntranceProgress(100, 100, false), 0);
  assert.equal(presentation.resolveWorkspaceEntranceProgress(100, 700, false), 0.5);
  assert.equal(presentation.resolveWorkspaceEntranceProgress(100, 1400, false), 1);
  assert.equal(presentation.resolveWorkspaceEntranceProgress(Number.NaN, 700, false), 1);
  assert.equal(presentation.resolveWorkspaceEntranceProgress(100, 100, true), 1);

  const initial = presentation.resolveWorkspaceChartRevealFrame(0, false);
  const kline = presentation.resolveWorkspaceChartRevealFrame(0.3, false);
  const volume = presentation.resolveWorkspaceChartRevealFrame(0.65, false);
  const late = presentation.resolveWorkspaceChartRevealFrame(0.8, false);
  assert.deepEqual(initial, { progress: 0, state: "initial", klineProgress: 0, volumeProgress: 0 });
  assert.ok(kline.klineProgress > 0 && kline.volumeProgress === 0);
  assert.ok(volume.klineProgress === 1 && volume.volumeProgress > 0);
  assert.deepEqual(late, { progress: 0.8, state: "final", klineProgress: 1, volumeProgress: 1 });

  assert.deepEqual(presentation.resolveWorkspaceSegmentTiming(0, 0.2, 0.55), { delayMs: 240, durationMs: 420, complete: false });
  assert.deepEqual(presentation.resolveWorkspaceSegmentTiming(0.65, 0.2, 0.55), { delayMs: 0, durationMs: 0, complete: true });
  assert.deepEqual(presentation.resolveWorkspaceSegmentTiming(0.65, 0.55, 0.75), { delayMs: 0, durationMs: 120, complete: false });
  assert.match(entrance, /workspaceEntranceStartedAt/);
  assert.match(entrance, /createWorkspaceEntranceCoordinator\(root\)/);
  assert.match(entrance, /coordinator\.subscribe/);
  assert.match(entrance, /coordinator\.start\(startedAt, reducedMotion\)/);
  assert.match(entrance, /coordinator\.reconcile\(\)/);
  assert.match(entrance, /coordinator\.requestInteractionSettle\(\)/);
  for (const eventName of ["pointerdown", "keydown"]) {
    assert.match(entrance, new RegExp(`addEventListener\\(\"${eventName}\"`));
  }
  assert.match(chart, /createWorkspaceEntranceCoordinator\(entranceRoot\)/);
  assert.match(chart, /coordinator\?\.subscribe\(applySnapshot\)/);
  assert.match(chart, /closest<HTMLElement>\("\[data-workspace-entrance\]"\)/);
  assert.match(chart, /coordinator\?\.resolveChartError\(\)/);
});

test("A6 late chart readiness gates the dock until Kline and Volume are semantically final", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const entrance = read(paths.entrance);
  const chart = read(paths.chart);
  const waiting = presentation.resolveWorkspaceDockRevealTiming(0.9, false, false, false);
  const ready = presentation.resolveWorkspaceDockRevealTiming(0.9, true, false, false);
  const reduced = presentation.resolveWorkspaceDockRevealTiming(0, false, true, false);
  const settled = presentation.resolveWorkspaceDockRevealTiming(0.2, false, false, true);
  assert.deepEqual(waiting, { state: "waiting", delayMs: 0, durationMs: 0 });
  assert.deepEqual(ready, { state: "revealing", delayMs: 0, durationMs: 120 });
  assert.deepEqual(reduced, { state: "final", delayMs: 0, durationMs: 0 });
  assert.deepEqual(settled, { state: "final", delayMs: 0, durationMs: 0 });

  const events = [];
  const target = {
    dataset: { workspaceChartSemanticState: "pending" },
    dispatchEvent(event) { events.push(event.type); return true; },
  };
  assert.equal(presentation.markWorkspaceChartSemanticFinal(target), true);
  assert.equal(presentation.markWorkspaceChartSemanticFinal(target), false);
  assert.deepEqual(events, [presentation.WORKSPACE_CHART_SEMANTIC_FINAL_EVENT]);
  assert.match(entrance, /coordinator\.subscribe/);
  assert.match(entrance, /snapshot\.phase === "stable"/);
  assert.match(chart, /coordinator\?\.resolveChart\(\{[\s\S]*activityAvailable:/);
  assert.match(chart, /applySnapshot[\s\S]*snapshot\.klineProgress[\s\S]*snapshot\.volumeProgress/);
  assert.doesNotMatch(chart, /Promise\.all\(|\.animate\(/);
});

test("A6 queryable coordinator never loses settle state and enforces the absolute deadline", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  const entrance = read(paths.entrance);
  const chart = read(paths.chart);
  const target = () => Object.assign(new EventTarget(), { dataset: {} });
  const controlledClock = () => {
    let now = 0;
    let id = 0;
    const jobs = new Map();
    return {
      clock: {
        now: () => now,
        setTimeout(callback, delay) {
          const next = ++id;
          jobs.set(next, { at: now + delay, callback });
          return next;
        },
        clearTimeout(timerId) { jobs.delete(timerId); },
      },
      advance(milliseconds) {
        now += milliseconds;
        for (const [timerId, job] of [...jobs]) {
          if (job.at <= now) {
            jobs.delete(timerId);
            job.callback();
          }
        }
      },
    };
  };

  const beforeListener = target();
  const beforeClock = controlledClock();
  const beforeCoordinator = presentation.createWorkspaceEntranceCoordinator(beforeListener, beforeClock.clock);
  beforeCoordinator.start(0, true);
  const beforeSeen = [];
  beforeCoordinator.subscribe((snapshot) => beforeSeen.push(snapshot));
  assert.equal(beforeSeen.at(-1).phase, "stable");
  assert.equal(beforeSeen.at(-1).chartSemanticState, "ready");

  const afterListener = target();
  const afterSeen = [];
  const afterClock = controlledClock();
  const afterCoordinator = presentation.createWorkspaceEntranceCoordinator(afterListener, afterClock.clock);
  afterCoordinator.subscribe((snapshot) => afterSeen.push(snapshot));
  afterCoordinator.start(0, false);
  assert.equal(afterSeen.at(-1).chartSemanticState, "pending");
  afterCoordinator.requestInteractionSettle();
  assert.equal(afterSeen.at(-1).dockVisibility, "hidden");
  afterCoordinator.resolveChart({ activityAvailable: true });
  assert.equal(afterSeen.at(-1).phase, "stable");
  assert.equal(afterSeen.at(-1).dockVisibility, "visible");

  const chartFirst = target();
  const chartFirstClock = controlledClock();
  const chartOwner = presentation.createWorkspaceEntranceCoordinator(chartFirst, chartFirstClock.clock);
  chartOwner.resolveChart({ activityAvailable: true });
  const parentOwner = presentation.createWorkspaceEntranceCoordinator(chartFirst, controlledClock().clock);
  assert.strictEqual(parentOwner, chartOwner);
  const chartFirstSeen = [];
  parentOwner.subscribe((snapshot) => chartFirstSeen.push(snapshot));
  parentOwner.start(0, false);
  chartFirstClock.advance(600);
  parentOwner.reconcile();
  assert.equal(chartFirstSeen.at(-1).chartSemanticState, "ready");
  chartOwner.requestInteractionSettle();
  assert.equal(parentOwner.snapshot().phase, "stable");

  const neverReady = target();
  const neverClock = controlledClock();
  const neverCoordinator = presentation.createWorkspaceEntranceCoordinator(neverReady, neverClock.clock);
  assert.strictEqual(
    presentation.createWorkspaceEntranceCoordinator(neverReady, controlledClock().clock),
    neverCoordinator,
    "one workspace root must own exactly one coordinator and clock",
  );
  neverCoordinator.start(0, false);
  neverClock.advance(1199);
  neverCoordinator.reconcile();
  assert.notEqual(neverCoordinator.snapshot().phase, "stable");
  neverClock.advance(1);
  assert.deepEqual(neverCoordinator.snapshot(), {
    phase: "activity",
    progress: 1,
    klineProgress: 1,
    volumeProgress: 1,
    chartSemanticState: "pending",
    dockPhase: "waiting",
    dockVisibility: "hidden",
    reason: "deadline",
  });

  const rafBeforeTimeout = target();
  let rafNow = 1201;
  const deferredJobs = new Map();
  const rafCoordinator = presentation.createWorkspaceEntranceCoordinator(rafBeforeTimeout, {
    now: () => rafNow,
    setTimeout(callback, delay) { deferredJobs.set(1, { callback, delay }); return 1; },
    clearTimeout(timerId) { deferredJobs.delete(timerId); },
  });
  rafCoordinator.start(0, false);
  rafCoordinator.reconcile();
  assert.equal(rafCoordinator.snapshot().chartSemanticState, "pending");
  assert.equal(rafCoordinator.snapshot().dockVisibility, "hidden");

  const lateReady = target();
  const lateClock = controlledClock();
  const lateCoordinator = presentation.createWorkspaceEntranceCoordinator(lateReady, lateClock.clock);
  lateCoordinator.start(0, false);
  lateClock.advance(1301);
  lateCoordinator.resolveChart({ activityAvailable: true });
  assert.equal(lateCoordinator.snapshot().phase, "stable");
  assert.equal(lateCoordinator.snapshot().chartSemanticState, "ready");

  const error = target();
  const errorClock = controlledClock();
  const errorCoordinator = presentation.createWorkspaceEntranceCoordinator(error, errorClock.clock);
  errorCoordinator.start(0, false);
  errorCoordinator.resolveChartError();
  assert.equal(errorCoordinator.snapshot().chartSemanticState, "unavailable");

  const lifecycle = target();
  const lifecycleClock = controlledClock();
  const firstLifecycle = presentation.createWorkspaceEntranceCoordinator(lifecycle, lifecycleClock.clock);
  firstLifecycle.start(0, false);
  firstLifecycle.destroy();
  const strictModeReplacement = presentation.createWorkspaceEntranceCoordinator(lifecycle, controlledClock().clock);
  assert.notStrictEqual(strictModeReplacement, firstLifecycle);

  assert.match(entrance, /createWorkspaceEntranceCoordinator/);
  assert.match(entrance, /coordinator\.start\(startedAt, reducedMotion\)/);
  assert.match(chart, /createWorkspaceEntranceCoordinator/);
  assert.match(chart, /subscribe\(applySnapshot\)/);
  assert.match(chart, /showChartFallback[\s\S]*host\.append\(fallback\)[\s\S]*resolveChartError\(\)/);
  assert.match(chart, /window\.setTimeout\(showChartFallback, PRICE_CHART_HEALTH_TIMEOUT_MS\)/);
  assert.match(chart, /\.catch\(showChartFallback\)/);
});

test("A6 historical inspection localizes same-date user copy without mutating record facts", () => {
  const locale = loadStandaloneTs("src/components/research-workspace/workspace-locale.ts");
  const dashboard = read(paths.dashboard);
  const zh = locale.getWorkspaceCopy("zh").historicalDetail;
  const en = locale.getWorkspaceCopy("en").historicalDetail;
  assert.deepEqual(zh, {
    marketThemeContext: "同日市场与主题背景",
    persistedThemeContext: "已持久化主题背景",
    persistedScore: "已持久化引擎评分",
    persistedEvent: "已持久化关键事件",
    marketState: "同日市场状态",
    engineScore: "同日引擎评分",
    keyEvents: "同日关键事件",
    noEngineScore: "没有同日引擎评分",
    unavailable: "不可用",
    sources: "来源",
    nonePersisted: "没有已持久化记录",
  });
  assert.equal(en.marketThemeContext, "Same-date Market & Theme Context");
  assert.equal(en.persistedThemeContext, "Persisted theme context");
  assert.equal(en.engineScore, "Same-date Engine Score");
  assert.equal(en.keyEvents, "Same-date Key Events");
  assert.doesNotMatch(dashboard, /historicalContextAudit|data-historical-context-audit/);
  assert.doesNotMatch(dashboard, /workspaceCopy\.historicalDetail\.engineScore|EngineScorePanel|WorkspaceStatusRail|score-decomposition|Recorded constraints/);
  assert.equal((dashboard.match(/snapshot\.eventRecords\.map/g) ?? []).length, 0);
  assert.match(dashboard, /projectHistoricalTimelinePresentation\(workspace, snapshot\.eventRecords, snapshot\.date, locale\)/);
  assert.doesNotMatch(dashboard, /<HistoricalRecord|record\.facts\.map/);
  assert.match(dashboard, /inspectionDate=\{snapshot\.date\}/);
});

test("A6 Back and Forward keep the chart selection and AI dock on one inspection state", async () => {
  const inspection = await import("../.test-build/research-dashboard-v2/research-dashboard/inspection.js");
  const point = (date, close) => ({
    date, open: close - 1, high: close + 1, low: close - 2, close,
    volume: 100, amount: null, changePct: null, turnover: null, sourceRefs: [],
  });
  const workspace = {
    research_date: "2026-08-10",
    market_context: null,
    selected_company: { timeline: [], rule_events: [] },
  };
  const priceProjection = { state: "available", points: [point("2026-08-09", 9), point("2026-08-10", 10)] };
  const history = [
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh#price-activity",
    "/stocks/002049?theme=AI&date=2026-08-10&lang=zh&inspect=2026-08-09#price-activity",
  ];
  const resolve = (href) => {
    const inspect = new URL(href, "https://theme-alpha.test").searchParams.get("inspect");
    const snapshot = inspection.projectInspectionSnapshot(workspace, priceProjection, inspect);
    return { chartDate: snapshot.date, dockMode: snapshot.mode, dockDate: snapshot.date };
  };
  assert.deepEqual(resolve(history[1]), { chartDate: "2026-08-09", dockMode: "HISTORICAL_INSPECTION", dockDate: "2026-08-09" });
  assert.deepEqual(resolve(history[0]), { chartDate: "2026-08-10", dockMode: "CURRENT_SNAPSHOT", dockDate: "2026-08-10" });
  assert.deepEqual(resolve(history[1]), { chartDate: "2026-08-09", dockMode: "HISTORICAL_INSPECTION", dockDate: "2026-08-09" });
});

test("A6 opening hides the intelligence dock before hydration and exposes sampled semantic state", () => {
  const entrance = read(paths.entrance);
  const styles = read(paths.styles);
  assert.match(entrance, /data-workspace-chart-semantic-state="pending"/);
  assert.match(entrance, /data-workspace-opening-phase="initial"/);
  assert.match(entrance, /data-workspace-price-progress="0"/);
  assert.match(entrance, /data-workspace-activity-progress="0"/);
  assert.match(entrance, /data-workspace-dock-phase="waiting"/);
  assert.match(entrance, /data-workspace-dock-visibility="hidden"/);
  assert.match(styles, /data-workspace-chart-semantic-state="pending"[\s\S]*\.analysis[\s\S]*opacity:\s*0/);
  assert.match(styles, /data-workspace-dock-visibility="hidden"[\s\S]*\.analysis[\s\S]*filter:\s*blur\([3-8]px\)/);
  assert.match(styles, /data-workspace-dock-visibility="hidden"[\s\S]*\.analysis[\s\S]*translate3d\((?:1[2-9]|2[0-4])px,\s*0,\s*0\)\s*scale\(0\.99[0-5]?\)/);
  assert.match(styles, /data-workspace-dock-visibility="hidden"[\s\S]*\.analysis[\s\S]*visibility:\s*hidden[\s\S]*pointer-events:\s*none/);
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*data-workspace-entrance[\s\S]*\.analysis[\s\S]*opacity:\s*1\s*!important[\s\S]*filter:\s*none\s*!important[\s\S]*transform:\s*none\s*!important[\s\S]*visibility:\s*visible\s*!important[\s\S]*pointer-events:\s*auto\s*!important/);
  assert.match(styles, /prefers-reduced-motion:[\s\S]*data-price-candle-reveal-mask[\s\S]*clip-path:\s*inset\(0 0 0 100%\)\s*!important/);
  assert.match(styles, /prefers-reduced-motion:[\s\S]*data-price-activity-reveal-mask[\s\S]*clip-path:\s*inset\(0 0 100% 0\)\s*!important/);
});

test("A6 one opening controller gates semantic readiness and dock reveal on truthful chart progress", () => {
  const presentation = loadStandaloneTs(paths.presentation);
  let now = 0;
  let id = 0;
  const jobs = new Map();
  const clock = {
    now: () => now,
    setTimeout(callback, delay) {
      const timer = ++id;
      jobs.set(timer, { at: now + delay, callback });
      return timer;
    },
    clearTimeout(timer) { jobs.delete(timer); },
  };
  const advance = (milliseconds) => {
    now += milliseconds;
    for (const [timer, job] of [...jobs]) {
      if (job.at <= now) {
        jobs.delete(timer);
        job.callback();
      }
    }
  };
  const target = Object.assign(new EventTarget(), { dataset: {} });
  const controller = presentation.createWorkspaceEntranceCoordinator(target, clock);
  controller.start(0, false);
  assert.deepEqual(controller.snapshot(), {
    phase: "initial",
    progress: 0,
    klineProgress: 0,
    volumeProgress: 0,
    chartSemanticState: "pending",
    dockPhase: "waiting",
    dockVisibility: "hidden",
    reason: null,
  });

  advance(480);
  controller.reconcile();
  controller.resolveChart({ activityAvailable: true });
  assert.ok(controller.snapshot().klineProgress >= 0.65);
  assert.ok(controller.snapshot().volumeProgress < 0.35);
  assert.equal(controller.snapshot().chartSemanticState, "pending");
  assert.equal(controller.snapshot().dockPhase, "waiting");

  advance(60);
  controller.reconcile();
  assert.equal(controller.snapshot().chartSemanticState, "ready");
  assert.equal(controller.snapshot().dockPhase, "waiting");
  assert.equal(controller.snapshot().dockVisibility, "hidden");

  advance(60);
  controller.reconcile();
  assert.equal(controller.snapshot().dockPhase, "revealing");
  assert.equal(controller.snapshot().dockVisibility, "visible");

  const interactionTarget = Object.assign(new EventTarget(), { dataset: {} });
  const interactionController = presentation.createWorkspaceEntranceCoordinator(interactionTarget, clock);
  interactionController.start(now, false);
  interactionController.requestInteractionSettle();
  assert.equal(interactionController.snapshot().chartSemanticState, "pending");
  assert.equal(interactionController.snapshot().dockVisibility, "hidden");
  interactionController.resolveChart({ activityAvailable: false });
  assert.equal(interactionController.snapshot().phase, "stable");
  assert.equal(interactionController.snapshot().dockPhase, "stable");
  assert.equal(interactionController.snapshot().dockVisibility, "visible");

  const reducedTarget = Object.assign(new EventTarget(), { dataset: {} });
  const reducedController = presentation.createWorkspaceEntranceCoordinator(reducedTarget, clock);
  reducedController.start(now, true);
  assert.equal(reducedController.snapshot().phase, "stable");
  assert.equal(reducedController.snapshot().dockVisibility, "visible");

  const errorTarget = Object.assign(new EventTarget(), { dataset: {} });
  const errorController = presentation.createWorkspaceEntranceCoordinator(errorTarget, clock);
  errorController.start(now, false);
  errorController.resolveChartError();
  assert.equal(errorController.snapshot().chartSemanticState, "unavailable");
  advance(1200);
  assert.equal(errorController.snapshot().phase, "stable");
  assert.equal(errorController.snapshot().dockVisibility, "visible");
});

test("A6 route focus never settles opening while pointer and keyboard use one gated interaction path", () => {
  const entrance = read(paths.entrance);
  const chart = read(paths.chart);
  assert.doesNotMatch(entrance, /addEventListener\("focusin"/);
  assert.doesNotMatch(entrance, /removeEventListener\("focusin"/);
  assert.match(entrance, /addEventListener\("pointerdown", requestInteractionSettle, true\)/);
  assert.match(entrance, /addEventListener\("keydown", requestInteractionSettle, true\)/);
  assert.match(entrance, /coordinator\.requestInteractionSettle\(\)/);
  assert.match(chart, /coordinator\?\.resolveChart\(\{\s*activityAvailable:/);
  assert.match(chart, /coordinator\?\.resolveChartError\(\)/);
  assert.doesNotMatch(chart, /coordinator\?\.settle\("chart-error"\)/);
});
