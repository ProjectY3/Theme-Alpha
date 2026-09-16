import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { assertMobileFocusPaddingOwnership } from "./dev-b-contract-guards.mjs";

const read = (path) => readFileSync(path, "utf8");
const helperPath = "src/components/homepage-jawad/theme-explorer.ts";
const chartPath = "src/components/homepage-jawad/theme-explorer-chart.tsx";
const sharedChartPath = "src/components/research-visualizations/theme-strength-chart.tsx";
const sharedChartStylesPath = "src/components/research-visualizations/theme-strength-chart.module.css";
const stagePath = "src/components/homepage-jawad/market-signal-stage.tsx";
const stylesPath = "src/components/homepage-jawad/jawad-homepage.module.css";

async function loadHelper() {
  assert.equal(existsSync(helperPath), true, "A3 must expose a pure Theme Explorer projection helper");
  const javascript = ts.transpileModule(read(helperPath), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
}

const history = Array.from({ length: 60 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 5, 28 + index)).toISOString().slice(0, 10),
  value: 100 + index * 0.5,
  change_pct: index === 0 ? null : 0.5,
}));

test("A3 maps only an exact finite 60-point history into Lightweight Charts data", async () => {
  const helper = await loadHelper();
  const series = helper.projectThemeExplorerSeries(history);

  assert.equal(series.length, 60);
  assert.deepEqual(series[0], { time: history[0].date, value: history[0].value });
  assert.deepEqual(series.at(-1), { time: history.at(-1).date, value: history.at(-1).value });
  assert.deepEqual(helper.projectThemeExplorerSeries(history.slice(0, 59)), []);
  assert.deepEqual(helper.projectThemeExplorerSeries(history.map((point, index) => index === 4 ? { ...point, value: Number.NaN } : point)), []);
  assert.deepEqual(helper.projectThemeExplorerSeries(history.map((point, index) => index === 4 ? { ...point, date: history[3].date } : point)), []);
});

test("A3 reveal starts as a finite feed while Reduced Motion is immediately final", async () => {
  const helper = await loadHelper();
  const series = helper.projectThemeExplorerSeries(history);

  assert.deepEqual(helper.resolveThemeExplorerInitialSeries(series, false), series.slice(0, 1));
  assert.deepEqual(helper.resolveThemeExplorerInitialSeries(series, true), series);
});

test("A3 reveal waits at Stage 0, starts once at Stage 1, and never restarts on re-entry", async () => {
  const helper = await loadHelper();

  assert.equal(helper.resolveThemeExplorerRevealCommand(false, 0, false), "WAIT");
  assert.equal(helper.resolveThemeExplorerRevealCommand(false, 1, false), "START");
  assert.equal(helper.resolveThemeExplorerRevealCommand(true, 2, false), "NONE");
  assert.equal(helper.resolveThemeExplorerRevealCommand(true, 1, false), "NONE");
  assert.equal(helper.resolveThemeExplorerRevealCommand(false, 0, true), "FINAL");
  assert.equal(helper.resolveThemeExplorerRevealCommand(false, 1, true), "FINAL");

  let started = false;
  let starts = 0;
  for (const activeStage of [0, 1, 2, 1]) {
    const command = helper.resolveThemeExplorerRevealCommand(started, activeStage, false);
    if (command === "START") {
      starts += 1;
      started = true;
    }
  }
  assert.equal(starts, 1);
});

test("A3 stable reveal commits all 60 points before the visual clip and restores final state on interruption", async () => {
  const helper = await loadHelper();
  const startOrder = [];
  helper.startThemeExplorerStableReveal(
    () => startOrder.push("full-60"),
    () => startOrder.push("visual-reveal"),
  );
  assert.deepEqual(startOrder, ["full-60", "visual-reveal"]);

  const interrupted = [];
  helper.settleThemeExplorerStableReveal(
    () => interrupted.push("cancel-reveal"),
    () => interrupted.push("full-60"),
  );
  assert.deepEqual(interrupted, ["cancel-reveal", "full-60"]);
});

test("A3 formats axis dates explicitly through the Homepage locale owner", async () => {
  const helper = await loadHelper();

  assert.equal(helper.formatThemeExplorerAxisTime("2026-08-10", "zh"), "8月10日");
  assert.equal(helper.formatThemeExplorerAxisTime({ year: 2026, month: 8, day: 10 }, "en"), "Aug 10");
  assert.doesNotMatch(helper.formatThemeExplorerAxisTime("2026-08-10", "en"), /[年月日]/);
});

test("A3 formats Lightweight Charts string and BusinessDay times as real dates", async () => {
  const helper = await loadHelper();

  assert.equal(helper.formatThemeExplorerTime("2026-08-10"), "2026-08-10");
  assert.equal(helper.formatThemeExplorerTime({ year: 2026, month: 8, day: 10 }), "2026-08-10");
  assert.equal(helper.formatThemeExplorerTime(null), "");
});

test("A3 owns one professional responsive chart with axes, crosshair, tooltip, current point, and cleanup", () => {
  assert.equal(existsSync(chartPath), true, "A3 must add the bounded chart owner");
  const chart = read(chartPath);
  const shared = read(sharedChartPath);
  const sharedStyles = read(sharedChartStylesPath);
  const styles = read(stylesPath);

  assert.match(chart, /ThemeStrengthChart/);
  assert.match(chart, /useSyncExternalStore/);
  assert.match(chart, /subscribeToJawadStageProgress/);
  assert.match(chart, /getJawadActiveStageSnapshot/);
  assert.doesNotMatch(chart, /createChart|lightweight-charts|subscribeCrosshairMove/);
  assert.match(shared, /import\("lightweight-charts"\)/);
  assert.match(shared, /createChart\(/);
  assert.match(shared, /LineSeries/);
  assert.match(shared, /timeScale:[\s\S]*visible:\s*true/);
  assert.match(shared, /rightPriceScale:[\s\S]*visible:\s*true/);
  assert.match(shared, /crosshair:[\s\S]*vertLine:[\s\S]*visible:\s*true[\s\S]*horzLine:[\s\S]*visible:\s*false/);
  assert.match(shared, /subscribeCrosshairMove\(/);
  assert.match(shared, /data-theme-tooltip/);
  assert.match(shared, /createSeriesMarkers\(/);
  assert.match(shared, /ResizeObserver/);
  assert.match(shared, /chart\.remove\(\)/);
  assert.match(shared, /unsubscribeCrosshairMove/);
  assert.match(shared, /removeEventListener/);
  assert.match(shared, /inspectedRef/);
  assert.doesNotMatch(shared.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[[^\]]*\]\);/)?.[0] ?? "", /\binspected\b[^R]/);
  assert.match(sharedStyles, /\.tooltip\s*\{[\s\S]*pointer-events:\s*none/);
  assert.match(styles, /\.themeExplorerChart\s*\{[\s\S]*position:\s*relative/);
  assert.match(styles, /\.themeStrengthRegion::before\s*\{[\s\S]*radial-gradient[\s\S]*pointer-events:\s*none/);
  assert.doesNotMatch(styles.match(/\.themeStrengthRegion::before\s*\{[\s\S]*?\}/)?.[0] ?? "", /border|border-radius/);
});

test("DEV-B exposes one truth-gated Theme Context intelligence contract", () => {
  const stage = read(stagePath);
  const presentation = read("src/lib/research-dashboard/unified-home-presentation.ts");

  assert.match(stage, /data-theme-context-intelligence/);
  assert.match(stage, /signal\.intelligence\.sections\.map/);
  assert.match(stage, /\{signal\.intelligence\.title\}/);
  assert.doesNotMatch(stage, /<select|<option|combobox|dropdown/i);
  assert.equal((stage.match(/data-ai-section/g) ?? []).length, 0);
  assert.equal((stage.match(/data-theme-indicator/g) ?? []).length, 0);
  assert.match(stage, /data-capability-state=\{section\.state\}/);
  assert.match(stage, /\{signal\.themeLabel\}/, "the selected truthful theme identity must be visible");
  assert.doesNotMatch(stage, /\{signal\.intelligence\.kicker\}/, "Theme Context must not be repeated as both kicker and title");
  assert.match(stage, /section\.summary \? \(/);
  assert.doesNotMatch(stage, /href="?#research-subjects"?/);
  assert.match(presentation, /themeContextTitle:\s*"主题背景"/);
  assert.match(presentation, /themeContextTitle:\s*"Theme Context"/);
  assert.doesNotMatch(stage, /BUY|SELL|推荐|排行|Score|Ranking/i);
});

test("DEV-B renders one Theme Context intelligence surface and one supporting chart without report cards", () => {
  const stage = read(stagePath);
  const styles = read(stylesPath);

  assert.equal((stage.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.equal((stage.match(/data-theme-context-supporting-chart/g) ?? []).length, 1);
  assert.match(stage, /signal\.intelligence\.sections\.map/);
  assert.match(stage, /section\.summary \? \(/);
  assert.equal((stage.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.doesNotMatch(stage, /data-ai-interpretation|data-ai-section|themeProductFocus|themeMeasuredIdentity|themeCoverageNote|themeSubjectLinks|themeResearchLink/);
  assert.doesNotMatch(stage, /signal\.(?:subjects|interpretation|productFocusLabel|usableThemes)/);
  assert.doesNotMatch(stage, /Theme Strength|主题强度|signal\.title/);
  assert.doesNotMatch(stage, /<canvas\b|<select\b|<option\b|onClick|scrollIntoView/);
  assert.match(styles, /\.themeContextIntelligence\s*\{[\s\S]*border-top:/);
  assert.match(styles, /\.themeContextRow\s*\{[\s\S]*grid-template-columns:/);
  assert.doesNotMatch(styles.match(/\.themeContextRow\s*\{[\s\S]*?\}/)?.[0] ?? "", /border-radius|box-shadow/);
  const mobile = styles.slice(styles.indexOf("@media (max-width: 47.99rem)"));
  assert.match(mobile, /\.happeningComposition\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(mobile, /\.themeContextRow\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test("DEV-B mobile keeps one compact single-column intelligence flow above the fixed Rail", () => {
  const stage = read(stagePath);
  const styles = read(stylesPath);
  const mobileStart = styles.indexOf("@media (max-width: 47.99rem)");
  const mobileEnd = styles.indexOf("@media (max-width: 47.99rem) and", mobileStart);
  const mobile = styles.slice(mobileStart, mobileEnd);
  const intelligence = mobile.match(/\.themeContextIntelligence\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  const row = mobile.match(/\.themeContextRow\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  const compactDisconnected = mobile.match(/\.themeContextRow\[data-capability-state=["']NOT_CONNECTED["']\]\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";

  assert.equal((stage.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.equal((stage.match(/data-theme-context-section/g) ?? []).length, 1);
  assert.match(intelligence, /width:\s*100%/);
  assert.match(row, /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(row, /border-radius|box-shadow/);
  assert.match(compactDisconnected, /padding-block:\s*0\.2rem/, "disconnected rows must use the approved compact treatment");
  assert.doesNotMatch(mobile, /overflow-y:\s*(?:auto|scroll)/, "Stage 2 must not introduce nested vertical scrolling");
  assert.doesNotMatch(mobile, /display:\s*none[\s\S]*?(?:key-risks|next-validation)|(?:key-risks|next-validation)[\s\S]*?display:\s*none/i, "final truthful rows must never be hidden");
  assertMobileFocusPaddingOwnership(styles);
});

test("DEV-B rejects every later focus-stage padding override including important forms", () => {
  const styles = read(stylesPath);
  const properties = ["padding", "padding-top", "padding-bottom", "padding-block", "padding-block-start", "padding-block-end"];
  for (const property of properties) {
    for (const important of [false, true]) {
      const selector = important ? ".root .focusStage" : ".focusStage";
      const mutated = `${styles}\n${selector} { ${property}: 0${important ? " !important" : ""}; }\n`;
      assert.throws(
        () => assertMobileFocusPaddingOwnership(mutated),
        /later equal-or-higher-priority focus-stage padding override is forbidden/,
        `${property}${important ? " !important" : ""} must be rejected`,
      );
    }
  }
});

test("DEV-B rejects compound, qualified, case-varied, and selector-list focus-stage overrides", () => {
  const styles = read(stylesPath);
  const badOverrides = [
    ".stageScaffold.focusStage { padding-block: 0 !important; }",
    "section.focusStage { padding-bottom: 0 !important; }",
    ".focusStage { Padding-Block: 0 !important; }",
    ".stageScaffold.focusStage:hover, section.focusStage:focus-within { padding-top: 0 !important; }",
  ];

  for (const override of badOverrides) {
    assert.throws(
      () => assertMobileFocusPaddingOwnership(`${styles}\n${override}\n`),
      /later equal-or-higher-priority focus-stage padding override is forbidden/,
      `${override} must be rejected`,
    );
  }
});

test("DEV-B permits a later focus-stage padding rule confined to desktop-only media", () => {
  const styles = read(stylesPath);
  const desktopOnly = `${styles}\n@media (min-width: 64rem) {\n  .stageScaffold.focusStage:hover { padding-block: 0 !important; }\n}\n`;
  assert.doesNotThrow(() => assertMobileFocusPaddingOwnership(desktopOnly));
});

test("DEV-B stylesheet contains none of the retired Stage 2 shadow selectors", () => {
  const styles = read(stylesPath);
  assert.doesNotMatch(styles, /\.marketSignalSurface|\.marketSignalFooter|\.marketSignalLimited|\.marketSignalTheme/);
});

test("DEV-B programmatic chart focus uses bounded heading feedback instead of a whole-region outline", () => {
  const styles = read(stylesPath);
  const rootFocus = styles.match(/\.themeStrengthRegion:focus-visible\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const headingFocus = styles.match(/\.themeStrengthRegion:focus-visible\s+h2\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(rootFocus, /outline:\s*none/);
  assert.match(headingFocus, /text-decoration|box-shadow|outline/);
  assert.doesNotMatch(rootFocus, /outline:\s*[1-9]/, "the whole chart region must not receive a heavy outline");
});
