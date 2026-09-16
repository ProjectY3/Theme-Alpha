import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const paths = {
  shell: "src/components/research-workspace/workspace-shell.tsx",
  styles: "src/components/research-workspace/workspace.module.css",
  locale: "src/components/research-workspace/workspace-locale.ts",
  dashboard: "src/components/research-dashboard/stock-research-dashboard.tsx",
  client: "src/components/research-evidence/stock-evidence-client.tsx",
  explanation: "src/components/research-dashboard/research-explanation.tsx",
  historicalExplanation: "src/components/research-dashboard/historical-inspection-summary.tsx",
  companyHeader: "src/components/research-dashboard/company-header.tsx",
  browserRunner: "tests/browser-support/capture_workspace.py",
  b2BrowserRunner: "tests/browser-support/capture_price_workspace.py",
  priceChart: "src/components/research-dashboard/interactive-price-activity.tsx",
  linkedInspection: "src/components/research-dashboard/linked-inspection-panel.tsx",
  rawEvidence: "src/components/research-dashboard/raw-evidence-methodology.tsx",
  priceMarketStructure: "src/components/research-evidence/price-market-structure.tsx",
  contextPresentation: "src/lib/research-dashboard/workspace-presentation.ts",
  contextVisualization: "src/components/research-workspace/context-visualization.tsx",
  contextStyles: "src/components/research-workspace/context-visualization.module.css",
  b3BrowserRunner: "tests/browser-support/capture_context_workspace.py",
  evidenceList: "src/components/research-workspace/evidence-list.tsx",
  evidenceListStyles: "src/components/research-workspace/evidence-list.module.css",
  b4BrowserRunner: "tests/browser-support/capture_evidence_graph.py",
  entrance: "src/components/research-workspace/workspace-entrance.tsx",
  relatedCandidates: "src/components/research-workspace/related-candidates.tsx",
  workspaceNavigation: "src/components/research-workspace/workspace-navigation.tsx",
  configuredSearch: "src/components/research-dashboard/configured-research-search.tsx",
  nav: "src/components/nav.tsx",
  b5BrowserRunner: "tests/browser-support/capture_workspace_journey.py",
  a7BrowserRunner: "tests/browser-support/capture_research_workspace_a7.py",
  finalBrowserRunner: "tests/browser-support/capture_final.py",
  eslintConfig: "eslint.config.mjs",
  globals: "src/app/globals.css",
  homepageStyles: "src/components/homepage-jawad/jawad-homepage.module.css",
};

const read = (path) => existsSync(path) ? readFileSync(path, "utf8") : "";
const digest = (path) => createHash("sha256").update(readFileSync(path)).digest("hex").toUpperCase();
const standaloneModules = new Map();

function loadStandaloneTs(path) {
  if (standaloneModules.has(path)) return standaloneModules.get(path);
  assert.equal(existsSync(path), true, `${path} must exist`);
  const source = readFileSync(path, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: path,
  }).outputText;
  const loadedModule = { exports: {} };
  standaloneModules.set(path, loadedModule.exports);
  const localRequire = (specifier) => specifier === "@/lib/research-dashboard/homepage-locale"
    ? loadStandaloneTs("src/lib/research-dashboard/homepage-locale.ts")
    : require(specifier);
  Function("exports", "module", "require", output)(loadedModule.exports, loadedModule, localRequire);
  standaloneModules.set(path, loadedModule.exports);
  return loadedModule.exports;
}

test("B1 creates the bounded Workspace shell files", () => {
  for (const path of [paths.shell, paths.styles, paths.locale]) {
    assert.equal(existsSync(path), true, path);
  }
});

test("V3 locale boundary exposes only reader-facing product copy and exact pending states", () => {
  const locale = loadStandaloneTs(paths.locale);
  assert.equal(locale.resolveWorkspaceLocale("zh-CN"), "zh");
  assert.equal(locale.resolveWorkspaceLocale("ZH_hans"), "zh");
  assert.equal(locale.resolveWorkspaceLocale("en-US"), "zh");
  assert.equal(locale.resolveWorkspaceLocale("en"), "en");
  assert.equal(locale.resolveWorkspaceLocale(undefined), "zh");

  const zh = locale.getWorkspaceCopy("zh");
  const en = locale.getWorkspaceCopy("en");
  assert.equal(zh.aiAnalysis.fundFlow, "资金关注");
  assert.equal(zh.aiAnalysis.position, "当前位置");
  assert.equal(zh.aiAnalysis.catalyst, "新闻 / 事件催化");
  assert.equal(zh.aiAnalysis.watch, "观察条件");
  assert.equal(zh.aiAnalysis.fundFlowPending, "待接入资金流数据");
  assert.equal(zh.aiAnalysis.positionPending, "待接入位置判断");
  assert.equal(zh.aiAnalysis.catalystPending, "待接入新闻与事件催化");
  assert.equal(en.aiAnalysis.fundFlowPending, "Fund-flow data not connected");
  assert.equal(en.aiAnalysis.positionPending, "Position intelligence not connected");
  assert.equal(en.aiAnalysis.catalystPending, "News and catalyst data not connected");
  assert.equal(zh.marketThemeContext, "所属主题近期走势");
  assert.equal(zh.evidenceList.evidence, "支持证据");
  assert.equal(zh.timeline.title, "研究时间线");
  assert.equal(zh.relatedCandidates.title, "同主题其他机会");
  assert.equal(zh.evidenceList.empty, "待接入证据");
  assert.equal(zh.timeline.empty, "待接入时间线");
  assert.equal(zh.relatedCandidates.unavailable, "待接入同主题机会");
  assert.equal(en.evidenceList.empty, "Evidence not connected");
  assert.equal(en.timeline.empty, "Timeline not connected");
  assert.equal(en.relatedCandidates.unavailable, "Related opportunities not connected");

  const visible = JSON.stringify({ zh, en });
  assert.doesNotMatch(visible, /研究工作区|当前快照|固定检视日期|价格与交易活动|精确记录|精确市场与主题审计|Research Workspace|Current snapshot|Pinned inspection date|Price and trading activity|Exact records|Exact market and theme audit/);
  assert.equal(Object.isFrozen(locale.WORKSPACE_COPY), true);
  assert.equal(Object.isFrozen(en), true);
  assert.equal(Object.isFrozen(zh), true);
  assert.equal(locale.resolveWorkspaceLocaleQuery(["zh"]), "zh");
  assert.equal(locale.resolveWorkspaceLocaleQuery(["en"]), "en");
  assert.equal(locale.resolveWorkspaceLocaleQuery([]), "zh");
  assert.equal(locale.resolveWorkspaceLocaleQuery(["zh-CN"]), "zh");
  assert.equal(locale.resolveWorkspaceLocaleQuery(["zh", "en"]), "zh");
});

test("B6 localizes every visible linked-inspection and primary price activity string through one workspace authority", () => {
  const locale = loadStandaloneTs(paths.locale);
  const zh = locale.getWorkspaceCopy("zh").priceActivity;
  const en = locale.getWorkspaceCopy("en").priceActivity;
  assert.equal(zh.formalContext, "查看价格历史时，正式研究背景保持不变。");
  assert.equal(zh.selectedDate, "所选日期");
  assert.equal(zh.observedActivity, "已观察活动");
  assert.equal(zh.secondaryActivity, "辅助活动");
  assert.equal(zh.returnToSnapshot, "返回最新");
  assert.equal(en.formalContext, "Formal research context remains unchanged while previewing price history.");
  assert.equal(en.selectedDate, "Selected date");
  assert.equal(en.observedActivity, "Observed activity");
  assert.equal(en.secondaryActivity, "Secondary activity");
  assert.equal(en.returnToSnapshot, "Return to latest");
  assert.deepEqual(Object.keys(zh), Object.keys(en));

  const dashboard = read(paths.dashboard);
  const priceMarket = read(paths.priceMarketStructure);
  const chart = read(paths.priceChart);
  assert.doesNotMatch(dashboard, /<LinkedInspectionPanel|<HistoricalInspectionSummary/);
  assert.match(dashboard, /onReturnLatest=\{current \? undefined : returnToSnapshot\}/);
  assert.match(dashboard, /<PriceMarketStructure[\s\S]*locale=\{locale\}/);
  assert.match(priceMarket, /<InteractivePriceActivity[\s\S]*locale=\{locale\}/);
  assert.match(chart, /getWorkspaceCopy\(locale\)\.priceActivity/);
  assert.match(chart, /data-pinned-inspection-date[\s\S]*copy\.returnToSnapshot/);
  assert.doesNotMatch(chart, />Selected date<|>Observed activity<|>Secondary activity</);
});

test("Task 6 historical first viewport localizes factual price-only context without internal language", () => {
  const locale = loadStandaloneTs(paths.locale);
  const input = {
    date: "2026-08-08",
    hasPrice: true,
    missing: ["SCORE", "THEME", "MARKET"],
    hostile: "LINKED PRICE INSPECTION Historical Inspection score 59.014 rank factor audit provenance",
  };
  const zh = locale.projectHistoricalInspectionSummary("zh", input);
  const en = locale.projectHistoricalInspectionSummary("en", input);
  const forbidden = /LINKED PRICE INSPECTION|Historical Inspection|Current Research Snapshot|59\.014|score|rank|factor|audit|provenance|internal/i;
  assert.equal(Object.isFrozen(zh), true);
  assert.doesNotMatch(Object.values(zh).join(" "), forbidden);
  assert.doesNotMatch(Object.values(zh).join(" "), /[A-Za-z]/);
  assert.match(zh.title, /历史检视/);
  assert.match(zh.detail, /价格记录/);
  assert.match(zh.detail, /综合研究记录、主题背景、市场背景/);
  assert.match(en.kicker, /Linked price inspection/);
  assert.match(en.title, /Historical inspection/);
  assert.match(en.detail, /price record/i);

  const dashboard = read(paths.dashboard);
  const chart = read(paths.priceChart);
  assert.doesNotMatch(dashboard, /<HistoricalInspectionSummary|<LinkedInspectionPanel/);
  assert.match(dashboard, /onReturnLatest=\{current \? undefined : returnToSnapshot\}/);
  assert.match(chart, /data-pinned-inspection-date[\s\S]*copy\.returnToSnapshot/);
  assert.doesNotMatch(dashboard, /`Selected · \$\{snapshot\.date\}`/);
  assert.match(chart, /projectInspectionChartState\([\s\S]*copy\.pinnedInspectionDate/);
});

test("B6 final verifier waits for exact graph labels and visible corresponding content in both directions", () => {
  const runner = read(paths.finalBrowserRunner);
  assert.match(runner, /EXPECTED_HOMEPAGE_LABELS/);
  assert.match(runner, /"hero":\s*"market"[\s\S]*"focus":\s*"focus"[\s\S]*"evidence":\s*"evidence"/);
  assert.match(runner, /wait_for_function/);
  assert.match(runner, /activeLabels[\s\S]*expectedLabel/);
  assert.match(runner, /surfaceVisible[\s\S]*surfaceOccluded/);
  assert.match(runner, /reverse[\s\S]*market/i);
  assert.match(runner, /reduced_motion[\s\S]*evidence/i);
  assert.match(runner, /def verify_workspace_locale/);
  assert.match(runner, /visibleText[\s\S]*forbiddenEnglish/);
  assert.match(runner, /inspect=2026-08-07[\s\S]*returnToSnapshot/);
  assert.match(runner, /reflow[\s\S]*stages_to_sample[\s\S]*\("focus",\)/);
});

test("B6 official lint ignores only generated test builds", () => {
  const config = read(paths.eslintConfig);
  assert.match(config, /"\.test-build\/\*\*"/);
  assert.match(config, /"\.test-build-\*\/\*\*"/);
  assert.doesNotMatch(config, /"src\/\*\*"|"tests\/\*\*"/);
});

test("V3 shell owns one shared product canvas, one research canvas, and one mobile-native analysis disclosure", () => {
  const shell = read(paths.shell);
  assert.match(shell, /import styles from "\.\/workspace\.module\.css"/);
  assert.match(shell, /getWorkspaceCopy/);
  assert.equal((shell.match(/data-research-workspace-shell/g) ?? []).length, 1);
  assert.equal((shell.match(/data-ta-product-canvas/g) ?? []).length, 1);
  assert.equal((shell.match(/data-workspace-opening/g) ?? []).length, 1);
  assert.equal((shell.match(/data-workspace-primary-chart/g) ?? []).length, 1);
  assert.equal((shell.match(/data-workspace-analysis/g) ?? []).length, 1);
  assert.equal((shell.match(/data-workspace-judgment/g) ?? []).length, 0);
  assert.equal((shell.match(/data-workspace-score/g) ?? []).length, 0);
  assert.doesNotMatch(shell, /<main\b/);
  assert.match(shell, /<div[\s\S]*data-research-workspace-shell/);
  assert.match(shell, /aria-label=\{copy\.openingRegionLabel\}/);
  assert.match(shell, /aria-label=\{copy\.primaryChartRegionLabel\}/);
  assert.match(shell, /"use client"/);
  assert.doesNotMatch(shell, /data-research-context-row|data-workspace-identity-bar/);
  assert.match(shell, /data-research-canvas/);
  assert.match(shell, /data-ai-intelligence-dock/);
  assert.match(shell, /useState\(false\)/);
  assert.match(shell, /<button[\s\S]*data-mobile-analysis-toggle[\s\S]*aria-expanded=\{expanded\}[\s\S]*aria-controls=\{contentId\}/);
  assert.doesNotMatch(shell, /useEffect|useLayoutEffect|useSearchParams|useRouter|fetch\(|requestAnimationFrame|gsap|ScrollTrigger/);
  assert.doesNotMatch(shell, /<Canvas|lightweight-charts|recharts|EvidenceGraph|ContextVisualization/);
});

test("V3 dashboard opening contains chart-owned identity and the truthful four-part analysis dock", () => {
  const dashboard = read(paths.dashboard);
  const client = read(paths.client);
  const companyHeader = read(paths.companyHeader);
  assert.match(dashboard, /from "@\/components\/research-workspace\/workspace-shell"/);
  assert.match(dashboard, /locale = "zh"/);
  assert.match(client, /resolveProductRouteLocale\(pathname, search\.getAll\("lang"\)\)/);
  assert.match(client, /<StockResearchDashboard workspace=\{state\.workspace\} theme=\{theme\} locale=\{locale\}/);
  const opening = dashboard.slice(dashboard.indexOf("<WorkspaceOpening"), dashboard.indexOf("</WorkspaceOpening>") + "</WorkspaceOpening>".length);
  assert.match(opening, /<WorkspaceOpening[\s\S]*<WorkspacePrimaryChart[\s\S]*<CompanyHeader[\s\S]*<section[\s\S]*?id="price-activity"[\s\S]*<WorkspaceAnalysis[\s\S]*<SecondaryIntelligence metrics=\{metrics\} relative=\{relative\} locale=\{locale\} \/>/);
  assert.match(companyHeader, /data-price-identity/);
  assert.doesNotMatch(opening, /WorkspaceStatusRail|WorkspaceJudgment|WorkspaceScoreRail|EngineScorePanel|ContextVisualization|EvidenceGraph|RelatedCandidates|KeyEvents/);
  assert.match(dashboard, /data-secondary-screen="opening"/);
  const ordered = ['data-secondary-screen="opening"', "<CompanyHeader", 'id="price-activity"', "<SecondaryIntelligence"];
  let cursor = -1;
  for (const marker of ordered) {
    const next = dashboard.indexOf(marker);
    assert.ok(next > cursor, `${marker} must retain canonical order`);
    cursor = next;
  }
  assert.equal((dashboard.match(/id="price-activity"/g) ?? []).length, 1);
  assert.match(dashboard, /projectSecondaryAnalytics\(priceProjection.points, snapshot.date\)/);
  assert.doesNotMatch(opening, /HistoricalInspectionSummary|LinkedInspectionPanel/);
  assert.doesNotMatch(dashboard, /useRouter|useSearchParams|history\.|location\.|push\(|replace\(|fetch\(/);
});

test("V3 consolidates Secondary into exactly three ordered product screens", () => {
  const dashboard = read(paths.dashboard);
  const rawEvidence = read(paths.rawEvidence);
  assert.equal((dashboard.match(/data-secondary-screen=/g) ?? []).length, 3);
  assert.doesNotMatch(dashboard, /<WorkspaceBelowFoldModule|<WorkspaceTimelineRelatedContinuity|<WorkspaceContextStage|<WorkspaceTimelineStage|<WorkspaceAuditStage/);
  assert.match(dashboard, /data-secondary-screen="relative"[\s\S]*?<SecondaryRelative/);
  assert.match(dashboard, /data-secondary-screen="relationships"[\s\S]*?<SecondaryRelationship[\s\S]*?<KeyEvents/);
  assert.doesNotMatch(dashboard, /<EvidenceList|<RawEvidenceMethodology|data-historical-context-audit/);
  assert.doesNotMatch(dashboard, /EngineScorePanel|WorkspaceStatusRail|score-decomposition|Recorded constraints/);
  const moduleOrder = [
    'data-secondary-screen="opening"',
    'data-secondary-screen="relative"',
    'data-secondary-screen="relationships"',
  ].map((marker) => dashboard.indexOf(marker));
  assert.ok(moduleOrder[0] < moduleOrder[1] && moduleOrder[1] < moduleOrder[2]);
  assert.doesNotMatch(dashboard, /<WorkspaceScoreRail|<WorkspaceAuditStage|<WorkspaceContextStage|<WorkspaceTimelineStage/);
  assert.match(rawEvidence, /<details id="raw-evidence-disclosure"/);
  assert.doesNotMatch(rawEvidence, /<details[^>]*\sopen(?:=|\s|>)/);
});

test("V3 owns one Back control and one unique configured Search without a separate identity row", () => {
  const shell = read(paths.shell);
  const dashboard = read(paths.dashboard);
  const toolbar = read(paths.workspaceNavigation);
  const locale = read(paths.locale);
  const search = read(paths.configuredSearch);
  const styles = read(paths.styles);
  const nav = read(paths.nav);

  assert.notEqual(toolbar, "", "the Secondary workspace navigation owner must exist");
  assert.match(shell, /navigation:\s*ReactNode/);
  assert.equal((shell.match(/data-workspace-navigation/g) ?? []).length, 1);
  assert.equal((dashboard.match(/<WorkspaceNavigation\b/g) ?? []).length, 1);
  assert.match(dashboard, /<WorkspaceShell[\s\S]*navigation=\{<WorkspaceNavigation[\s\S]*date=\{workspace\.research_date\}[\s\S]*locale=\{locale\}/);

  const localizedToolbar = `${toolbar}\n${locale}`;
  for (const copy of ["搜索研究对象 / 主题", "Search research subjects / themes"]) {
    assert.match(localizedToolbar, new RegExp(copy.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(toolbar, /<ConfiguredResearchSearch[\s\S]*targetId="workspace-configured-search"[\s\S]*inputId="workspace-configured-search-input"/);
  assert.doesNotMatch(toolbar, /requestSameHashDetailFocus|STOCK_DETAIL_FOCUS_REQUEST_EVENT|buildStockWorkspaceNavigation/);
  assert.match(search, /targetId\??:\s*string[\s\S]*inputId\??:\s*string/);
  assert.match(search, /id=\{targetId\}[\s\S]*htmlFor=\{inputId\}[\s\S]*id=\{inputId\}/);
  assert.equal((toolbar.match(/workspace-configured-search-input/g) ?? []).length, 1);

  assert.match(styles, /\.workspaceNavigation[\s\S]*overflow-x:\s*(?:clip|hidden)/);
  assert.doesNotMatch(shell, /data-research-context-row|data-workspace-identity-bar/);
  assert.equal((toolbar.match(/data-secondary-back/g) ?? []).length, 1);
  assert.equal((toolbar.match(/data-product-locale-control/g) ?? []).length, 1);
  assert.match(toolbar, /buildStockWorkspaceLocaleHref/);
  assert.match(styles, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.workspaceNavigation/);
  assert.match(nav, /resolveProductHeaderPresentation/);
});

test("V3 analysis dock owns four truthful capability sections without filler prose", () => {
  const explanation = read(paths.explanation);
  const dashboard = read(paths.dashboard);
  assert.match(explanation, /projectWorkspaceAnalysis\(workspace, locale\)/);
  assert.match(explanation, /data-ai-analysis/);
  assert.equal((explanation.match(/data-analysis-kind=/g) ?? []).length, 4);
  for (const kind of ["fund-flow", "position", "catalyst", "watch"]) assert.match(explanation, new RegExp(`data-analysis-kind=[{"']${kind}`));
  assert.doesNotMatch(explanation, /projectHomepageBriefing|projectHomepageCandidates|getHomepageCopy|final_score|rating|unavailable_factors|contribution/);
  assert.doesNotMatch(explanation, /1\/91|AAA|59\.014/);
  assert.match(dashboard, /<SecondaryIntelligence metrics=\{metrics\} relative=\{relative\} locale=\{locale\} \/>/);
  const intelligence=read('src/components/research-workspace/secondary-analytics.tsx');
  for(const attribute of ['data-position-metric','data-activity-metric','data-relative-metric'])assert.ok(intelligence.includes(attribute));
  assert.match(intelligence,/位置判断待接入/);
});

test("P6 opening reserves the desktop AI dock and keeps an intentional mobile chart-first stack", () => {
  const css = read(paths.styles);
  assert.match(css, /\.opening\s*\{[\s\S]*display:\s*grid[\s\S]*grid-template-columns:\s*minmax\(0,\s*74fr\)\s+minmax\(19rem,\s*26fr\)[\s\S]*isolation:\s*isolate/);
  assert.match(css, /\.primaryChart\s*\{[\s\S]*position:\s*relative[\s\S]*z-index:\s*1[\s\S]*width:\s*100%/);
  assert.match(css, /\.primaryChart\s*\{[^}]*border:\s*1px solid var\(--ta-border\)[^}]*border-radius:\s*var\(--ta-radius-product\)[^}]*box-shadow:\s*var\(--ta-shadow-spatial\)/);
  assert.match(css, /\.analysis\s*\{[\s\S]*position:\s*relative[\s\S]*z-index:\s*3[\s\S]*width:\s*auto[\s\S]*backdrop-filter:\s*blur\(24px\)\s+saturate\(116%\)/);
  assert.doesNotMatch(css, /\.analysis\s*\{[\s\S]{0,180}position:\s*absolute/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.opening\s*\{[\s\S]*display:\s*grid[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.primaryChart\s*\{[\s\S]*min-height:\s*22rem/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.analysis\s*\{[\s\S]*position:\s*relative[\s\S]*inset:\s*auto[\s\S]*width:\s*100%[\s\S]*min-height:\s*0/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.mobileAnalysisToggle\s*\{[\s\S]*display:\s*flex[\s\S]*min-height:\s*44px/);
  assert.match(css, /\.analysisContent\[data-mobile-collapsed="true"\]\s*\{[\s\S]*display:\s*none/);
});

test("A6 mobile opening budgets the compact context and chart chrome before the collapsed AI dock", () => {
  const css = read(paths.styles);
  const mobile = css.slice(css.indexOf("@media (max-width: 47.99rem)"), css.indexOf("@media (max-width: 23rem)"));
  const chart = read(paths.priceChart);
  assert.match(mobile, /\.workspaceNavigationActions\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  assert.match(mobile, /\.primaryChart\s*\{[\s\S]*min-height:\s*22rem/);
  assert.match(chart, /data-chart-chrome/);
  assert.doesNotMatch(chart, /grid-cols-\[repeat\(5/);
  assert.match(mobile, /\.primaryChart\s*\{[\s\S]*min-height:\s*22rem/);
  assert.match(mobile, /\.analysisContent\[data-mobile-collapsed="true"\]/);
});

test("B1 browser runner waits boundedly for owned request-success focus before keyboard order", () => {
  const runner = read(paths.browserRunner);
  const keyboardVerifier = runner.slice(
    runner.indexOf("def verify_keyboard"),
    runner.indexOf("def combine_side_by_side"),
  );
  const geometryHelper = runner.slice(
    runner.indexOf("def target_is_fully_contained"),
    runner.indexOf("def verify_keyboard"),
  );
  assert.match(runner, /wait_for_function\("document\.activeElement\?\.id === 'evidence-summary'", timeout=5_000\)/);
  assert.match(keyboardVerifier, /focus_stability = page\.evaluate/);
  assert.equal((keyboardVerifier.match(/requestAnimationFrame/g) ?? []).length, 2);
  assert.match(keyboardVerifier, /firstFrame/);
  assert.match(keyboardVerifier, /secondFrame/);
  assert.match(keyboardVerifier, /if not focus_stability\["firstFrame"\] or not focus_stability\["secondFrame"\]/);
  assert.doesNotMatch(keyboardVerifier, /wait_for_timeout/);
  assert.match(keyboardVerifier, /"left": rect\.left/);
  assert.match(keyboardVerifier, /"right": rect\.right/);
  assert.match(keyboardVerifier, /"top": rect\.top/);
  assert.match(keyboardVerifier, /"bottom": rect\.bottom/);
  assert.match(keyboardVerifier, /viewport_width = page\.evaluate\("innerWidth"\)/);
  assert.match(keyboardVerifier, /viewport_height = page\.evaluate\("innerHeight"\)/);
  assert.match(geometryHelper, /item\["width"\] >= 44/);
  assert.match(geometryHelper, /item\["height"\] >= 44/);
  assert.match(geometryHelper, /item\["left"\] >= -VIEWPORT_TOLERANCE/);
  assert.match(geometryHelper, /item\["right"\] <= viewport_width \+ VIEWPORT_TOLERANCE/);
  assert.match(geometryHelper, /item\["top"\] >= -VIEWPORT_TOLERANCE/);
  assert.match(geometryHelper, /item\["bottom"\] <= viewport_height \+ VIEWPORT_TOLERANCE/);
  assert.match(keyboardVerifier, /target_is_fully_contained\(item, viewport_width, viewport_height\)/);
  assert.match(runner, /expected_tags = \["DIV", "A", "SUMMARY", "SUMMARY", "A", "SUMMARY", "SUMMARY", "SUMMARY"\]/);
});

test("B1 keyboard geometry requires full two-axis containment with one-pixel tolerance", () => {
  const cases = [
    { item: { width: 44, height: 44, left: 0, right: 44, top: 0, bottom: 44 }, expected: true },
    { item: { width: 44, height: 44, left: -1, right: 361, top: -1, bottom: 801 }, expected: true },
    { item: { width: 44, height: 44, left: 0, right: 44, top: -1.01, bottom: 42.99 }, expected: false },
    { item: { width: 44, height: 44, left: 0, right: 44, top: 757.01, bottom: 801.01 }, expected: false },
    { item: { width: 43.99, height: 44, left: 0, right: 43.99, top: 0, bottom: 44 }, expected: false },
    { item: { width: 44, height: 43.99, left: 0, right: 44, top: 0, bottom: 43.99 }, expected: false },
  ];
  const script = `
import importlib.util, json
spec = importlib.util.spec_from_file_location("b1_capture", ${JSON.stringify(paths.browserRunner)})
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
cases = json.loads(${JSON.stringify(JSON.stringify(cases))})
print(json.dumps([module.target_is_fully_contained(case["item"], 360, 800) for case in cases]))
`;
  const actual = JSON.parse(execFileSync("python", ["-c", script], { encoding: "utf8" }));
  assert.deepEqual(actual, cases.map(({ expected }) => expected));
});

test("B1 browser runner enters Stock Detail through the unified Evidence link and verifies exact history", () => {
  const runner = read(paths.browserRunner);
  assert.match(runner, /\[data-evidence-research-action\]/);
  assert.match(runner, /unifiedEntryHref/);
  assert.match(runner, /unifiedEntryLocalePreserved/);
  assert.match(runner, /unifiedEntryHistoryExact/);
});

test("V3 owns one shared visual token system without a secondary workspace palette", () => {
  const globals = read(paths.globals);
  const homepage = read(paths.homepageStyles);
  const workspace = read(paths.styles);
  const required = {
    "--ta-canvas": "#05060a",
    "--ta-ink": "#e8ecf5",
    "--ta-ink-muted": "#8b93a7",
    "--ta-cyan": "#2ee6d6",
    "--ta-blue": "#4f8cff",
    "--ta-grid-size": "64px",
    "--ta-border": "rgba\\(255,\\s*255,\\s*255,\\s*0\\.08\\)",
    "--ta-border-active": "rgba\\(46,\\s*230,\\s*214,\\s*0\\.38\\)",
    "--ta-glass-overlay": "rgba\\(6,\\s*10,\\s*18,\\s*0\\.58\\)",
    "--ta-radius-product": "1.4rem",
    "--ta-radius-overlay": "0.8rem",
    "--ta-radius-control": "0.65rem",
  };
  for (const [token, value] of Object.entries(required)) {
    assert.match(globals, new RegExp(`${token}:\\s*${value}`, "i"));
  }
  for (const token of ["--ta-grid-line", "--ta-star-field", "--ta-glass-primary", "--ta-glass-subtle", "--ta-shadow-spatial", "--ta-glow-active", "--ta-motion-fast", "--ta-motion-normal", "--ta-motion-reveal", "--ta-motion-ease-standard"]) {
    assert.match(globals, new RegExp(`${token}:`));
  }
  for (const step of [1, 2, 3, 4, 6, 8, 12, 16]) assert.match(globals, new RegExp(`--ta-space-${step}:`));
  assert.match(homepage, /--jawad-bg:\s*var\(--ta-canvas\)/);
  assert.match(homepage, /--jawad-text:\s*var\(--ta-ink\)/);
  assert.match(homepage, /--jawad-muted:\s*var\(--ta-ink-muted\)/);
  assert.match(homepage, /--jawad-cyan:\s*var\(--ta-cyan\)/);
  assert.match(homepage, /--jawad-blue:\s*var\(--ta-blue\)/);
  assert.match(homepage, /background-size:\s*var\(--ta-grid-size\)\s+var\(--ta-grid-size\)/);
  assert.match(workspace, /var\(--ta-canvas\)/);
  assert.match(workspace, /var\(--ta-ink\)/);
  assert.match(workspace, /var\(--ta-cyan\)/);
  assert.doesNotMatch(workspace, /--workspace-(?:canvas|deep-navy|glass|glass-strong|rule|accent)\s*:/);
  assert.doesNotMatch(workspace, /rgba\(79,\s*140,\s*255|8\.5rem\s+11rem|rgba\(6,\s*14,\s*21|rgba\(12,\s*27,\s*37/);
  assert.match(workspace, /background-image:\s*var\(--ta-star-field\)/);
  assert.match(workspace, /\.sparseField\s*\{[^}]*position:\s*fixed[^}]*background-repeat:\s*repeat/);
  assert.doesNotMatch(workspace, /font-family:\s*Georgia|border-radius:\s*(?:0\.25rem\s+1rem|1\.6rem\s+0\.35rem|0\.35rem\s+1\.5rem)/);
  assert.match(workspace, /@media\s*\(prefers-reduced-transparency:\s*reduce\)[\s\S]*background:\s*var\(--ta-canvas\)[\s\S]*backdrop-filter:\s*none/);
  const shell = read(paths.shell);
  assert.match(shell, /data-ta-product-canvas/);
  assert.match(shell, /data-ta-grid/);
  assert.match(shell, /data-ta-star-field/);
});

test("V3 canonical token references all resolve to declared custom properties", () => {
  const files = execFileSync("powershell", ["-NoProfile", "-Command", "Get-ChildItem src -Recurse -File | ForEach-Object { $_.FullName }"], { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
  const globalsPath = files.find((file) => file.replaceAll("\\", "/").endsWith("/src/app/globals.css"));
  const globalsSource = readFileSync(globalsPath, "utf8");
  const source = files.map((file) => readFileSync(file, "utf8")).join("\n");
  const declarations = new Set([...globalsSource.matchAll(/(--ta-[\w-]+)\s*:/g)].map((match) => match[1]));
  const legacyDeclarations = new Set([...source.matchAll(/(--(?:workspace|motion-duration)-[\w-]+)\s*:/g)].map((match) => match[1]));
  const references = new Set([...source.matchAll(/var\((--(?:ta|workspace|motion-duration)-[\w-]+)/g)].map((match) => match[1]));
  assert.deepEqual([...references].filter((token) => token.startsWith("--ta-") && !declarations.has(token)).sort(), []);
  assert.deepEqual([...references].filter((token) => (token.startsWith("--workspace-") || token.startsWith("--motion-duration-")) && !legacyDeclarations.has(token)).sort(), []);
  for (const file of files.filter((file) => file !== globalsPath)) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /--ta-[\w-]+\s*:/, `${file} must not declare canonical tokens`);
  }
});

test("V3 hierarchy, chart identity reset, historical timeline, and zero-related contracts are explicit", () => {
  const context = read(paths.contextVisualization);
  const evidence = read(paths.evidenceList);
  const chart = read("src/components/research-visualizations/theme-strength-chart.tsx");
  const dashboard = read(paths.dashboard);
  const related = read(paths.relatedCandidates);
  assert.match(context, /<h2[^>]*>\{copy\.trendTitle\}<\/h2>[\s\S]*<h3[^>]*>\{chartLabel\}<\/h3>/);
  assert.match(evidence, /<h2>\{copy\.evidence\}<\/h2>/);
  assert.match(chart, /setInspected\(series\.at\(-1\)!\)[\s\S]*onPointChange\?\.\(series\.at\(-1\)!\)/);
  assert.match(chart, /series\.some\(\(point\) => point\.time === inspected\.time && point\.value === inspected\.value\)[\s\S]*series\.at\(-1\)/);
  const historical = dashboard.slice(dashboard.indexOf("historicalTimeline.length"), dashboard.indexOf('<RawEvidenceMethodology'));
  assert.doesNotMatch(historical, /HistoricalRecord|record\.type|record\.facts|record\.source_refs/);
  assert.match(dashboard, /projectHistoricalTimelinePresentation\(workspace, snapshot\.eventRecords, snapshot\.date, locale\)/);
  assert.match(related, /if \(presentation\.items\.length === 0\)[\s\S]*UNAVAILABLE_INSUFFICIENT/);
});

test("P7 preserves adjacent navigation and audit owners while adding only bounded chart linkage", () => {
  const frozen = new Map([
    ["src/lib/research-evidence/navigation.ts", "3CE2D8660AD58FF117496D5A774B580CC0846C7A8EC1A99F142D05A0A381702F"],
  ]);
  for (const [path, expected] of frozen) assert.equal(digest(path), expected, path);
  const rawEvidence = read(paths.rawEvidence);
  assert.match(rawEvidence, /<details id="raw-evidence-disclosure"/);
  assert.doesNotMatch(rawEvidence, /<details[^>]*\sopen(?:=|\s|>)/);
  assert.match(rawEvidence, /projectRawEvidenceAudit\(workspace\)/);
  assert.match(rawEvidence, /audit\.evidenceSummary[\s\S]*audit\.priceAudit[\s\S]*audit\.factorAudit/);
  assert.match(rawEvidence, /RuleEvaluations[\s\S]*ConclusionPanel[\s\S]*EvidenceTimeline[\s\S]*SourceList/);
  const chart = read(paths.priceChart);
  assert.match(chart, /WORKSPACE_ANALYSIS_CHART_EVENT/);
  assert.match(chart, /resolveWorkspaceAnalysisChartRange[\s\S]*setVisibleRange[\s\S]*fitContent/);
  assert.match(chart, /removeEventListener\(WORKSPACE_ANALYSIS_CHART_EVENT/);
});

test("B2 verifier proves natural completion independently from deterministic keyframe sampling", () => {
  const runner = read(paths.b2BrowserRunner);
  const natural = runner.slice(
    runner.indexOf("def verify_natural_completion"),
    runner.indexOf("def main"),
  );
  assert.match(natural, /context\.new_page\(\)/);
  assert.match(natural, /data-price-reveal-state.*final/);
  assert.match(natural, /data-price-reveal-progress.*1/);
  assert.match(natural, /wait_for_function/);
  assert.match(natural, /requestAnimationFrame/);
  assert.match(natural, /stable/);
  assert.doesNotMatch(natural, /set_animation_time|\.pause\(|currentTime\s*=/);
  assert.match(runner, /"naturalFinal"/);
});

test("B2 canonical price anchor stays below the fixed header before verifier scrolling", () => {
  const dashboard = read(paths.dashboard);
  const runner = read(paths.b2BrowserRunner);
  assert.match(dashboard, /id="price-activity"[\s\S]*data-price-activity-target/);
  assert.match(dashboard, /scroll-mt-\[calc\(8rem\+env\(safe-area-inset-top\)\)\]/);
  assert.match(runner, /anchor_geometry = collect_anchor_geometry\(page\)/);
  const main = runner.slice(runner.indexOf("def main"));
  assert.ok(main.indexOf("anchor_geometry = collect_anchor_geometry(page)") < main.indexOf("set_animation_time(page"));
  assert.match(runner, /\.site-header/);
  assert.match(runner, /#price-activity \.experience-kicker/);
  assert.match(runner, /#price-activity h2/);
  assert.match(runner, /geometry\["sectionTop"\] >= header_bottom/);
  assert.match(runner, /geometry\["kickerTop"\] >= header_bottom/);
  assert.match(runner, /geometry\["headingTop"\] >= header_bottom/);
  assert.doesNotMatch(main.slice(main.indexOf("page.goto"), main.indexOf("anchor_geometry = collect_anchor_geometry(page)")), /scroll_into_view/);
});

test("A6 chart reveal derives timing and easing from the shared bounded workspace entrance authority", () => {
  const chart = read(paths.priceChart);
  assert.match(chart, /createWorkspaceEntranceCoordinator/);
  assert.match(chart, /coordinator\?\.subscribe\(applySnapshot\)/);
  assert.match(chart, /snapshot\.klineProgress/);
  assert.match(chart, /snapshot\.volumeProgress/);
  assert.match(chart, /coordinator\?\.resolveChart\(/);
  assert.match(chart, /coordinator\?\.resolveChartError\(\)/);
  assert.doesNotMatch(chart, /\.animate\(|resolveWorkspaceEntranceProgress|resolveWorkspaceSegmentTiming/);
  assert.doesNotMatch(chart, /easing: "cubic-bezier\(\.65,0,\.35,1\)"/);
});

test("B3 projects only exact persisted theme history and same-date context without mutation or synthetic comparison", () => {
  const presentation = loadStandaloneTs(paths.contextPresentation);
  const input = {
    research_date: "2026-08-10",
    theme: { display_name: "AI Research" },
    theme_context: {
      date: "2026-08-10",
      index_value: 900.2237886100272,
      index_change_pct: -0.2771428571428572,
      index_availability: "AVAILABLE",
      strength_score: 32.54,
      strength_components: [
        { id: "momentum", score: 42.62, availability: "AVAILABLE", calculation_state: "OBSERVED", fallback_reason: null },
        { id: "breadth", score: 19.78, availability: "AVAILABLE", calculation_state: "OBSERVED", fallback_reason: null },
        { id: "volume", score: 26.49, availability: "AVAILABLE", calculation_state: "OBSERVED", fallback_reason: null },
      ],
      rank: 4,
      strength_availability: "AVAILABLE",
      evidence_quality: "FULL",
      labels: [],
      index_history: [
        { date: "2026-08-10", value: 900.2237886100272, change_pct: -0.2771428571428572 },
        { date: "2026-08-07", value: 902.7256282082043, change_pct: 2.2052747252747253 },
      ],
    },
    market_context: {
      date: "2026-08-10",
      status: "GREEN",
      detail: null,
      indices: [
        { id: "sh", name: "Shanghai", change_pct: 0.67, availability: "AVAILABLE" },
        { id: "hs300", name: "CSI 300", change_pct: 0.16, availability: "AVAILABLE" },
      ],
      weighted_change_pct: 0.3325,
      availability: "AVAILABLE",
      evidence_quality: "FULL",
      history: [],
    },
  };
  const before = structuredClone(input);
  const view = presentation.projectWorkspaceContext(input);
  assert.equal(view.state, "partial");
  assert.equal(view.themeName, "AI Research");
  assert.equal(view.date, "2026-08-10");
  assert.deepEqual(view.points, [
    { date: "2026-08-07", value: 902.7256282082043, change_pct: 2.2052747252747253 },
    { date: "2026-08-10", value: 900.2237886100272, change_pct: -0.2771428571428572 },
  ]);
  assert.notEqual(view.points, input.theme_context.index_history);
  assert.equal(view.currentPointIndex, 1);
  assert.deepEqual(view.strength, { value: 32.54, availability: "AVAILABLE" });
  assert.deepEqual(view.market, { status: "GREEN", weightedChangePct: 0.3325, evidenceQuality: "FULL" });
  assert.deepEqual(view.limitations, ["THEME_HISTORY_PARTIAL"]);
  assert.deepEqual(input, before);
  assert.doesNotMatch(JSON.stringify(view), /confidence|capital|fund|sentiment|breadth|rank|score/i);
});

test("B3 fails closed for missing, partial, or non-current theme context", () => {
  const { projectWorkspaceContext } = loadStandaloneTs(paths.contextPresentation);
  const base = {
    research_date: "2026-08-10",
    theme: { display_name: "AI Research" },
    market_context: null,
    theme_context: null,
  };
  assert.deepEqual(projectWorkspaceContext(base), {
    state: "unavailable",
    themeName: "AI Research",
    date: "2026-08-10",
    points: [],
    currentPointIndex: null,
    themeEvidenceQuality: null,
    strength: null,
    market: null,
    marketEvidenceQuality: null,
    limitations: ["THEME_HISTORY_UNAVAILABLE", "THEME_STRENGTH_UNAVAILABLE", "MARKET_CONTEXT_UNAVAILABLE"],
  });
  const partial = projectWorkspaceContext({
    ...base,
    theme_context: {
      date: "2026-08-09",
      index_value: 101,
      index_change_pct: null,
      index_availability: "AVAILABLE",
      strength_score: 50,
      strength_components: [{ id: "momentum", score: 50, availability: "UNAVAILABLE", calculation_state: "NEUTRAL_FALLBACK", fallback_reason: "missing" }],
      rank: null,
      strength_availability: "UNAVAILABLE",
      evidence_quality: "PARTIAL",
      labels: [],
      index_history: [{ date: "2026-08-09", value: 101, change_pct: null }],
    },
  });
  assert.equal(partial.state, "unavailable");
  assert.equal(partial.currentPointIndex, null);
  assert.equal(partial.strength, null);
  assert.deepEqual(partial.limitations, ["THEME_HISTORY_UNAVAILABLE", "THEME_STRENGTH_UNAVAILABLE", "MARKET_CONTEXT_UNAVAILABLE"]);

  const partialQuality = projectWorkspaceContext({
    research_date: "2026-08-10",
    theme: { display_name: "AI Research" },
    theme_context: {
      date: "2026-08-10",
      index_value: 100,
      index_change_pct: 1,
      index_availability: "AVAILABLE",
      strength_score: 32.54,
      strength_components: [
        { id: "momentum", score: 42, availability: "AVAILABLE", calculation_state: "OBSERVED", fallback_reason: null },
      ],
      rank: 1,
      strength_availability: "AVAILABLE",
      evidence_quality: "PARTIAL",
      labels: [],
      index_history: [{ date: "2026-08-10", value: 100, change_pct: 1 }],
    },
    market_context: {
      date: "2026-08-10",
      status: "GREEN",
      detail: null,
      indices: [],
      weighted_change_pct: 0.25,
      availability: "AVAILABLE",
      evidence_quality: "FULL",
      history: [],
    },
  });
  assert.equal(partialQuality.state, "partial");
  assert.deepEqual(partialQuality.strength, { value: 32.54, availability: "AVAILABLE" });
  assert.deepEqual(partialQuality.limitations, ["THEME_HISTORY_PARTIAL", "THEME_CONTEXT_PARTIAL"]);
});

test("B3 reveal is a finite monotonic visibility window with immediate Reduced Motion final state", () => {
  const { CONTEXT_REVEAL_DURATION_MS, resolveContextRevealFrame } = loadStandaloneTs(paths.contextPresentation);
  assert.ok(CONTEXT_REVEAL_DURATION_MS >= 500 && CONTEXT_REVEAL_DURATION_MS <= 1500);
  assert.deepEqual(resolveContextRevealFrame(0, false), { progress: 0, state: "initial", visibleFraction: 0 });
  assert.deepEqual(resolveContextRevealFrame(0.5, false), { progress: 0.5, state: "revealing", visibleFraction: 0.5 });
  assert.deepEqual(resolveContextRevealFrame(1, false), { progress: 1, state: "final", visibleFraction: 1 });
  assert.deepEqual(resolveContextRevealFrame(-4, false), { progress: 0, state: "initial", visibleFraction: 0 });
  assert.deepEqual(resolveContextRevealFrame(4, false), { progress: 1, state: "final", visibleFraction: 1 });
  assert.deepEqual(resolveContextRevealFrame(Number.NaN, false), { progress: 0, state: "initial", visibleFraction: 0 });
  assert.deepEqual(resolveContextRevealFrame(Number.POSITIVE_INFINITY, false), { progress: 0, state: "initial", visibleFraction: 0 });
  assert.deepEqual(resolveContextRevealFrame(0, true), { progress: 1, state: "final", visibleFraction: 1 });
});

test("V3 owns one shared interactive Theme Strength visualization without primary audit chrome", () => {
  const dashboard = read(paths.dashboard);
  const visual = read(paths.contextVisualization);
  const sharedChart = read("src/components/research-visualizations/theme-strength-chart.tsx");
  const css = read(paths.contextStyles);
  const workspaceCss = read(paths.styles);
  assert.equal(existsSync(paths.contextVisualization), true);
  assert.equal(existsSync(paths.contextStyles), true);
  assert.match(dashboard, /projectSecondaryRelative\(metrics.stock/);
  assert.match(dashboard, /<SecondaryRelative metrics=\{metrics\} relative=\{relative\} locale=\{locale\}/);
  assert.match(dashboard, /data-secondary-screen="relative"[\s\S]*<SecondaryRelative/);
  assert.equal((visual.match(/data-context-visualization-owner/g) ?? []).length, 1);
  assert.doesNotMatch(visual, /data-context-exact-audit|data-context-audit|exactRecords|<table/);
  assert.match(visual, /projectWorkspaceContext\(workspace\)/);
  assert.match(visual, /projectWorkspaceContextInterpretation\(workspace\)/);
  assert.match(visual, /ThemeStrengthChart/);
  assert.doesNotMatch(visual, /<svg/);
  assert.match(sharedChart, /data-theme-strength-point-date[\s\S]*data-theme-strength-point-value/);
  assert.match(visual, /data-context-interpretation/);
  assert.match(sharedChart, /useReducedMotion/);
  assert.match(sharedChart, /keydown/);
  assert.doesNotMatch(visual, /fetch\(|useRouter|useSearchParams|EvidenceGraph/i);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.composition\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /\.question\s*\{[\s\S]*font-size:\s*clamp\(1\.2rem,\s*2vw,\s*1\.75rem\)/);
  assert.match(sharedChart, /if \(reducedMotion\)[\s\S]*clipPath = "none"[\s\S]*opacity = "1"/);
  assert.match(workspaceCss, /overflow-x:\s*(?:clip|hidden)/);
  assert.doesNotMatch(css, /grid-template-columns:\s*repeat\(3/);
  const rawEvidence = read(paths.rawEvidence);
  assert.match(rawEvidence, /<details id="raw-evidence-disclosure"/);
  assert.doesNotMatch(rawEvidence, /<details[^>]*\sopen(?:=|\s|>)/);
  assert.match(rawEvidence, /getWorkspaceCopy\(locale\)\.rawEvidence/);
  assert.equal(digest("src/lib/research-evidence/navigation.ts"), "3CE2D8660AD58FF117496D5A774B580CC0846C7A8EC1A99F142D05A0A381702F");
});

test("B3 browser verifier samples keyframes and natural completion while preserving anchors and exact context data", () => {
  const runner = read(paths.b3BrowserRunner);
  assert.notEqual(runner, "");
  for (const size of ["1440, 900", "390, 844", "360, 800"]) assert.match(runner, new RegExp(size));
  assert.match(runner, /reduced_motion="reduce" if reduced_motion else "no-preference"/);
  assert.match(runner, /def verify_natural_completion/);
  const natural = runner.slice(runner.indexOf("def verify_natural_completion"), runner.indexOf("def main"));
  assert.match(natural, /context\.new_page\(\)/);
  assert.match(natural, /data-context-reveal-state.*final/);
  assert.match(natural, /clipVisibleFraction.*1/);
  assert.match(natural, /firstFrame.*secondFrame/s);
  assert.doesNotMatch(natural, /set_animation_time|\.pause\(|currentTime\s*=/);
  assert.match(runner, /clipVisibleFraction/);
  assert.match(runner, /expected_fractions\s*=\s*\{"initial":\s*0,\s*"mid":\s*0\.5,\s*"final":\s*1\}/);
  assert.match(runner, /questionLineFragments/);
  assert.match(runner, /len\(.*questionLineFragments.*\[-1\].*\)\s*>=\s*4/);
  assert.match(runner, /data-context-record-count/);
  assert.match(runner, /32\.54/);
  assert.match(runner, /0\.3325/);
  assert.match(runner, /collect_anchor_geometry/);
  assert.match(runner, /"afterBack": after_back[\s\S]*after_back == initial_url/);
  assert.match(runner, /"afterForward": after_forward[\s\S]*after_forward == timeline_url/);
  assert.match(runner, /consoleErrors/);
  assert.match(runner, /pageErrors/);
  assert.match(runner, /scrollWidth/);
});

test("A7 projects only current-focus evidence ownership and each item's persisted source refs", () => {
  const presentation = loadStandaloneTs(paths.contextPresentation);
  const input = {
    research_date: "2026-08-10",
    selected_company: {
      subject: { code: "002049", name: "紫光国微", theme: "ai", concepts: ["芯片", "AI"], concept_mapping_availability: "AVAILABLE" },
      evidence_summary: [
        { id: "support-1", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme"] },
        { id: "gap-1", category: "DATA_GAP", text: "Unavailable factors: valuation; neutral fallback values only explain the persisted score.", source_refs: ["missing"] },
      ],
    },
    provenance: [
      { id: "price", source_name: "Price database", logical_resource: "stock_daily", fields: ["ohlcv"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_daily", observed_source_availability: "AVAILABLE" },
      { id: "score", source_name: "Score database", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], availability: "UNAVAILABLE", source_date: "2026-08-10", observed_source: null, observed_source_availability: "UNAVAILABLE" },
      { id: "theme", source_name: "Theme database", logical_resource: "theme_index", fields: ["index_value", "change_pct"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "theme_index", observed_source_availability: "AVAILABLE" },
      { id: "missing", source_name: "Coverage database", logical_resource: "stock_scores", fields: ["factor_scores"], availability: "UNAVAILABLE", source_date: null, observed_source: null, observed_source_availability: "UNAVAILABLE" },
    ],
  };
  const before = structuredClone(input);
  const list = presentation.projectWorkspaceEvidenceList(input);
  assert.deepEqual(list.items.map(({ id, category, state }) => ({ id, category, state })), [
    { id: "support-1", category: "SUPPORT", state: "support" },
  ]);
  assert.deepEqual(list.items[0].sources, [
    { id: "theme", name: "Theme database", date: "2026-08-10", availability: "AVAILABLE" },
  ]);
  assert.deepEqual(list.items.map((item) => item.detail), ["Theme index changed 1.20% on 2026-08-10."]);
  assert.deepEqual(input, before);
  assert.doesNotMatch(JSON.stringify(list), /confidence|weight|causal|candidate|relationship/i);
});

test("A7 fails closed for neutral evidence, missing sources, and empty evidence", () => {
  const { projectWorkspaceEvidenceList } = loadStandaloneTs(paths.contextPresentation);
  const base = {
    research_date: "2026-08-10",
    selected_company: {
      subject: { code: "X", name: "Subject", theme: "theme", concepts: ["must-not-leak"], concept_mapping_availability: "UNAVAILABLE" },
      evidence_summary: [],
    },
    provenance: [],
  };
  const empty = projectWorkspaceEvidenceList(base);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.state, "unavailable");
  const neutral = projectWorkspaceEvidenceList({
    ...base,
    selected_company: {
      ...base.selected_company,
      evidence_summary: [
        { id: "context", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market", "theme"] },
        { id: "constraint", category: "DATA_GAP", text: "Unavailable factors: valuation; neutral fallback values only explain the persisted score.", source_refs: ["unknown"] },
      ],
    },
    provenance: [
      { id: "market", source_name: "market", logical_resource: "market_status", fields: ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "market_status", observed_source_availability: "AVAILABLE" },
      { id: "theme", source_name: "theme", logical_resource: "theme_index", fields: ["index_value", "change_pct"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "theme_index", observed_source_availability: "AVAILABLE" },
    ],
  });
  assert.deepEqual(neutral.items.map((item) => item.state), ["context"]);
  assert.equal(neutral.state, "limited");
  assert.equal(neutral.items[0].unresolvedSourceCount, 0);
  assert.equal(neutral.unprojectableEvidenceCount, 1);
});

test("A7 rejects duplicate evidence ids, provenance ids, and per-item source refs without mutation", () => {
  const { projectWorkspaceEvidenceList } = loadStandaloneTs(paths.contextPresentation);
  const input = {
    research_date: "2026-08-10",
    selected_company: {
      subject: { code: "X", name: "Subject", theme: "theme", concepts: [], concept_mapping_availability: "AVAILABLE" },
      evidence_summary: [
        { id: "same", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548.", source_refs: ["shared", "daily", "shared"] },
        { id: "same", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market"] },
      ],
    },
    provenance: [
      { id: "shared", source_name: "first", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_scores", observed_source_availability: "AVAILABLE" },
      { id: "shared", source_name: "second", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_scores", observed_source_availability: "AVAILABLE" },
      { id: "daily", source_name: "daily", logical_resource: "stock_daily", fields: ["ohlcv"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_daily", observed_source_availability: "AVAILABLE" },
      { id: "market", source_name: "market", logical_resource: "market_status", fields: ["status"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "market_status", observed_source_availability: "AVAILABLE" },
    ],
  };
  const before = structuredClone(input);
  const list = projectWorkspaceEvidenceList(input);
  assert.equal(list.state, "unavailable");
  assert.deepEqual(list.integrity, { duplicateEvidenceIdCount: 1, duplicateProvenanceIdCount: 1, repeatedSourceRefCount: 1 });
  assert.deepEqual(list.items, []);
  assert.equal(list.unprojectableEvidenceCount, 2);
  assert.deepEqual(input, before);
});

test("A7 keeps complete Context as context and degrades explicit neutral or unavailable context", () => {
  const { projectWorkspaceEvidenceList } = loadStandaloneTs(paths.contextPresentation);
  const base = {
    research_date: "2026-08-10",
    selected_company: {
      subject: { code: "X", name: "Subject", theme: "theme", concepts: [], concept_mapping_availability: "AVAILABLE" },
      evidence_summary: [
        { id: "context", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market", "theme"] },
        { id: "neutral-space", category: "CONTEXT", text: "Neutral fallback values explain the current record.", source_refs: ["market"] },
        { id: "neutral-underscore", category: "CONTEXT", text: "NEUTRAL_FALLBACK values explain the current record.", source_refs: ["market"] },
        { id: "neutral-hyphen", category: "CONTEXT", text: "neutral-fallback values explain the current record.", source_refs: ["market"] },
        { id: "not-neutral-fallback", category: "CONTEXT", text: "Neutrality fallback analysis remains observed context.", source_refs: ["market"] },
      ],
    },
    provenance: [
      { id: "market", source_name: "market", logical_resource: "market_status", fields: ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "market_status", observed_source_availability: "AVAILABLE" },
      { id: "theme", source_name: "theme", logical_resource: "theme_index", fields: ["index_value", "change_pct"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "theme_index", observed_source_availability: "AVAILABLE" },
    ],
  };
  const list = projectWorkspaceEvidenceList(base);
  assert.deepEqual(list.items.map((item) => item.state), ["context"]);
  assert.equal(list.unprojectableEvidenceCount, 4);
  assert.equal(list.state, "limited");
  const unavailable = projectWorkspaceEvidenceList({
    ...base,
    selected_company: {
      ...base.selected_company,
      evidence_summary: [{ id: "unavailable", category: "CONTEXT", text: "Market context GREEN; theme index unavailable.", source_refs: ["market"] }],
    },
  });
  assert.deepEqual(unavailable.items, []);
  assert.equal(unavailable.state, "unavailable");
});

test("A7 projects distinct audit-safe reader topics and exact details from each persisted item", () => {
  const { projectWorkspaceEvidenceList } = loadStandaloneTs(paths.contextPresentation);
  const input = {
    research_date: "2026-08-10",
    selected_company: {
      subject: { code: "X", name: "Subject", theme: "theme", concepts: [], concept_mapping_availability: "AVAILABLE" },
      evidence_summary: [
        { id: "rank", category: "CONTEXT", text: "Rank 1/91, rating AAA, persisted score 59.014.", source_refs: ["score"] },
        { id: "factor", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548.", source_refs: ["score", "daily", "theme"] },
        { id: "theme-support", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme"] },
        { id: "context", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market", "theme"] },
        { id: "rules", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["daily", "score"] },
        { id: "gap", category: "DATA_GAP", text: "Unavailable factors: valuation; neutral fallback values only explain the persisted score.", source_refs: ["missing"] },
      ],
    },
    provenance: [
      { id: "score", source_name: "stock_scores", logical_resource: "stock_scores", fields: ["final_score", "rating", "factor_scores"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_scores", observed_source_availability: "AVAILABLE" },
      { id: "daily", source_name: "stock_daily", logical_resource: "stock_daily", fields: ["ohlcv", "change_pct"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "stock_daily", observed_source_availability: "AVAILABLE" },
      { id: "market", source_name: "market_status", logical_resource: "market_status", fields: ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "market_status", observed_source_availability: "AVAILABLE" },
      { id: "theme", source_name: "theme_index", logical_resource: "theme_index", fields: ["index_value", "change_pct"], availability: "AVAILABLE", source_date: "2026-08-10", observed_source: "theme_index", observed_source_availability: "AVAILABLE" },
      { id: "missing", source_name: "research_coverage", logical_resource: "stock_scores", fields: ["factor_scores"], availability: "UNAVAILABLE", source_date: null, observed_source: null, observed_source_availability: "UNAVAILABLE" },
    ],
  };
  const list = projectWorkspaceEvidenceList(input);
  assert.deepEqual(list.items.map((item) => item.semantic), ["themeSupport", "marketBehavior", "priceStructure"]);
  assert.deepEqual(list.items.map((item) => item.detail), input.selected_company.evidence_summary.slice(2, 5).map((item) => item.text));
  assert.equal(list.unprojectableEvidenceCount, 2);
});

test("A7 reveal is deterministic, finite, staggered, and Reduced Motion resolves immediately", () => {
  const { EVIDENCE_LIST_REVEAL_DURATION_MS, resolveEvidenceListRevealFrame } = loadStandaloneTs(paths.contextPresentation);
  assert.ok(EVIDENCE_LIST_REVEAL_DURATION_MS >= 500 && EVIDENCE_LIST_REVEAL_DURATION_MS <= 1500);
  const initial = resolveEvidenceListRevealFrame(0, 5, false);
  const middle = resolveEvidenceListRevealFrame(0.5, 5, false);
  const final = resolveEvidenceListRevealFrame(1, 5, false);
  assert.equal(initial.state, "initial");
  assert.equal(middle.state, "revealing");
  assert.equal(final.state, "final");
  assert.deepEqual(initial.itemProgress, [0, 0, 0, 0, 0]);
  assert.deepEqual(final.itemProgress, [1, 1, 1, 1, 1]);
  assert.ok(middle.itemProgress.every((value, index, values) => index === 0 || value <= values[index - 1]));
  assert.deepEqual(resolveEvidenceListRevealFrame(0, 5, true), final);
});

test("V3 owns one concise accessible evidence group and retires audit-row presentation", () => {
  const list = read(paths.evidenceList);
  const css = read(paths.evidenceListStyles);
  const dashboard = read(paths.dashboard);
  assert.equal(existsSync(paths.evidenceList), true);
  assert.equal(existsSync(paths.evidenceListStyles), true);
  assert.equal(existsSync("src/components/research-workspace/evidence-graph.tsx"), false);
  assert.equal(existsSync("src/components/research-workspace/evidence-graph.module.css"), false);
  assert.equal((list.match(/data-evidence-list-owner/g) ?? []).length, 1);
  assert.match(list, /projectWorkspaceEvidenceList\(workspace\)/);
  assert.match(list, /data-data-state=/);
  assert.match(list, /formatEvidenceReaderFact\(item\.readerFact, locale\)/);
  assert.doesNotMatch(list, /<details|<summary|item\.sources\.map|source_refs|sourceRefs|href="#raw-evidence"/);
  assert.doesNotMatch(list, /<svg|aria-pressed|selected|node|edge|network|connector|Reagraph|fetch\(|useRouter|useSearchParams/i);
  assert.match(list, /IntersectionObserver/);
  assert.match(list, /useReducedMotion/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(css, /repeat\(3|hud|network|particle/i);
  assert.doesNotMatch(dashboard, /data-secondary-supporting-evidence|<EvidenceList|<RawEvidenceMethodology/);
  assert.match(dashboard, /data-secondary-screen="relative"[\s\S]*<SecondaryRelative[\s\S]*data-secondary-screen="relationships"[\s\S]*<SecondaryRelationship/);
  assert.equal((dashboard.match(/<EvidenceList /g) ?? []).length, 0);
});

test("A7 production source contains no retired graph contract", () => {
  const dashboard = read(paths.dashboard);
  const list = read(paths.evidenceList);
  assert.doesNotMatch(dashboard, /EvidenceGraph|evidence-graph|data-evidence-graph/i);
  assert.doesNotMatch(list, /EvidenceGraph|evidence-graph|data-evidence-graph|connector|selected-node/i);
  assert.match(list, /data-evidence-list-reveal-state/);
  assert.match(list, /observer\.disconnect\(\)/);
  assert.equal(existsSync(paths.a7BrowserRunner), true);
  const runner = read(paths.a7BrowserRunner);
  assert.match(runner, /data-evidence-list-owner[\s\S]*data-context-interpretation/);
  assert.match(runner, /graphSelectors:document\.querySelectorAll\('\[data-evidence-graph-owner\],\[data-evidence-node\],\[data-evidence-edge\]'\)\.length/);
});

test("B5 owns one bounded opening sequence without remounting or blocking existing product owners", () => {
  const entrance = read(paths.entrance);
  const shell = read(paths.shell);
  const presentation = read(paths.contextPresentation);
  const css = read(paths.styles);

  assert.notEqual(entrance, "");
  assert.match(entrance, /"use client"/);
  assert.match(entrance, /useReducedMotion/);
  assert.match(entrance, /createWorkspaceEntranceCoordinator\(root\)/);
  assert.match(entrance, /coordinator\.start\(startedAt, reducedMotion\)/);
  assert.match(entrance, /coordinator\.subscribe\(applySnapshot\)/);
  assert.match(entrance, /coordinator\.reconcile\(\)/);
  assert.match(entrance, /coordinator\.requestInteractionSettle\(\)/);
  assert.match(entrance, /applySurfaceProgress\(identityOwner/);
  assert.match(entrance, /applySurfaceProgress\(chartOwner/);
  for (const eventName of ["pointerdown", "keydown"]) {
    assert.match(entrance, new RegExp(`addEventListener\\("${eventName}"`));
    assert.match(entrance, new RegExp(`removeEventListener\\("${eventName}"`));
  }
  assert.doesNotMatch(entrance, /addEventListener\("focusin"|removeEventListener\("focusin"/);
  for (const selector of ["data-price-identity", "data-workspace-primary-chart"]) {
    assert.match(entrance, new RegExp(selector));
  }
  assert.match(entrance, /data-workspace-chart-semantic-state="pending"/);
  assert.match(entrance, /data-workspace-dock-phase="waiting"/);
  assert.match(entrance, /data-workspace-dock-visibility="hidden"/);
  assert.doesNotMatch(entrance, /data-workspace-score|data-evidence-graph-target/);
  assert.match(entrance, /resolveWorkspaceEntranceMode\(window\.location\.hash, reducedMotion\)/);
  assert.match(entrance, /===\s*"stable"[\s\S]*coordinator\.requestInteractionSettle\(\)/);
  assert.doesNotMatch(entrance, /\.animate\(|completeWorkspaceEntrance|setTimeout|scrollIntoView|\.focus\(|pointerEvents|inert|style\.display\s*=|style\.visibility\s*=|InteractivePriceActivity|ContextVisualization|EvidenceGraph/);
  assert.match(presentation, /WORKSPACE_ENTRANCE_DURATION_MS\s*=\s*(?:800|9\d\d|1[0-2]\d\d|1300)/);
  assert.match(presentation, /klineProgress\s*>=\s*0\.65[\s\S]*volumeProgress\s*>=\s*0\.35/);
  assert.match(css, /data-workspace-chart-semantic-state="pending"[\s\S]*\.analysis[\s\S]*opacity:\s*0/);
  assert.match(css, /data-workspace-dock-visibility="hidden"[\s\S]*\.analysis[\s\S]*visibility:\s*hidden[\s\S]*pointer-events:\s*none/);
  assert.match(shell, /<WorkspaceEntrance>[\s\S]*data-workspace-shell-frame[\s\S]*<\/WorkspaceEntrance>/);
  assert.equal((shell.match(/<WorkspaceEntrance>/g) ?? []).length, 1);
  assert.match(css, /\.evidenceScreen\s*\{[\s\S]*?scroll-margin-top:\s*0/);
});

test("V3 renders Related Opportunities after Timeline in the single evidence screen", () => {
  const related = read(paths.relatedCandidates);
  const dashboard = read(paths.dashboard);
  const css = read(paths.styles);

  assert.notEqual(related, "");
  assert.match(related, /projectWorkspaceRelatedCandidates\(workspace, locale\)/);
  assert.match(related, /<section[\s\S]*<ol[\s\S]*items\.map/);
  assert.match(related, /<Link[\s\S]*href=\{item\.href\}/);
  assert.match(related, /key=\{item\.code\}/);
  assert.doesNotMatch(related, /<table|recommend|top pick|推荐|首选/i);
  assert.match(dashboard, /data-secondary-screen="relationships"[\s\S]*<SecondaryRelationship[\s\S]*<KeyEvents/);
  assert.equal((dashboard.match(/<RelatedCandidates/g) ?? []).length, 0);
  assert.match(dashboard, /rule_events.filter\(event=>event.source_refs.length>0\).length>=2/);
  assert.match(css, /\.relatedCandidateLink[\s\S]*min-height:\s*44px/);
  assert.match(css, /\.relatedCandidateLink:focus-visible/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.relatedCandidateItem/);
  assert.doesNotMatch(css, /\.relatedCandidates[\s\S]*repeat\(3/);
});

test("V3 keeps Theme, Evidence, Timeline, and Related interactions isolated without legacy continuity chrome", () => {
  assert.match(read(paths.priceChart), /WORKSPACE_ANALYSIS_CHART_EVENT[\s\S]*resolveWorkspaceAnalysisChartRange/);
  assert.match(read(paths.contextVisualization), /data-context-visualization-owner[\s\S]*data-context-interpretation/);
  assert.match(read(paths.evidenceList), /data-evidence-list-owner[\s\S]*data-data-state/);
  const timeline = read("src/components/research-dashboard/key-events.tsx");
  assert.match(timeline, /data-key-events[\s\S]*data-data-state/);
  assert.match(timeline, /resolveKeyEventChartTarget\(event\.date, researchDate, inspectableDates\)/);
  assert.match(timeline, /data-timeline-action-date=\{chartTarget\.date\}/);

  const dashboard = read(paths.dashboard);
  assert.doesNotMatch(dashboard, /WorkspaceTimelineRelatedContinuity|timeline-related|data-context-audit/);
});
