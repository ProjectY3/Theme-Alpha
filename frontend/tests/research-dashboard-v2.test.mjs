import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  HEADER_SECTION_CONTRACT,
  HERO_STAGE_SECTION_CONTRACT,
  HOME_SECTION_IDS,
  buildHomeSectionHref,
  buildStockDetailHref,
  resolveLegacyRoute,
} from "../.test-build/research-dashboard-v2/research-dashboard/navigation.js";
import {
  projectChartChronology,
  projectInspectionSnapshot,
  resolveInspectionChartIndex,
  resolveInspectionDate,
  resolveDetailMode,
  withInspectionDate,
  withoutInspectionDate,
} from "../.test-build/research-dashboard-v2/research-dashboard/inspection.js";
import * as inspectionModule from "../.test-build/research-dashboard-v2/research-dashboard/inspection.js";
import {
  projectPriceMarketStructure,
} from "../.test-build/research-dashboard-v2/research-evidence/price-presentation.js";
import {
  STOCK_DETAIL_FOCUS_REQUEST_EVENT,
  buildEvidenceHref,
  buildRankingItemHref,
  requestSameHashDetailFocus,
} from "../.test-build/research-dashboard-v2/research-evidence/navigation.js";
import * as evidenceNavigationModule from "../.test-build/research-dashboard-v2/research-evidence/navigation.js";
import {
  HOME_NAV_ITEMS,
  buildHeaderHomeLinks,
  buildHeroHomeLinks,
  buildHomepageRequestKey,
  projectHomepageRequestState,
  projectHomepageSectionOwners,
  projectHeroProof,
  projectResearchEngineState,
  projectHomepageWorkspace,
  resolveHomepageContext,
  resolveHomepageLinkFocusTarget,
  resolveHomepageStateFocusTarget,
  resolveHomepageFocusBehavior,
  announceHomepageLinkFocus,
} from "../.test-build/research-dashboard-v2/research-dashboard/homepage.js";
import {
  beginEvidenceRequest,
  cancelEvidenceRequest,
  initialEvidenceRequestState,
  reduceEvidenceRequest,
  shouldApplyRequestSuccessFocus,
  shouldScheduleRequestStateFocus,
} from "../.test-build/research-dashboard-v2/research-evidence/request-machine.js";
import {
  projectEvidenceOverview,
  projectResearchSubject,
  researchSubjectHref,
  resolveLegacyPageRoute,
} from "../.test-build/research-dashboard-v2/research-dashboard/home-presentation.js";
import {
  STOCK_DETAIL_MODULE_IDS,
  projectMarketStatusTrajectory,
  projectEngineScore,
  projectRawEvidenceAudit,
  projectResearchExplanation,
  projectThemeIndexTrend,
  projectThemeStrengthSummary,
  resolveStockDetailAnchor,
} from "../.test-build/research-dashboard-v2/research-dashboard/stock-presentation.js";
import * as stockPresentationModule from "../.test-build/research-dashboard-v2/research-dashboard/stock-presentation.js";
import {
  projectKeyEvents,
} from "../.test-build/research-dashboard-v2/research-dashboard/key-events.js";
import {
  projectRankingDistribution,
} from "../.test-build/research-dashboard-v2/research-evidence/ranking-distribution.js";

const date = "2026-08-10";

const timelineFact = (label, value, unit = null) => ({ label, value, unit });

function keyEventWorkspace() {
  const price = {
    id: `price-${date}`,
    date,
    type: "PRICE",
    title: "Persisted price snapshot",
    facts: [
      timelineFact("change_pct", -1, "percent"),
      timelineFact("volume", 999999999, "volume"),
      timelineFact("turnover", 99, "percent"),
    ],
    source_refs: ["shared-source"],
  };
  return {
    research_date: date,
    selected_company: {
      rule_evaluations: [
        { id: "SINGLE_DAY_DRAWDOWN", result: "TRIGGERED" },
        { id: "THREE_DAY_DRAWDOWN", result: "NOT_TRIGGERED" },
      ],
      rule_events: [
        { id: "persisted-signal-2", date: "2026-08-09", type: "research-event", severity: "WARNING", content: "Second persisted event", evidence_quality: "PARTIAL", source_refs: ["event-2"] },
        { id: "persisted-signal-1", date: date, type: "research-event", severity: "INFO", content: "First persisted event", evidence_quality: "FULL", source_refs: ["shared-source"] },
      ],
      timeline: [
        price,
        { id: `score-${date}`, date, type: "SCORE", title: "Persisted score snapshot", facts: [timelineFact("final_score", 61, "score"), timelineFact("rating", "AAA")], source_refs: ["score-new"] },
        { id: `theme-${date}`, date, type: "THEME", title: "Persisted theme context", facts: [timelineFact("theme_index", 111, "index"), timelineFact("theme_strength", 63, "score")], source_refs: ["theme-new"] },
        { id: "event-persisted-signal-1", date, type: "RULE_EVENT", title: "Persisted research event", facts: [timelineFact("event", "First persisted event")], source_refs: ["shared-source"] },
        { id: "event-derived-rule", date, type: "RULE_EVENT", title: "Derived evaluation", facts: [timelineFact("result", "TRIGGERED")], source_refs: ["rule_evaluations"] },
        { id: "score-2026-08-09", date: "2026-08-09", type: "SCORE", title: "Persisted score snapshot", facts: [timelineFact("final_score", 60, "score"), timelineFact("rating", "AA")], source_refs: ["score-old"] },
        { id: "theme-2026-08-09", date: "2026-08-09", type: "THEME", title: "Persisted theme context", facts: [timelineFact("theme_index", 109, "index"), timelineFact("theme_strength", 63, "score")], source_refs: ["theme-old"] },
        { id: "event-persisted-signal-2", date: "2026-08-09", type: "RULE_EVENT", title: "Persisted research event", facts: [timelineFact("event", "Second persisted event")], source_refs: ["event-2"] },
        { id: "score-2026-08-08", date: "2026-08-08", type: "SCORE", title: "Persisted score snapshot", facts: [timelineFact("final_score", 59, "score"), timelineFact("rating", "A")], source_refs: ["score-oldest"] },
        { id: "theme-2026-08-08", date: "2026-08-08", type: "THEME", title: "Persisted theme context", facts: [timelineFact("theme_index", 109, "index"), timelineFact("theme_strength", 61, "score")], source_refs: ["theme-oldest"] },
      ],
    },
  };
}

const rankingItems = [
  { rank: 1, code: "002049", name: "Subject A", final_score: 59.014, rating: "AAA", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: [] },
  { rank: 2, code: "688008", name: "Subject B", final_score: 57.25, rating: "AA", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: [] },
  { rank: 3, code: "300001", name: "Subject C", final_score: 57.25, rating: "AA", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: [] },
];

const priceItem = (date, close, source = `stock-daily-${date}`) => ({
  id: `price-${date}`,
  date,
  type: "PRICE",
  title: "Persisted price snapshot",
  facts: [
    { label: "open", value: close - 1, unit: "price" },
    { label: "high", value: close + 1, unit: "price" },
    { label: "low", value: close - 2, unit: "price" },
    { label: "close", value: close, unit: "price" },
    { label: "volume", value: close * 1000, unit: "volume" },
    { label: "amount", value: close * 10000, unit: "amount" },
    { label: "change_pct", value: 1.25, unit: "percent" },
    { label: "turnover", value: 2.5, unit: "percent" },
  ],
  source_refs: [source],
});

const timelineRecord = (type, recordDate, suffix = type.toLowerCase()) => ({
  id: `${suffix}-${recordDate}`,
  date: recordDate,
  type,
  title: `${type} record`,
  facts: [{ label: `${suffix}_value`, value: recordDate, unit: null }],
  source_refs: [`${suffix}-source-${recordDate}`],
});

function inspectionWorkspace() {
  const researchDate = "2026-08-10";
  return {
    research_date: researchDate,
    market_context: { date: researchDate, status: "GREEN", availability: "AVAILABLE" },
    selected_company: {
      price: { date: researchDate },
      score: { date: researchDate },
      rule_events: [{ id: "persisted-signal-1", date: "2026-08-08" }],
      timeline: [
        priceItem(researchDate, 68),
        timelineRecord("SCORE", researchDate, "score"),
        timelineRecord("THEME", researchDate, "theme"),
        priceItem("2026-08-09", 67),
        priceItem("2026-08-08", 66),
        timelineRecord("SCORE", "2026-08-08", "score"),
        timelineRecord("THEME", "2026-08-08", "theme"),
        { ...timelineRecord("RULE_EVENT", "2026-08-08", "event-persisted-signal-1"), id: "event-persisted-signal-1" },
        { ...timelineRecord("RULE_EVENT", "2026-08-08", "event-derived"), id: "event-derived" },
      ],
    },
  };
}

test("linked inspection uses only exact same-date persisted records", () => {
  const workspace = inspectionWorkspace();
  const price = projectPriceMarketStructure(workspace.selected_company.timeline);
  assert.equal(price.state, "available");

  const current = projectInspectionSnapshot(workspace, price, null);
  assert.deepEqual({ mode: current.mode, date: current.date, price: current.price?.date, score: current.scoreRecord?.date, theme: current.themeRecord?.date, market: current.marketContext?.date }, {
    mode: "CURRENT_SNAPSHOT", date: "2026-08-10", price: "2026-08-10", score: "2026-08-10", theme: "2026-08-10", market: "2026-08-10",
  });

  const completeHistorical = projectInspectionSnapshot(workspace, price, "2026-08-08");
  assert.equal(completeHistorical.mode, "HISTORICAL_INSPECTION");
  assert.equal(completeHistorical.price?.date, "2026-08-08");
  assert.equal(completeHistorical.scoreRecord?.date, "2026-08-08");
  assert.equal(completeHistorical.themeRecord?.date, "2026-08-08");
  assert.equal(completeHistorical.marketContext, null);
  assert.deepEqual(completeHistorical.eventRecords.map((item) => item.id), ["event-persisted-signal-1"]);
  assert.deepEqual(completeHistorical.missing, ["MARKET"]);

  const priceOnly = projectInspectionSnapshot(workspace, price, "2026-08-09");
  assert.equal(priceOnly.price?.date, "2026-08-09");
  assert.equal(priceOnly.scoreRecord, null);
  assert.equal(priceOnly.themeRecord, null);
  assert.equal(priceOnly.marketContext, null);
  assert.deepEqual(priceOnly.eventRecords, []);
  assert.deepEqual(priceOnly.missing, ["SCORE", "THEME", "MARKET"]);
  assert.notEqual(priceOnly.scoreRecord?.date, workspace.research_date);
});

test("inspection snapshot defensively clones nested market context", () => {
  const workspace = inspectionWorkspace();
  workspace.market_context = {
    date: "2026-08-10",
    status: "GREEN",
    detail: "Persisted market state",
    indices: [{ id: "sh", name: "Shanghai", change_pct: 0.3, availability: "AVAILABLE" }],
    weighted_change_pct: 0.3,
    availability: "AVAILABLE",
    evidence_quality: "FULL",
    history: [{ date: "2026-08-09", status: "YELLOW" }],
  };
  const price = projectPriceMarketStructure(workspace.selected_company.timeline);
  const snapshot = projectInspectionSnapshot(workspace, price, null);
  assert.notEqual(snapshot.marketContext, workspace.market_context);
  assert.notEqual(snapshot.marketContext.indices, workspace.market_context.indices);
  assert.notEqual(snapshot.marketContext.history, workspace.market_context.history);
  snapshot.marketContext.indices[0].name = "mutated";
  snapshot.marketContext.history[0].status = "RED";
  assert.equal(workspace.market_context.indices[0].name, "Shanghai");
  assert.equal(workspace.market_context.history[0].status, "YELLOW");
});

test("inspection preserves all real OHLC records in backend order and source identity", () => {
  const timeline = Array.from({ length: 58 }, (_, index) => {
    const pointDate = new Date(Date.UTC(2026, 7, 10 - index)).toISOString().slice(0, 10);
    return priceItem(pointDate, 100 - index, `source-${index}`);
  });
  const projection = projectPriceMarketStructure(timeline);
  assert.equal(projection.state, "available");
  assert.equal(projection.points.length, 58);
  assert.deepEqual(projection.points.map((point) => point.date), timeline.map((item) => item.date));
  assert.deepEqual(projection.points.map((point) => point.close), timeline.map((item) => item.facts.find((fact) => fact.label === "close").value));
  assert.deepEqual(projection.points.map((point) => point.sourceRefs), timeline.map((item) => item.source_refs));

  const chartPoints = projectChartChronology(projection.points);
  assert.equal(chartPoints.length, 58);
  assert.deepEqual(chartPoints.map((point) => point.date), [...timeline].reverse().map((item) => item.date));
  assert.deepEqual(
    chartPoints.map((point) => [point.date, point.open, point.high, point.low, point.close, point.volume, point.amount, point.changePct, point.turnover, point.sourceRefs]),
    [...projection.points].reverse().map((point) => [point.date, point.open, point.high, point.low, point.close, point.volume, point.amount, point.changePct, point.turnover, point.sourceRefs]),
  );
  assert.deepEqual(projection.points.map((point) => point.date), timeline.map((item) => item.date));
});

test("inspection rejects malformed future and non-persisted dates without nearest fallback", () => {
  const dates = ["2026-08-10", "2026-08-09", "2026-08-08"];
  assert.equal(resolveInspectionDate("2026-08-10", null, dates), null);
  assert.equal(resolveInspectionDate("2026-08-10", "2026-08-10", dates), null);
  assert.equal(resolveInspectionDate("2026-08-10", "2026-08-09", dates), "2026-08-09");
  assert.equal(resolveInspectionDate("2026-08-10", "bad-date", dates), null);
  assert.equal(resolveInspectionDate("2026-08-10", "2026-08-11", dates), null);
  assert.equal(resolveInspectionDate("2026-08-10", "2026-08-07", dates), null);
});

test("chart keyboard navigation has one bounded roving owner", () => {
  assert.equal(resolveInspectionChartIndex(4, 1, "ArrowLeft"), 0);
  assert.equal(resolveInspectionChartIndex(4, 1, "ArrowRight"), 2);
  assert.equal(resolveInspectionChartIndex(4, 0, "ArrowLeft"), 0);
  assert.equal(resolveInspectionChartIndex(4, 3, "ArrowRight"), 3);
  assert.equal(resolveInspectionChartIndex(4, 2, "Home"), 0);
  assert.equal(resolveInspectionChartIndex(4, 1, "End"), 3);
  assert.equal(resolveInspectionChartIndex(0, 0, "End"), -1);
  assert.equal(resolveInspectionChartIndex(4, 1, "Enter"), 1);
});

test("chart keyboard navigation follows the chronological screen axis", () => {
  const backendDescending = [
    priceItem("2026-08-10", 68),
    priceItem("2026-08-09", 67),
    priceItem("2026-08-08", 66),
  ];
  const projection = projectPriceMarketStructure(backendDescending);
  assert.equal(projection.state, "available");
  assert.equal(typeof inspectionModule.resolveInspectionChartDate, "function");
  const resolve = inspectionModule.resolveInspectionChartDate;
  assert.equal(resolve(projection.points, "2026-08-09", "ArrowRight"), "2026-08-10");
  assert.equal(resolve(projection.points, "2026-08-09", "ArrowLeft"), "2026-08-08");
  assert.equal(resolve(projection.points, "2026-08-09", "Home"), "2026-08-08");
  assert.equal(resolve(projection.points, "2026-08-09", "End"), "2026-08-10");
  assert.equal(resolve(projection.points, "2026-08-09", "Enter"), "2026-08-09");
  assert.deepEqual(backendDescending.map((point) => point.date), ["2026-08-10", "2026-08-09", "2026-08-08"]);
});

test("pinned inspection marker stays independent from transient preview", () => {
  assert.equal(typeof inspectionModule.projectInspectionChartState, "function");
  const points = [
    priceItem("2026-08-10", 68),
    priceItem("2026-08-09", 67),
    priceItem("2026-08-08", 66),
  ];
  const projection = projectPriceMarketStructure(points);
  assert.equal(projection.state, "available");
  const project = inspectionModule.projectInspectionChartState;
  const preview = project(projection.points, "2026-08-09", "2026-08-08");
  assert.equal(preview.pinnedPoint.date, "2026-08-09");
  assert.equal(preview.previewPoint.date, "2026-08-08");
  assert.equal(preview.activePoint.date, "2026-08-08");
  assert.deepEqual(preview.pinnedMarker, {
    id: "pinned-2026-08-09",
    time: "2026-08-09",
    position: "belowBar",
    shape: "arrowUp",
    color: "#0e7490",
    text: "Pinned 2026-08-09",
    size: 1.5,
  });
  const restored = project(projection.points, "2026-08-09", null);
  assert.equal(restored.activePoint.date, "2026-08-09");
  assert.deepEqual(restored.pinnedMarker, preview.pinnedMarker);
  const invalid = project(projection.points, "2026-07-01", "2026-08-08");
  assert.equal(invalid.pinnedPoint, null);
  assert.equal(invalid.pinnedMarker, null);
  assert.equal(invalid.activePoint.date, "2026-08-08");
  const sameDatePreview = project(projection.points, "2026-08-09", "2026-08-09");
  assert.equal(sameDatePreview.previewPoint, null);
  assert.equal(sameDatePreview.activePoint.date, "2026-08-09");
});

test("crosshair callbacks update preview only after genuine pointer intent", () => {
  assert.equal(typeof inspectionModule.resolveCrosshairPreviewDate, "function");
  const resolve = inspectionModule.resolveCrosshairPreviewDate;
  assert.equal(resolve("2026-08-10", false), null);
  assert.equal(resolve("2026-08-10", true), "2026-08-10");
  assert.equal(resolve(null, true), null);
});

test("chart keyboard decisions preserve every modified native activation", () => {
  assert.equal(typeof inspectionModule.resolveInspectionChartKeyDecision, "function");
  const decide = inspectionModule.resolveInspectionChartKeyDecision;
  const plain = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
  assert.equal(decide("ArrowRight", plain), "MOVE");
  assert.equal(decide("Home", plain), "MOVE");
  assert.equal(decide("Enter", plain), "PIN");
  assert.equal(decide(" ", plain), "PIN");
  assert.equal(decide("Escape", plain), "CLEAR");
  assert.equal(decide("Tab", plain), "IGNORE");
  for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
    const modified = { ...plain, [modifier]: true };
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End", "Enter", " ", "Escape"]) {
      assert.equal(decide(key, modified), "IGNORE", `${modifier}+${key} must remain native`);
    }
  }
});

test("selected inspection context ignores stale preview and pointer intent without remounting", () => {
  const wrapper = readFileSync("src/components/research-evidence/price-market-structure.tsx", "utf8");
  const chart = readFileSync("src/components/research-dashboard/interactive-price-activity.tsx", "utf8");
  assert.equal(typeof inspectionModule.resolveInspectionPreviewForContext, "function");
  assert.equal(typeof inspectionModule.resolveContextualCrosshairPreview, "function");
  assert.equal(typeof inspectionModule.reconcileInspectionPreviewContext, "function");
  const oldIntent = inspectionModule.resolveContextualCrosshairPreview(
    "2026-08-09",
    { contextDate: "2026-08-10", active: true },
  );
  assert.deepEqual(oldIntent, { contextDate: "2026-08-10", previewDate: "2026-08-09" });
  assert.equal(inspectionModule.resolveInspectionPreviewForContext(oldIntent, "2026-08-08"), null);
  assert.equal(inspectionModule.resolveInspectionPreviewForContext(oldIntent, "2026-08-10"), "2026-08-09");
  const afterBack = inspectionModule.reconcileInspectionPreviewContext(oldIntent, "2026-08-08");
  const afterForward = inspectionModule.reconcileInspectionPreviewContext(afterBack, "2026-08-10");
  assert.deepEqual(afterBack, { contextDate: "2026-08-08", previewDate: null });
  assert.deepEqual(afterForward, { contextDate: "2026-08-10", previewDate: null });
  assert.equal(inspectionModule.resolveInspectionPreviewForContext(afterForward, "2026-08-10"), null);
  assert.equal(
    inspectionModule.resolveContextualCrosshairPreview("2026-08-09", { contextDate: "2026-08-10", active: false }),
    null,
  );
  assert.doesNotMatch(wrapper, /<InteractivePriceActivity[\s\S]*?key=\{selectedDate\}/);
  assert.match(chart, /resolveInspectionPreviewForContext/);
  assert.match(chart, /resolveContextualCrosshairPreview/);
  assert.match(chart, /reconcileInspectionPreviewContext/);
  assert.match(chart, /contextDate: selectedDate/);
  assert.match(chart, /resolveInspectionChartKeyDecision/);
  assert.match(chart, /onPointerUp=\{clearPointerPreview\}/);
  assert.match(chart, /onPointerCancel=\{clearPointerPreview\}/);
  assert.match(chart, /onPointerLeave=\{clearPointerPreview\}/);
});

test("interactive chart owns persistent marker lifecycle and a visible text alternative", () => {
  const chart = readFileSync("src/components/research-dashboard/interactive-price-activity.tsx", "utf8");
  assert.match(chart, /createSeriesMarkers/);
  assert.match(chart, /data-pinned-inspection-date/);
  assert.match(chart, /Pinned inspection date/);
  assert.match(chart, /onMouseLeave=\{clearPointerPreview\}/);
  assert.match(chart, /\.setMarkers\(/);
  assert.match(chart, /\.detach\(\)/);
  assert.match(chart, /latestActivePoint/);
  assert.match(chart, /setCrosshairPosition/);
  assert.doesNotMatch(chart, /useRef\(pinnedMarker\)/);
  assert.match(chart, /const \[previewState, setPreviewState\] = useState</);
  assert.match(chart, /resolveInspectionPreviewForContext\(currentPreviewState, selectedDate\)/);
});

test("fresh direct historical inspection applies marker and crosshair when async chart APIs become ready", () => {
  const chart = readFileSync("src/components/research-dashboard/interactive-price-activity.tsx", "utf8");
  const importReady = chart.indexOf('void import("lightweight-charts")');
  const markerReady = chart.indexOf("createSeriesMarkers", importReady);
  const crosshairReady = chart.indexOf("setCrosshairPosition", markerReady);
  assert.ok(importReady >= 0 && markerReady > importReady && crosshairReady > markerReady);
  assert.match(chart, /latestPinnedMarker\.current/);
  assert.match(chart, /latestActivePoint\.current/);
  assert.match(chart, /resolveContextualCrosshairPreview/);
  assert.match(chart, /onPointerMoveCapture/);
  assert.match(chart, /crosshairFrame/);
  assert.match(chart, /cancelAnimationFrame/);
});

test("inspection URL helpers preserve formal context fragment and only change inspect", () => {
  const current = "/stocks/002049?theme=AI&date=2026-08-10&approved=1#price-activity";
  const pinned = withInspectionDate(current, "2026-08-08");
  assert.equal(pinned, "/stocks/002049?theme=AI&date=2026-08-10&approved=1&inspect=2026-08-08#price-activity");
  assert.equal(withoutInspectionDate(pinned), current);
});

test("Batch5 Stock Detail consumes one linked inspection owner and a dominant real chart", () => {
  const dashboard = readFileSync(new URL("../src/components/research-dashboard/stock-research-dashboard.tsx", import.meta.url), "utf8");
  const priceWrapper = readFileSync(new URL("../src/components/research-evidence/price-market-structure.tsx", import.meta.url), "utf8");
  const chart = readFileSync(new URL("../src/components/research-dashboard/interactive-price-activity.tsx", import.meta.url), "utf8");
  const hook = readFileSync(new URL("../src/hooks/use-linked-inspection.ts", import.meta.url), "utf8");
  assert.match(dashboard, /useLinkedInspection/);
  assert.match(dashboard, /<PriceMarketStructure/);
  assert.match(priceWrapper, /<InteractivePriceActivity/);
  assert.match(dashboard, /<HistoricalInspectionSummary/);
  assert.match(dashboard, /<LinkedInspectionPanel/);
  assert.match(dashboard, /lg:grid-cols-\[minmax\(0,2fr\)_minmax\(280px,0\.75fr\)\]/);
  assert.match(chart, /createChart/);
  assert.match(chart, /CandlestickSeries/);
  assert.match(chart, /HistogramSeries/);
  assert.equal((chart.match(/data-price-chart-owner/g) ?? []).length, 1);
  assert.match(chart, /data-price-chart-owner[\s\S]*tabIndex=\{0\}/);
  assert.match(chart, /resolveInspectionChartDate/);
  assert.match(chart, /Trading Activity, not capital flow/);
  assert.match(hook, /window\.history\.pushState/);
  assert.match(hook, /window\.history\.replaceState/);
  assert.doesNotMatch(hook, /fetch\(|router\.(?:push|replace)/);
});

test("Raw Evidence mounts its heavy audit tree only when opened or deep linked", () => {
  const dashboard = readFileSync(new URL("../src/components/research-dashboard/stock-research-dashboard.tsx", import.meta.url), "utf8");
  const raw = readFileSync(new URL("../src/components/research-dashboard/raw-evidence-methodology.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /RawEvidenceMethodology/);
  assert.match(raw, /mountAudit/);
  assert.match(raw, /STOCK_DETAIL_FOCUS_REQUEST_EVENT/);
  assert.match(raw, /#raw-evidence|triggered-rules|provenance/);
  assert.match(raw, /mountAudit &&/);
  assert.match(raw, /function RawEvidenceContent/);
  assert.ok(
    raw.indexOf("projectRawEvidenceAudit(workspace)") > raw.indexOf("function RawEvidenceContent"),
    "Raw projection belongs to the conditionally mounted content component",
  );
  const dashboardBody = dashboard.slice(dashboard.indexOf("export function StockResearchDashboard"));
  assert.doesNotMatch(dashboardBody, /const audit = projectRawEvidenceAudit/);
  const hook = readFileSync(new URL("../src/hooks/use-linked-inspection.ts", import.meta.url), "utf8");
  assert.doesNotMatch(hook, /previewDate|setPreviewDate|const preview =/);
});

test("historical inspection omits current research panels without exact same-date records", () => {
  const dashboard = readFileSync(new URL("../src/components/research-dashboard/stock-research-dashboard.tsx", import.meta.url), "utf8");
  const companyHeader = readFileSync(new URL("../src/components/research-dashboard/company-header.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /snapshot\.mode === "CURRENT_SNAPSHOT"/);
  assert.match(dashboard, /snapshot\.scoreRecord/);
  assert.match(dashboard, /snapshot\.themeRecord/);
  assert.match(dashboard, /snapshot\.marketContext/);
  assert.match(dashboard, /snapshot\.eventRecords/);
  assert.match(dashboard, /<CompanyHeader[\s\S]*inspectionMode=\{snapshot\.mode\}[\s\S]*inspectionDate=\{snapshot\.date\}/);
  assert.match(companyHeader, /inspectionMode === "CURRENT_SNAPSHOT"/);
  assert.match(companyHeader, /Historical Inspection/);
  assert.match(companyHeader, /current &&[\s\S]*Persisted engine score/);
  assert.doesNotMatch(dashboard, /nearest|latest|carry|interpolat/i);
});

test("Stock Detail V2 locks its current-snapshot module order and legacy anchors", () => {
  assert.deepEqual(STOCK_DETAIL_MODULE_IDS, [
    "evidence-summary",
    "price-activity",
    "score-decomposition",
    "market-context",
    "timeline",
    "raw-evidence",
  ]);
  assert.deepEqual(resolveStockDetailAnchor("#evidence-summary"), {
    targetId: "evidence-summary",
    disclosureId: null,
    internalTargetId: null,
  });
  assert.deepEqual(resolveStockDetailAnchor("#raw-evidence"), {
    targetId: "raw-evidence",
    disclosureId: "raw-evidence-disclosure",
    internalTargetId: "raw-evidence-methodology-heading",
  });
  assert.deepEqual(resolveStockDetailAnchor("#triggered-rules"), {
    targetId: "raw-evidence",
    disclosureId: "raw-evidence-disclosure",
    internalTargetId: "raw-evidence-conditions",
  });
  assert.deepEqual(resolveStockDetailAnchor("#conclusion"), {
    targetId: "evidence-summary",
    disclosureId: null,
    internalTargetId: "research-explanation-conclusion",
  });
  assert.deepEqual(resolveStockDetailAnchor("#provenance"), {
    targetId: "raw-evidence",
    disclosureId: "raw-evidence-disclosure",
    internalTargetId: "raw-evidence-provenance",
  });
  assert.deepEqual(resolveStockDetailAnchor("#research-outputs"), {
    targetId: "research-outputs",
    homeSection: true,
  });
  assert.deepEqual(resolveStockDetailAnchor("#foreign"), {
    targetId: "research-workspace-heading",
    disclosureId: null,
    internalTargetId: null,
  });
});

test("Engine score preserves the approved exact view shape for available fallback and missing inputs", () => {
  const score = {
    final_score: 59.014,
    rating: "AAA",
    factors: [
      { id: "correlation", label: "Correlation", display_score: 62, contribution: 18.6, availability: "AVAILABLE", calculation_state: "OBSERVED", fallback_applied: false },
      { id: "technical", label: "Technical", display_score: 50, contribution: 15, availability: "UNAVAILABLE", calculation_state: "NEUTRAL_FALLBACK", fallback_applied: true },
      { id: "overlap", label: "Concept overlap", display_score: null, contribution: null, availability: "UNAVAILABLE", calculation_state: "NOT_COMPUTED", fallback_applied: false },
      { id: "value", label: "Scale heuristic", display_score: Number.POSITIVE_INFINITY, contribution: 4, availability: "AVAILABLE", calculation_state: "DERIVED", fallback_applied: false },
    ],
  };
  assert.deepEqual(projectEngineScore(score), {
    persistedFinalScore: 59.014,
    rating: "AAA",
    availableDimensions: [
      { id: "correlation", label: "Correlation", displayScore: 62, contribution: 18.6 },
    ],
    hasFallbackTreatment: true,
    methodologyHref: "#raw-evidence",
  });
  assert.deepEqual(projectEngineScore({
    final_score: 60,
    rating: "AA",
    factors: score.factors.map((factor) => ({ ...factor, fallback_applied: false, calculation_state: "DERIVED" })),
  }), {
    persistedFinalScore: 60,
    rating: "AA",
    availableDimensions: [
      { id: "correlation", label: "Correlation", displayScore: 62, contribution: 18.6 },
    ],
    hasFallbackTreatment: false,
    methodologyHref: "#raw-evidence",
  });
  assert.deepEqual(projectEngineScore(null), {
    persistedFinalScore: null,
    rating: null,
    availableDimensions: [],
    hasFallbackTreatment: false,
    methodologyHref: "#raw-evidence",
  });
});

test("Research explanation preserves backend order and conclusion status without selecting strongest", () => {
  const workspace = {
    research_state: "CONSTRAINED",
    selected_company: {
      evidence_summary: [
        { id: "gap-first", category: "DATA_GAP", text: "First persisted gap", source_refs: ["s1"] },
        { id: "support-second", category: "SUPPORT", text: "Second persisted support", source_refs: ["s2"] },
        { id: "context-third", category: "CONTEXT", text: "Third persisted context", source_refs: [] },
      ],
    },
    conclusion: {
      status: "CONSTRAINED",
      summary: "Persisted constrained conclusion",
      basis: ["First basis", "Second basis"],
      unavailable_factors: ["technical"],
      is_investment_advice: false,
    },
  };
  const view = projectResearchExplanation(workspace);
  assert.deepEqual(view, {
    status: "CONSTRAINED",
    conclusion: "Persisted constrained conclusion",
    unavailableFactors: ["technical"],
    primaryItems: workspace.selected_company.evidence_summary.slice(0, 2),
  });
});

test("same-hash detail focus emits only for unmodified primary activation", () => {
  const currentUrl = "https://local.invalid/stocks/002049?theme=AI&date=2026-08-10#raw-evidence";
  const emitted = [];
  const emit = (hash) => emitted.push(hash);
  const primary = { button: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

  assert.equal(STOCK_DETAIL_FOCUS_REQUEST_EVENT, "theme-alpha:stock-detail-focus-request");
  assert.equal(requestSameHashDetailFocus({ ...primary, href: "#raw-evidence", currentUrl }, emit), true);
  assert.deepEqual(emitted, ["#raw-evidence"]);
  assert.equal(requestSameHashDetailFocus({ ...primary, href: "#timeline", currentUrl }, emit), false);
  assert.equal(requestSameHashDetailFocus({ ...primary, ctrlKey: true, href: "#raw-evidence", currentUrl }, emit), false);
  assert.equal(requestSameHashDetailFocus({ ...primary, metaKey: true, href: "#raw-evidence", currentUrl }, emit), false);
  assert.equal(requestSameHashDetailFocus({ ...primary, button: 1, href: "#raw-evidence", currentUrl }, emit), false);
  assert.equal(requestSameHashDetailFocus({ ...primary, href: "#foreign", currentUrl }, emit), false);
  assert.deepEqual(emitted, ["#raw-evidence"]);
});

test("Theme strength hides unavailable persisted values while retaining neutral audit context", () => {
  const available = projectThemeStrengthSummary({
    strength_score: 64.25,
    strength_availability: "AVAILABLE",
    strength_components: [
      { calculation_state: "OBSERVED" },
      { calculation_state: "DERIVED" },
      { calculation_state: "OBSERVED" },
    ],
  });
  assert.deepEqual(available, {
    displayScore: 64.25,
    status: "AVAILABLE",
    auditPersistedScore: null,
  });

  const neutral = projectThemeStrengthSummary({
    strength_score: 50,
    strength_availability: "UNAVAILABLE",
    strength_components: [
      { calculation_state: "NEUTRAL_FALLBACK" },
      { calculation_state: "NEUTRAL_FALLBACK" },
      { calculation_state: "NEUTRAL_FALLBACK" },
    ],
  });
  assert.deepEqual(neutral, {
    displayScore: null,
    status: "Unavailable / Neutral Fallback",
    auditPersistedScore: 50,
  });

  const notComputed = projectThemeStrengthSummary({
    strength_score: 50,
    strength_availability: "UNAVAILABLE",
    strength_components: [
      { calculation_state: "NOT_COMPUTED" },
      { calculation_state: "NOT_COMPUTED" },
      { calculation_state: "NOT_COMPUTED" },
    ],
  });
  assert.deepEqual(notComputed, {
    displayScore: null,
    status: "Unavailable / Not Computed",
    auditPersistedScore: null,
  });
});

test("Raw Evidence projection preserves exact request, methodology, and summary source references", () => {
  const audit = projectRawEvidenceAudit({
    schema_version: "research-evidence.v1",
    methodology_version: "research-evidence.v1",
    methodology_fingerprint: "fingerprint-123",
    pipeline_version: null,
    pipeline_version_availability: "UNAVAILABLE",
    request: {
      requested_date: date,
      requested_code: "002049",
      date_resolution: "EXPLICIT",
      code_resolution: "EXPLICIT",
    },
    selected_company: {
      evidence_summary: [
        { id: "gap", category: "DATA_GAP", text: "Persisted gap", source_refs: ["source-b", "source-a"] },
      ],
      score: {
        factors: [
          {
            id: "correlation",
            label: "Correlation",
            stored_score: 91.37,
            effective_score: 91.37,
            display_score: 91.37,
            weight: 0.4,
            contribution: 36.548,
            availability: "AVAILABLE",
            calculation_state: "OBSERVED",
            fallback_applied: false,
            fallback_value: null,
            fallback_reason: null,
            method: "persisted.correlation.v1",
            inputs: [
              { name: "correlation", value: 0.9137, unit: "ratio", source_date: date, availability: "AVAILABLE" },
              { name: "benchmark", value: null, unit: null, source_date: null, availability: "UNAVAILABLE" },
            ],
            source_refs: ["score-a", "score-b"],
          },
          {
            id: "theme_fit",
            label: "Theme Fit",
            stored_score: null,
            effective_score: 50,
            display_score: null,
            weight: 0.2,
            contribution: null,
            availability: "UNAVAILABLE",
            calculation_state: "NEUTRAL_FALLBACK",
            fallback_applied: true,
            fallback_value: 50,
            fallback_reason: "Persisted neutral treatment",
            method: "persisted.theme-fit.v1",
            inputs: [
              { name: "theme_overlap", value: null, unit: "ratio", source_date: date, availability: "UNAVAILABLE" },
            ],
            source_refs: ["theme-audit"],
          },
        ],
      },
      price: {
        date,
        open: 10.1,
        high: 10.8,
        low: 9.9,
        close: 10.6,
        volume: 123456,
        amount: 6543210,
        change_pct: 1.25,
        turnover: 2.5,
        market_cap: 890000000,
        market_cap_availability: "AVAILABLE",
        history_points: 58,
        history_start_date: "2026-05-20",
        history_end_date: date,
      },
    },
  });
  assert.deepEqual(audit, {
    schemaVersion: "research-evidence.v1",
    methodologyVersion: "research-evidence.v1",
    methodologyFingerprint: "fingerprint-123",
    pipelineVersion: null,
    pipelineVersionAvailability: "UNAVAILABLE",
    request: {
      requestedDate: date,
      requestedCode: "002049",
      dateResolution: "EXPLICIT",
      codeResolution: "EXPLICIT",
    },
    evidenceSummary: [
      { id: "gap", category: "DATA_GAP", text: "Persisted gap", sourceRefs: ["source-b", "source-a"] },
    ],
    factorAudit: [
      {
        id: "correlation",
        label: "Correlation",
        storedScore: 91.37,
        effectiveScore: 91.37,
        displayScore: 91.37,
        weight: 0.4,
        contribution: 36.548,
        availability: "AVAILABLE",
        calculationState: "OBSERVED",
        fallbackApplied: false,
        fallbackValue: null,
        fallbackReason: null,
        method: "persisted.correlation.v1",
        inputs: [
          { name: "correlation", value: 0.9137, unit: "ratio", sourceDate: date, availability: "AVAILABLE" },
          { name: "benchmark", value: null, unit: null, sourceDate: null, availability: "UNAVAILABLE" },
        ],
        sourceRefs: ["score-a", "score-b"],
      },
      {
        id: "theme_fit",
        label: "Theme Fit",
        storedScore: null,
        effectiveScore: 50,
        displayScore: null,
        weight: 0.2,
        contribution: null,
        availability: "UNAVAILABLE",
        calculationState: "NEUTRAL_FALLBACK",
        fallbackApplied: true,
        fallbackValue: 50,
        fallbackReason: "Persisted neutral treatment",
        method: "persisted.theme-fit.v1",
        inputs: [
          { name: "theme_overlap", value: null, unit: "ratio", sourceDate: date, availability: "UNAVAILABLE" },
        ],
        sourceRefs: ["theme-audit"],
      },
    ],
    priceAudit: {
      date,
      open: 10.1,
      high: 10.8,
      low: 9.9,
      close: 10.6,
      volume: 123456,
      amount: 6543210,
      changePct: 1.25,
      turnover: 2.5,
      marketCap: 890000000,
      marketCapAvailability: "AVAILABLE",
      historyPoints: 58,
      historyStart: "2026-05-20",
      historyEnd: date,
    },
  });
});

test("Stock Detail V2 production composition keeps primary research semantics and audit boundaries", () => {
  const dashboard = readFileSync("src/components/research-dashboard/stock-research-dashboard.tsx", "utf8");
  const raw = readFileSync("src/components/research-dashboard/raw-evidence-methodology.tsx", "utf8");
  const header = readFileSync("src/components/research-dashboard/company-header.tsx", "utf8");
  const explanation = readFileSync("src/components/research-dashboard/research-explanation.tsx", "utf8");
  const score = readFileSync("src/components/research-dashboard/engine-score-panel.tsx", "utf8");
  const themeContext = readFileSync("src/components/research-evidence/theme-context.tsx", "utf8");
  const snapshot = readFileSync("src/components/research-dashboard/snapshot-context.tsx", "utf8");
  const client = readFileSync("src/components/research-evidence/stock-evidence-client.tsx", "utf8");
  assert.match(client, /<StockResearchDashboard workspace=\{state\.workspace\}/);
  assert.match(snapshot, /Current Research Snapshot/);
  assert.match(snapshot, /workspace\.research_date/);
  assert.match(explanation, /projectResearchExplanation/);
  assert.match(explanation, /view\.primaryItems\.map/);
  assert.match(raw, /audit\.evidenceSummary\.map/);
  assert.match(raw, /projectRawEvidenceAudit/);
  assert.match(raw, /sourceRefs/);
  assert.match(raw, /audit\.factorAudit\.map/);
  for (const field of ["storedScore", "effectiveScore", "displayScore", "weight", "contribution", "availability", "calculationState", "fallbackApplied", "fallbackValue", "fallbackReason", "method", "inputs", "sourceDate", "sourceRefs"]) {
    assert.match(raw, new RegExp(`factor\\.${field}|input\\.${field}`), field);
  }
  assert.doesNotMatch(raw, /<FactorEvidence/);
  assert.match(raw, /audit\.priceAudit/);
  for (const field of ["marketCap", "marketCapAvailability", "historyStart", "historyEnd", "historyPoints", "open", "high", "low", "close", "volume", "amount", "changePct", "turnover"]) {
    assert.match(raw, new RegExp(`audit\\.priceAudit\\.${field}`));
  }
  assert.doesNotMatch(header, /id="company-header"/);
  assert.match(header, /data-stock-detail-module="company-header"/);
  assert.match(score, /projectEngineScore/);
  assert.match(score, /data-engine-score-status/);
  assert.ok(
    score.indexOf("data-engine-score-status") < score.indexOf("data-engine-score-value"),
    "the honest availability/fallback status strip precedes the persisted score value",
  );
  assert.match(score, /View methodology/);
  assert.match(score, /requestSameHashDetailFocus/);
  assert.doesNotMatch(score, /requestAnimationFrame|raw-evidence-disclosure/);
  assert.match(score, /<EngineScoreContributionVisual view=\{view\} \/>/);
  assert.doesNotMatch(score, /Inspect available contribution rails|grid-cols-4|score\.factors\.map/);
  assert.ok(
    score.indexOf("data-engine-score-status") < score.indexOf("<EngineScoreContributionVisual"),
    "compact status precedes the directly visible AVAILABLE-only contribution rails",
  );
  assert.match(score, /visible contributions are not asserted to sum/i);
  assert.match(score, /Fallback values are not presented as observed evidence/);
  const clientSource = readFileSync("src/components/research-evidence/stock-evidence-client.tsx", "utf8");
  assert.match(clientSource, /STOCK_DETAIL_FOCUS_REQUEST_EVENT/);
  assert.match(clientSource, /addEventListener\(STOCK_DETAIL_FOCUS_REQUEST_EVENT/);
  assert.match(dashboard, /<PriceMarketStructure[\s\S]*workspace=\{workspace\}[\s\S]*view=\{priceProjection\}[\s\S]*onPinDate=\{pin\}/);
  assert.match(raw, /id="raw-evidence-disclosure"/);
  assert.doesNotMatch(dashboard, /<OutputLinks|Money Flow|money-flow/i);
  const primary = [header, explanation, score].join("\n");
  assert.doesNotMatch(primary, /methodology_fingerprint|configured_provider_chain|observed_source|effective_score|source_refs/);
  assert.doesNotMatch(score, /0\/0 factors available/);
  assert.match(themeContext, /projectThemeStrengthSummary/);
  assert.match(themeContext, /strength\.displayScore/);
  assert.match(themeContext, /strength\.auditPersistedScore/);
  const keyEvents = readFileSync("src/components/research-dashboard/key-events.tsx", "utf8");
  assert.match(keyEvents, /No qualified key events in the current evidence\./);
});

test("Evidence Overview preserves backend order and root-only summary facts", () => {
  const view = projectEvidenceOverview({
    research_date: date,
    research_state: "CONSTRAINED",
    coverage: {
      stock_rows: { expected: 91, observed: 91, status: "COMPLETE", source_date: date },
      score_rows: { expected: 91, observed: 91, status: "COMPLETE", source_date: date },
      market_indices: { expected: 5, observed: 5, status: "COMPLETE", source_date: date },
      theme_index: { expected: 1, observed: 1, status: "COMPLETE", source_date: date },
    },
    ranking: { date, total: 3, sort: "FINAL_SCORE_DESC_CODE_ASC", items: rankingItems },
    warnings: [
      { code: "FIRST", message: "First persisted warning", severity: "WARNING", source_refs: [] },
      { code: "SECOND", message: "Second persisted warning", severity: "INFO", source_refs: [] },
    ],
    selected_company: { evidence_summary: [{ text: "must not escape" }] },
  }, "AI");
  assert.deepEqual(view.items.map((item) => item.code), ["002049", "688008", "300001"]);
  assert.deepEqual(view.topSubjects.map((item) => item.code), ["002049", "688008", "300001"]);
  assert.equal(view.total, 3);
  assert.equal(view.summary.researchState, "CONSTRAINED");
  assert.deepEqual(view.summary.warnings, ["First persisted warning", "Second persisted warning"]);
  assert.equal(JSON.stringify(view).includes("must not escape"), false);
  assert.equal(view.items[1].href, "/stocks/688008?theme=AI&date=2026-08-10#evidence-summary");
});

test("INSUFFICIENT or empty persisted ranking never invents subjects", () => {
  const view = projectEvidenceOverview({
    research_date: date,
    research_state: "INSUFFICIENT",
    coverage: {
      stock_rows: { expected: 91, observed: 0, status: "UNAVAILABLE", source_date: null },
      score_rows: { expected: 91, observed: 0, status: "UNAVAILABLE", source_date: null },
      market_indices: { expected: 5, observed: 0, status: "UNAVAILABLE", source_date: null },
      theme_index: { expected: 1, observed: 0, status: "UNAVAILABLE", source_date: null },
    },
    ranking: { date, total: 0, sort: "FINAL_SCORE_DESC_CODE_ASC", items: [] },
    warnings: [],
  }, "AI");
  assert.deepEqual(view.items, []);
  assert.deepEqual(view.topSubjects, []);
  assert.equal(view.total, 0);
});

test("invalid nonempty subject codes stay in backend order without fake links", () => {
  const mutated = [
    rankingItems[0],
    { ...rankingItems[1], code: "INDEX_AI", name: "Index subject" },
    { ...rankingItems[2], code: "123", name: "Short subject" },
  ];
  const view = projectEvidenceOverview({
    research_date: date,
    research_state: "CONSTRAINED",
    coverage: {},
    ranking: { date, total: 3, sort: "FINAL_SCORE_DESC_CODE_ASC", items: mutated },
    warnings: [],
  }, "AI");
  assert.deepEqual(view.items.map((item) => item.code), ["002049", "INDEX_AI", "123"]);
  assert.deepEqual(view.items.map((item) => item.href), [
    "/stocks/002049?theme=AI&date=2026-08-10#evidence-summary",
    null,
    null,
  ]);
  const distribution = projectRankingDistribution(view.items, null);
  assert.deepEqual(distribution.marks.map((mark) => mark.href), view.items.map((item) => item.href));
  assert.deepEqual(distribution.marks.map((mark) => mark.tabIndex), [0, -1, -1]);
  assert.equal(distribution.marks.length, 3);

  const noLinks = projectRankingDistribution(view.items.map((item) => ({ ...item, code: `X${item.code}`, href: null })), null);
  assert.equal(noLinks.marks.length, 3);
  assert.equal(noLinks.marks.every((mark) => mark.tabIndex === -1), true);
});

test("Company Evidence Back returns to Homepage evidence overview without stock loop", () => {
  const source = readFileSync("src/components/research-dashboard/company-header.tsx", "utf8");
  assert.match(source, /buildHomeSectionHref/);
  assert.match(source, /section:\s*"evidence-overview"/);
  assert.doesNotMatch(source, /buildEvidenceHref\(\{\s*page:\s*"ranking"/);
  assert.doesNotMatch(source, /Back to exact-date ranking/);
});

test("all coded subjects share canonical Stock Detail href and invalid codes remain text", () => {
  const subject = projectResearchSubject({ code: " 002049 ", name: "Subject A" }, { theme: "AI", date });
  assert.deepEqual(subject, {
    code: "002049",
    name: "Subject A",
    href: "/stocks/002049?theme=AI&date=2026-08-10#evidence-summary",
  });
  assert.equal(researchSubjectHref({ code: "002049", theme: "AI", date }), subject.href);
  assert.equal(projectResearchSubject({ code: "", name: "Market note" }, { theme: "AI", date }).href, null);
  assert.equal(projectResearchSubject({ name: "No code" }, { theme: "AI", date }).href, null);
});

test("server page query projection preserves legacy context and rejects duplicates", () => {
  assert.equal(
    resolveLegacyPageRoute("/themes/AI/ranking", { date, stock: "002049" }),
    "/stocks/002049?theme=AI&date=2026-08-10#evidence-summary",
  );
  assert.equal(
    resolveLegacyPageRoute("/report", { theme: "AI", date }),
    "/?theme=AI&date=2026-08-10#research-outputs",
  );
  assert.throws(
    () => resolveLegacyPageRoute("/signals", { date: [date, date] }),
    /ambiguous repeated context/i,
  );
});

test("Homepage Evidence Overview owns the approved composition without selected-company UI", () => {
  const overview = readFileSync("src/components/research-dashboard/evidence-overview.tsx", "utf8");
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const order = [
    "<EvidenceUniverseSummary",
    "<RankingDistribution",
    "<TopSubjects",
    "<RankingTable",
  ];
  assert.equal(order.every((token, index) => index === 0 || overview.indexOf(token) > overview.indexOf(order[index - 1])), true);
  assert.match(homepage, /<EvidenceOverview workspace=\{workspace\} theme=\{theme\}/);
  assert.doesNotMatch(overview, /selected_company|Selected Company|selected-company/);
});

test("ResearchSubjectLink is the sole coded-object presentation seam", () => {
  const subjectLink = readFileSync("src/components/research-dashboard/research-subject-link.tsx", "utf8");
  const top = readFileSync("src/components/research-dashboard/top-subjects.tsx", "utf8");
  const ranking = readFileSync("src/components/research-evidence/ranking-table.tsx", "utf8");
  const outputs = [
    "src/components/sections/assistant-section.tsx",
    "src/components/sections/signals-section.tsx",
  ].map((file) => readFileSync(file, "utf8")).join("\\n");
  assert.match(subjectLink, /projectResearchSubject/);
  assert.match(subjectLink, /<Link/);
  assert.match(subjectLink, /event\.key === " "/);
  assert.match(subjectLink, /event\.currentTarget\.click\(\)/);
  assert.match(top, /<ResearchSubjectLink/);
  assert.match(ranking, /<ResearchSubjectLink/);
  assert.equal((outputs.match(/<ResearchSubjectLink/g) ?? []).length, 2);
  assert.doesNotMatch([top, ranking].join("\n"), /router\.(?:push|replace)|stock=/);
});

test("legacy compatibility pages are server redirects through the shared resolver", () => {
  for (const file of [
    "src/app/report/page.tsx",
    "src/app/signals/page.tsx",
    "src/app/themes/[name]/index/page.tsx",
    "src/app/themes/[name]/ranking/page.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /redirect\(/, file);
    assert.match(source, /resolveLegacyPageRoute/, file);
    assert.doesNotMatch(source, /RankingWorkspaceClient|ReportSection|SignalsSection/, file);
  }
});

test("locks the seven Homepage section owners in exact order", () => {
  assert.deepEqual(HOME_SECTION_IDS, [
    "research-network",
    "market-context",
    "research-state",
    "evidence-overview",
    "signals",
    "research-outputs",
    "system-proof",
  ]);
  assert.equal(HOME_SECTION_IDS.includes("section-report"), false);
  assert.equal(HOME_SECTION_IDS.includes("section-signals"), false);
});

test("locks Header and Hero stage ownership and resolves every destination through one builder", () => {
  assert.deepEqual(HEADER_SECTION_CONTRACT, {
    researchSystem: "research-network",
    researchEvidence: "evidence-overview",
    methodology: "system-proof",
  });
  assert.deepEqual(HERO_STAGE_SECTION_CONTRACT, {
    "market-data": "market-context",
    "decision-engine": "research-state",
    evidence: "evidence-overview",
    "research-output": "research-outputs",
  });

  const ownedDestinations = [
    ...Object.values(HEADER_SECTION_CONTRACT),
    ...Object.values(HERO_STAGE_SECTION_CONTRACT),
    ...Object.values(HERO_STAGE_SECTION_CONTRACT),
    "evidence-overview",
    "signals",
  ];
  for (const section of ownedDestinations) {
    assert.equal(
      buildHomeSectionHref({ theme: "AI", date, section }),
      `/?theme=AI&date=${date}#${section}`,
    );
  }
});

test("buildHomeSectionHref preserves context, encoding, query order, and real dates", () => {
  assert.equal(buildHomeSectionHref({ section: "research-network" }), "/#research-network");
  assert.equal(
    buildHomeSectionHref({ theme: "AI Research", section: "market-context" }),
    "/?theme=AI+Research#market-context",
  );
  assert.equal(
    buildHomeSectionHref({ date, section: "research-state" }),
    `/?date=${date}#research-state`,
  );
  assert.equal(
    buildHomeSectionHref({ theme: "AI", date, section: "evidence-overview" }),
    `/?theme=AI&date=${date}#evidence-overview`,
  );
  assert.throws(() => buildHomeSectionHref({ theme: "  ", section: "signals" }), /theme/i);
  assert.throws(() => buildHomeSectionHref({ date: "2026-02-30", section: "signals" }), /ISO date/i);
  assert.throws(
    () => buildHomeSectionHref({ section: "section-report" }),
    /unknown Homepage section/i,
  );
});

test("buildStockDetailHref is canonical, modifier-safe native href data", () => {
  assert.equal(
    buildStockDetailHref({ code: "00 2049", theme: "AI / Core", date }),
    `/stocks/00%202049?theme=AI+%2F+Core&date=${date}#evidence-summary`,
  );
  assert.equal(
    buildStockDetailHref({ code: "002049", theme: "AI", date, anchor: "raw-evidence" }),
    `/stocks/002049?theme=AI&date=${date}#raw-evidence`,
  );
  assert.throws(() => buildStockDetailHref({ code: "", theme: "AI", date }), /code/i);
  assert.throws(() => buildStockDetailHref({ code: "002049", theme: " ", date }), /theme/i);
  assert.throws(() => buildStockDetailHref({ code: "002049", theme: "AI", date: "2026-13-01" }), /ISO date/i);
  assert.throws(
    () => buildStockDetailHref({ code: "002049", theme: "AI", date, anchor: "ranking" }),
    /anchor/i,
  );
});

test("all existing stock destinations resolve to Stock Detail, never ranking selection", () => {
  const canonical = `/stocks/002049?theme=AI&date=${date}#evidence-summary`;
  assert.equal(buildStockDetailHref({ code: "002049", theme: "AI", date }), canonical);
  assert.equal(buildRankingItemHref({ code: "002049", theme: "AI", date }), canonical);
  assert.equal(
    buildEvidenceHref({ page: "detail", code: "002049", theme: "AI", date, anchor: "evidence-summary" }),
    canonical,
  );
  for (const href of [canonical, buildRankingItemHref({ code: "002049", theme: "AI", date })]) {
    assert.equal(href.startsWith("/stocks/"), true);
    assert.equal(href.includes("/ranking?"), false);
  }
});

test("resolveLegacyRoute implements the exact compatibility truth table", () => {
  const cases = [
    [{ pathname: "/report" }, "/#research-outputs"],
    [{ pathname: "/report", theme: "AI", date }, `/?theme=AI&date=${date}#research-outputs`],
    [{ pathname: "/signals" }, "/#signals"],
    [{ pathname: "/signals", theme: "AI", date }, `/?theme=AI&date=${date}#signals`],
    [{ pathname: "/themes/AI/index" }, "/?theme=AI#market-context"],
    [{ pathname: "/themes/AI/index", date }, `/?theme=AI&date=${date}#market-context`],
    [{ pathname: "/themes/AI/ranking", date }, `/?theme=AI&date=${date}#evidence-overview`],
    [
      { pathname: "/themes/AI/ranking", date, stock: "002049" },
      `/stocks/002049?theme=AI&date=${date}#evidence-summary`,
    ],
  ];
  for (const [input, expected] of cases) assert.equal(resolveLegacyRoute(input), expected);
});

test("resolveLegacyRoute rejects unowned routes, conflicts, invalid context, and redirect loops", () => {
  assert.throws(() => resolveLegacyRoute({ pathname: "/themes/AI" }), /unsupported legacy route/i);
  assert.throws(
    () => resolveLegacyRoute({ pathname: "/themes/AI/index", theme: "Other" }),
    /theme conflict/i,
  );
  assert.throws(
    () => resolveLegacyRoute({ pathname: "/themes/AI/ranking", date, stock: "" }),
    /stock/i,
  );
  assert.throws(() => resolveLegacyRoute({ pathname: "/", theme: "AI" }), /unsupported legacy route/i);
  assert.throws(() => resolveLegacyRoute({ pathname: "/report", date: "latest" }), /ISO date/i);
});

test("resolveLegacyRoute rejects repeated or route-inapplicable critical query context", () => {
  for (const pathname of [
    `/report?date=${date}&date=2026-08-09`,
    `/report?date=${date}&date=${date}`,
    "/signals?theme=AI&theme=Other",
    "/signals?theme=AI&theme=AI",
    `/themes/AI/ranking?date=${date}&stock=002049&stock=688008`,
    `/themes/AI/ranking?date=${date}&stock=002049&stock=002049`,
  ]) {
    assert.throws(() => resolveLegacyRoute({ pathname }), /ambiguous repeated context/i);
  }

  assert.throws(
    () => resolveLegacyRoute({ pathname: "/report?stock=002049" }),
    /stock is not valid/i,
  );
  assert.throws(
    () => resolveLegacyRoute({ pathname: "/signals", stock: "002049" }),
    /stock is not valid/i,
  );
  assert.throws(
    () => resolveLegacyRoute({ pathname: "/themes/AI/index?stock=002049" }),
    /stock is not valid/i,
  );
});

test("resolveLegacyRoute normalizes malformed dynamic theme encoding", () => {
  for (const pathname of ["/themes/%/index", "/themes/%E0%A4%A/ranking"]) {
    assert.throws(
      () => resolveLegacyRoute({ pathname, date }),
      (error) =>
        error instanceof Error &&
        error.message === "invalid legacy theme encoding" &&
        error.name !== "URIError",
    );
  }
});

test("inspection mode is exact-date only and rejects malformed or future inspection", () => {
  assert.deepEqual(resolveDetailMode(date, null), { kind: "CURRENT_SNAPSHOT", researchDate: date });
  assert.deepEqual(resolveDetailMode(date, date), { kind: "CURRENT_SNAPSHOT", researchDate: date });
  assert.deepEqual(resolveDetailMode(date, "2026-08-07"), {
    kind: "HISTORICAL_INSPECTION",
    researchDate: date,
    inspectDate: "2026-08-07",
  });
  assert.throws(() => resolveDetailMode("2026-02-30", null), /ISO date/i);
  assert.throws(() => resolveDetailMode(date, "bad-date"), /ISO date/i);
  assert.throws(() => resolveDetailMode(date, "2026-08-11"), /future/i);
});

test("inspection URL helpers preserve formal context and fragment without latest fallback", () => {
  const current = `/stocks/002049?theme=AI&date=${date}&view=audit#raw-evidence`;
  const inspected = withInspectionDate(current, "2026-08-07");
  assert.equal(
    inspected,
    `/stocks/002049?theme=AI&date=${date}&view=audit&inspect=2026-08-07#raw-evidence`,
  );
  assert.equal(withoutInspectionDate(inspected), current);
  assert.throws(() => withInspectionDate(current, "latest"), /ISO date/i);
  assert.equal(inspected.includes(`date=${date}`), true);
  assert.equal(inspected.includes("latest"), false);
});

test("Homepage navigation presentation consumes the single owned builder contract", () => {
  assert.deepEqual(HOME_NAV_ITEMS, [
    { key: "researchSystem", label: "Research System" },
    { key: "researchEvidence", label: "Research Evidence" },
    { key: "methodology", label: "Methodology" },
  ]);
  assert.deepEqual(buildHeaderHomeLinks({ theme: "AI", date }), [
    { label: "Research System", href: `/?theme=AI&date=${date}#research-network` },
    { label: "Research Evidence", href: `/?theme=AI&date=${date}#evidence-overview` },
    { label: "Methodology", href: `/?theme=AI&date=${date}#system-proof` },
  ]);
  assert.deepEqual(buildHeroHomeLinks({ theme: "AI", date }), [
    { stage: "market-data", href: `/?theme=AI&date=${date}#market-context` },
    { stage: "decision-engine", href: `/?theme=AI&date=${date}#research-state` },
    { stage: "evidence", href: `/?theme=AI&date=${date}#evidence-overview` },
    { stage: "research-output", href: `/?theme=AI&date=${date}#research-outputs` },
  ]);
});

test("Homepage request ownership excludes fragment navigation and preserves one context", () => {
  const first = buildHomepageRequestKey({ theme: "AI", date });
  assert.equal(first, `AI|${date}`);
  assert.equal(buildHomepageRequestKey({ theme: "AI", date, hash: "#market-context" }), first);
  assert.equal(buildHomepageRequestKey({ theme: "AI", date, hash: "#system-proof" }), first);
  assert.throws(() => buildHomepageRequestKey({ theme: " ", date }), /theme/i);
  assert.throws(() => buildHomepageRequestKey({ theme: "AI", date: "latest" }), /ISO date/i);
});

test("Homepage projection is system-level, honest, and never promotes selected-company evidence", () => {
  const projected = projectHomepageWorkspace({
    research_date: date,
    latest_data_date: date,
    research_state: "CONSTRAINED",
    coverage: {
      stock_rows: { expected: 91, observed: 91, status: "COMPLETE", source_date: date },
      score_rows: { expected: 91, observed: 91, status: "COMPLETE", source_date: date },
      market_indices: { expected: 5, observed: 5, status: "COMPLETE", source_date: date },
      theme_index: { expected: 1, observed: 1, status: "COMPLETE", source_date: date },
    },
    market_context: { status: "YELLOW", weighted_change_pct: -0.24, availability: "AVAILABLE" },
    theme_context: { index_value: 112.8, strength_score: 50, strength_availability: "UNAVAILABLE" },
    ranking: { total: 91 },
    selected_company: { evidence_summary: [{ category: "SUPPORT", text: "must not escape" }] },
    outputs: [
      { id: "ranking", label: "Ranking", href: "/themes/AI/ranking", availability: "AVAILABLE" },
      { id: "report", label: "Report", href: "/report", availability: "UNAVAILABLE" },
    ],
  });
  assert.deepEqual(projected, {
    researchDate: date,
    researchState: "CONSTRAINED",
    coverage: { scores: "91/91", theme: "1/1" },
    marketState: "YELLOW",
    universeSize: 91,
  });
});

test("Homepage owns only the useful Evidence request and carries no themes waterfall or dead props", () => {
  const page = readFileSync("src/app/page.tsx", "utf8");
  const client = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const hero = readFileSync("src/components/scene-3d/hero-3d.tsx", "utf8");
  const helper = readFileSync("src/lib/research-dashboard/homepage.ts", "utf8");
  assert.doesNotMatch(page, /fetchThemes|themes=/);
  assert.doesNotMatch([client, homepage, hero].join("\n"), /\bthemes\b/);
  assert.equal((client.match(/fetchResearchEvidence\(/g) ?? []).length, 1);
  for (const dead of [
    "resolveHomepageFocusTarget",
    "buildResearchSubjectHref",
    "latestDataDate",
    "marketWeightedChange",
    "themeIndex",
    "themeStrength",
    "conditions:",
    "outputs:",
  ]) assert.equal(helper.includes(dead), false, dead);
});

test("Homepage composition owns seven anchors exactly once and one Evidence request boundary", () => {
  const files = [
    "src/components/research-dashboard/homepage-v2.tsx",
    "src/components/research-dashboard/evidence-overview.tsx",
    "src/components/research-dashboard/market-daily-context.tsx",
    "src/components/research-dashboard/research-engine-state.tsx",
    "src/components/research-dashboard/research-conditions-section.tsx",
    "src/components/research-dashboard/research-outputs-section.tsx",
    "src/components/research-dashboard/system-proof-section.tsx",
  ].map((path) => readFileSync(path, "utf8"));
  const homepage = files[0];
  const composition = ["research-network", "MarketDailyContext", "ResearchEngineState", "EvidenceOverview", "ResearchConditionsSection", "ResearchOutputsSection", "SystemProofSection"];
  assert.equal(composition.every((token, index) => index === 0 || homepage.lastIndexOf(token) > homepage.lastIndexOf(composition[index - 1])), true);
  const ids = files.flatMap((source) => [...source.matchAll(/id="([^"]+)"/g)].map((match) => match[1])).filter((id) => HOME_SECTION_IDS.includes(id));
  assert.deepEqual([...ids].sort(), [...HOME_SECTION_IDS].sort());
  assert.equal(files.join("\n").includes("<main"), false);
  const client = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");
  assert.equal((client.match(/fetchResearchEvidence\(/g) ?? []).length, 1);
  assert.equal(files.join("\n").includes("selected_company"), false);
});

test("Key Events preserves persisted event order and admits only exact persisted event IDs", () => {
  const workspace = keyEventWorkspace();
  const projected = projectKeyEvents(workspace);
  const persisted = projected.filter((event) => event.kind === "PERSISTED_RULE_EVENT");
  assert.deepEqual(persisted.map((event) => event.criterionRef), [
    "persisted-signal-2",
    "persisted-signal-1",
  ]);
  assert.deepEqual(persisted.map((event) => event.id), [
    "event-persisted-signal-2",
    "event-persisted-signal-1",
  ]);
  assert.equal(projected.some((event) => event.id === "event-derived-rule"), false);

  const sharedRefOnly = structuredClone(workspace);
  sharedRefOnly.selected_company.rule_events = [];
  assert.equal(
    projectKeyEvents(sharedRefOnly).some((event) => event.kind === "PERSISTED_RULE_EVENT"),
    false,
  );
});

test("Key Events qualifies formal-date PRICE only from approved persisted criteria", () => {
  const workspace = keyEventWorkspace();
  const priceEvents = projectKeyEvents(workspace).filter((event) => event.kind === "PRICE_RULE");
  assert.equal(priceEvents.length, 1);
  assert.equal(priceEvents[0].date, date);
  assert.equal(priceEvents[0].criterionRef, "SINGLE_DAY_DRAWDOWN");
  assert.deepEqual(priceEvents[0].sourceRefs, ["shared-source"]);

  for (const change of [-1, -5, -7]) {
    const nonqualifying = structuredClone(workspace);
    nonqualifying.selected_company.timeline[0].facts[0].value = change;
    nonqualifying.selected_company.rule_evaluations[0].result = "NOT_TRIGGERED";
    nonqualifying.selected_company.rule_evaluations[1].result = "NOT_APPLICABLE";
    assert.equal(
      projectKeyEvents(nonqualifying).some((event) => event.kind === "PRICE_RULE"),
      false,
      `persisted change ${change} with high activity is not a frontend criterion`,
    );
  }

  const explicitReference = structuredClone(workspace);
  explicitReference.selected_company.rule_evaluations[0].result = "NOT_TRIGGERED";
  explicitReference.selected_company.timeline.find((item) => item.id === "event-persisted-signal-1").facts.push(
    timelineFact("related_timeline_id", `price-${date}`),
  );
  const explicit = projectKeyEvents(explicitReference).filter((event) => event.kind === "PRICE_RULE");
  assert.deepEqual(explicit.map((event) => event.criterionRef), ["persisted-signal-1"]);

  const multipleQualifiedCriteria = structuredClone(workspace);
  multipleQualifiedCriteria.selected_company.rule_evaluations[1].result = "TRIGGERED";
  multipleQualifiedCriteria.selected_company.timeline.find((item) => item.id === "event-persisted-signal-1").facts.push(
    timelineFact("related_timeline_id", `price-${date}`),
  );
  assert.deepEqual(
    projectKeyEvents(multipleQualifiedCriteria)
      .filter((event) => event.kind === "PRICE_RULE")
      .map((event) => event.criterionRef),
    ["SINGLE_DAY_DRAWDOWN"],
    "formal-date PRICE keeps the first qualified persisted criterion only",
  );

  const sharedRefsAreNotReferences = structuredClone(workspace);
  sharedRefsAreNotReferences.selected_company.rule_evaluations[0].result = "NOT_TRIGGERED";
  assert.equal(
    projectKeyEvents(sharedRefsAreNotReferences).some((event) => event.kind === "PRICE_RULE"),
    false,
  );
});

test("Key Events keeps only the first backend-order derived change per kind without magnitude language", () => {
  const projected = projectKeyEvents(keyEventWorkspace());
  const scores = projected.filter((event) => event.kind === "SCORE_CHANGE");
  assert.equal(scores.length, 1);
  assert.equal(scores[0].date, date);
  assert.deepEqual(scores[0].facts, [
    timelineFact("before_final_score", 60, "score"),
    timelineFact("after_final_score", 61, "score"),
    timelineFact("before_rating", "AA"),
    timelineFact("after_rating", "AAA"),
  ]);
  assert.deepEqual(scores[0].sourceRefs, ["score-old", "score-new"]);

  const themes = projected.filter((event) => event.kind === "THEME_CHANGE");
  assert.equal(themes.length, 1);
  assert.deepEqual(themes.map((event) => event.date), [date]);
  assert.deepEqual(themes[0].facts, [
    timelineFact("before_theme_index", 109, "index"),
    timelineFact("after_theme_index", 111, "index"),
  ]);
  for (const event of [...scores, ...themes]) {
    assert.doesNotMatch(`${event.title} ${event.facts.map((fact) => fact.label).join(" ")}`, /important|significant|magnitude/i);
  }
});

test("Key Events empty state and source fail closed without frontend numeric criteria", () => {
  const workspace = keyEventWorkspace();
  workspace.selected_company.rule_events = [];
  workspace.selected_company.rule_evaluations.forEach((rule) => { rule.result = "NOT_TRIGGERED"; });
  workspace.selected_company.timeline = workspace.selected_company.timeline.filter((item) => item.type === "PRICE");
  assert.deepEqual(projectKeyEvents(workspace), []);

  const source = readFileSync("src/lib/research-dashboard/key-events.ts", "utf8");
  assert.doesNotMatch(source, /change_pct\s*(?:<=|>=|<|>)\s*-?\d/);
  assert.doesNotMatch(source, /(?:volume|turnover)\s*(?:\*|\/|<=|>=|<|>)\s*\d/);
  for (const forbidden of ["-1", "-5", "-7", "volume multiple"]) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});

test("Market and Theme visual projections preserve exact available history without synthesis", () => {
  const marketHistory = [
    { date, status: "YELLOW" },
    { date: "2026-08-09", status: "GREEN" },
    { date: "2026-08-08", status: "RED" },
  ];
  assert.deepEqual(projectMarketStatusTrajectory({ date, availability: "AVAILABLE", history: marketHistory }), {
    points: marketHistory,
    currentIndex: 0,
  });
  assert.deepEqual(projectMarketStatusTrajectory({ date, availability: "UNAVAILABLE", history: marketHistory }), {
    points: [],
    currentIndex: null,
  });

  const indexHistory = [
    { date, value: 111, change_pct: 1.2 },
    { date: "2026-08-09", value: 109, change_pct: null },
  ];
  assert.deepEqual(projectThemeIndexTrend({ date, index_availability: "AVAILABLE", index_history: indexHistory }), {
    points: indexHistory,
    currentIndex: 0,
    min: 109,
    max: 111,
  });
  assert.deepEqual(projectThemeIndexTrend({ date, index_availability: "UNAVAILABLE", index_history: indexHistory }), {
    points: [],
    currentIndex: null,
    min: null,
    max: null,
  });
});

test("Market and Theme visualization adapters clone and sort dates ascending without mutating Raw projections", () => {
  const marketHistory = [
    { date, status: "YELLOW" },
    { date: "2026-08-08", status: "RED" },
    { date: "2026-08-09", status: "GREEN" },
  ];
  const marketInput = { date, availability: "AVAILABLE", history: marketHistory };
  const rawMarket = projectMarketStatusTrajectory(marketInput);
  const visualMarket = stockPresentationModule.projectMarketStatusVisualization(marketInput);
  assert.deepEqual(rawMarket.points.map((point) => point.date), [date, "2026-08-08", "2026-08-09"]);
  assert.deepEqual(visualMarket.points.map((point) => point.date), ["2026-08-08", "2026-08-09", date]);
  assert.equal(visualMarket.currentIndex, 2);
  assert.deepEqual(marketHistory.map((point) => point.date), [date, "2026-08-08", "2026-08-09"]);

  const themeHistory = [
    { date, value: 111, change_pct: 1.2 },
    { date: "2026-08-08", value: 107, change_pct: -0.5 },
    { date: "2026-08-09", value: 109, change_pct: null },
  ];
  const themeInput = { date, index_availability: "AVAILABLE", index_history: themeHistory };
  const rawTheme = projectThemeIndexTrend(themeInput);
  const visualTheme = stockPresentationModule.projectThemeIndexVisualization(themeInput);
  assert.deepEqual(rawTheme.points.map((point) => point.date), [date, "2026-08-08", "2026-08-09"]);
  assert.deepEqual(visualTheme.points.map((point) => point.date), ["2026-08-08", "2026-08-09", date]);
  assert.equal(visualTheme.currentIndex, 2);
  assert.deepEqual(themeHistory.map((point) => point.date), [date, "2026-08-08", "2026-08-09"]);
});

test("Raw lazy content announces a single post-mount focus handshake for owned deep links", () => {
  assert.equal(evidenceNavigationModule.resolveDetailReadyFocus("#raw-evidence", "#raw-evidence"), "#raw-evidence");
  assert.equal(evidenceNavigationModule.resolveDetailReadyFocus("#provenance", "#provenance"), "#provenance");
  assert.equal(evidenceNavigationModule.resolveDetailReadyFocus("#triggered-rules", "#triggered-rules"), "#triggered-rules");
  assert.equal(evidenceNavigationModule.resolveDetailReadyFocus("#raw-evidence", "#provenance"), null);
  assert.equal(evidenceNavigationModule.resolveDetailReadyFocus("#timeline", "#timeline"), null);
  const raw = readFileSync("src/components/research-dashboard/raw-evidence-methodology.tsx", "utf8");
  const client = readFileSync("src/components/research-evidence/stock-evidence-client.tsx", "utf8");
  assert.match(raw, /STOCK_DETAIL_TARGET_READY_EVENT/);
  assert.match(raw, /dispatchEvent\(new CustomEvent/);
  assert.match(client, /STOCK_DETAIL_TARGET_READY_EVENT/);
  assert.match(client, /resolveDetailReadyFocus/);
  assert.match(client, /addEventListener\(STOCK_DETAIL_TARGET_READY_EVENT/);
  assert.match(client, /removeEventListener\(STOCK_DETAIL_TARGET_READY_EVENT/);
});

test("Raw deep links resolve and scroll the mounted internal target, never the outer Raw owner", () => {
  const provenance = evidenceNavigationModule.detailFocusDecision("#provenance");
  const conditions = evidenceNavigationModule.detailFocusDecision("#triggered-rules");
  const methodology = evidenceNavigationModule.detailFocusDecision("#raw-evidence");
  const timeline = evidenceNavigationModule.detailFocusDecision("#timeline");

  assert.equal(evidenceNavigationModule.resolveMountedDetailFocusTarget(provenance, false), null);
  assert.equal(evidenceNavigationModule.resolveMountedDetailFocusTarget(provenance, true), "raw-evidence-provenance");
  assert.equal(evidenceNavigationModule.resolveMountedDetailFocusTarget(conditions, true), "raw-evidence-conditions");
  assert.equal(evidenceNavigationModule.resolveMountedDetailFocusTarget(methodology, true), "raw-evidence-methodology-heading");
  assert.equal(evidenceNavigationModule.resolveMountedDetailFocusTarget(timeline, false), "timeline");
  assert.equal(evidenceNavigationModule.shouldApplyMountedDetailFocus(null, "raw-evidence-methodology-heading"), true);
  assert.equal(evidenceNavigationModule.shouldApplyMountedDetailFocus("raw-evidence-methodology-heading", "raw-evidence-methodology-heading"), false);

  const raw = readFileSync("src/components/research-dashboard/raw-evidence-methodology.tsx", "utf8");
  const sources = readFileSync("src/components/research-evidence/source-list.tsx", "utf8");
  const client = readFileSync("src/components/research-evidence/stock-evidence-client.tsx", "utf8");
  assert.match(client, /focusTarget\.scrollIntoView\(\{ block: "start" \}\)/);
  assert.match(client, /shouldApplyMountedDetailFocus\(document\.activeElement\?\.id \?\? null, focusTargetId\)/);
  assert.doesNotMatch(client, /target\.scrollIntoView/);
  for (const target of ["raw-evidence-methodology-heading", "raw-evidence-conditions"]) {
    assert.match(raw, new RegExp(`id="${target}"[\\s\\S]{0,260}scroll-mt-24[\\s\\S]{0,260}focus:outline`), target);
  }
  assert.match(sources, /id=\{id\}[\s\S]{0,240}scroll-mt-24[\s\S]{0,240}focus:outline/);
});

test("Batch7 Stock Detail loading shells preserve the route H1 and reduced-motion-safe status", () => {
  const panel = readFileSync("src/components/research-evidence/request-state-panel.tsx", "utf8");
  const suspense = readFileSync("src/components/research-evidence/evidence-suspense-fallback.tsx", "utf8");

  assert.match(panel, /state\.kind === "idle" \|\| state\.kind === "loading"[\s\S]*<h1 id="request-loading-heading"/);
  assert.match(panel, /request-loading-heading[\s\S]*role="status"|role="status"[\s\S]*request-loading-heading/);
  assert.match(panel, /motion-reduce:animate-none/);
  assert.match(suspense, /<h1 id="request-suspense-heading"/);
  assert.match(suspense, /role="status"[\s\S]*motion-reduce:animate-none/);
});

test("Batch7 mobile ranking marks preserve 44px touch targets without changing desktop density", () => {
  const distribution = readFileSync("src/components/research-evidence/ranking-distribution.tsx", "utf8");

  assert.match(distribution, /grid-cols-\[repeat\(auto-fit,minmax\(44px,1fr\)\)\]/);
  assert.match(distribution, /max-lg:flex/);
  assert.match(distribution, /max-lg:flex-wrap/);
  assert.match(distribution, /max-lg:w-11/);
  assert.match(distribution, /sm:grid-cols-\[repeat\(26,minmax\(0,1fr\)\)\]/);
  assert.match(distribution, /lg:grid-cols-\[repeat\(91,minmax\(0,1fr\)\)\]/);
  assert.match(distribution, /interactiveMarks = view\.marks\.filter/);
  assert.match(distribution, /tabIndex=\{mark\.tabIndex\}/);
});

test("Batch7 request success focus never steals an established user focus", () => {
  assert.equal(shouldScheduleRequestStateFocus(false, null), false);
  assert.equal(shouldScheduleRequestStateFocus(true, null), true);
  assert.equal(shouldScheduleRequestStateFocus(false, "research-workspace-heading"), true);
  for (const tagName of [null, "BODY", "HTML"]) {
    assert.equal(shouldApplyRequestSuccessFocus(tagName, false), true);
  }
  for (const tagName of ["A", "BUTTON", "H1", "MAIN"]) {
    assert.equal(shouldApplyRequestSuccessFocus(tagName, false), false);
    assert.equal(shouldApplyRequestSuccessFocus(tagName, true), true);
  }

  const home = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");
  const detail = readFileSync("src/components/research-evidence/stock-evidence-client.tsx", "utf8");
  assert.match(home, /id === "research-workspace-heading"/);
  assert.match(home, /shouldScheduleRequestStateFocus\(Boolean\(ownedHashTarget\), stateTarget\)/);
  assert.doesNotMatch(home, /state\.kind === "data"[\s\S]{0,120}!shouldApplyRequestSuccessFocus/);
  for (const client of [home, detail]) {
    assert.match(client, /shouldApplyRequestSuccessFocus\(\s*document\.activeElement\?\.tagName \?\? null,/);
  }
});

test("Batch8 Homepage entry focuses the success heading without scrolling while owned targets keep anchor scrolling", () => {
  assert.deepEqual(
    resolveHomepageFocusBehavior("research-workspace-heading", false),
    { focus: true, scroll: false, scrollOffset: 0 },
  );
  assert.deepEqual(
    resolveHomepageFocusBehavior("research-network", true),
    { focus: true, scroll: true, scrollOffset: 0 },
  );
  assert.deepEqual(
    resolveHomepageFocusBehavior("evidence-overview", true),
    { focus: true, scroll: true, scrollOffset: 0 },
  );
  assert.deepEqual(
    resolveHomepageFocusBehavior("request-error-heading", false),
    { focus: true, scroll: true, scrollOffset: 80 },
  );
  assert.deepEqual(
    resolveHomepageFocusBehavior("request-empty-heading", false),
    { focus: true, scroll: true, scrollOffset: 80 },
  );
  assert.deepEqual(
    resolveHomepageFocusBehavior("retry-evidence-button", false),
    { focus: true, scroll: true, scrollOffset: 80 },
  );

  const client = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");
  assert.match(client, /resolveHomepageFocusBehavior/);
  assert.match(client, /behavior\.scroll[\s\S]{0,160}scrollIntoView/);
  assert.match(client, /behavior\.scrollOffset[\s\S]{0,160}window\.scrollBy/);
  assert.match(client, /target\?\.focus\(\{ preventScroll: true \}\)/);
});

test("Batch7 mobile skip and chart attribution links expose 44px hit areas", () => {
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  const chart = readFileSync("src/components/research-dashboard/interactive-price-activity.tsx", "utf8");

  assert.match(layout, /href="#main-content"[\s\S]{0,320}min-h-11[\s\S]{0,160}min-w-11/);
  assert.match(layout, /href="#main-content"[\s\S]{0,360}motion-reduce:transition-none/);
  assert.match(chart, /data-price-chart-owner/);
  assert.match(chart, /\[&_#tv-attr-logo\]:min-h-11/);
  assert.match(chart, /\[&_#tv-attr-logo\]:min-w-11/);
});

test("Batch6 composition owns one lazy Raw tree, meaningful context visuals, and no forbidden primary modules", () => {
  const dashboard = readFileSync("src/components/research-dashboard/stock-research-dashboard.tsx", "utf8");
  const raw = readFileSync("src/components/research-dashboard/raw-evidence-methodology.tsx", "utf8");
  const keyEvents = readFileSync("src/components/research-dashboard/key-events.tsx", "utf8");
  const market = readFileSync("src/components/research-evidence/market-context.tsx", "utf8");
  const theme = readFileSync("src/components/research-evidence/theme-context.tsx", "utf8");

  assert.match(dashboard, /<KeyEvents\s+workspace=\{workspace\}/);
  assert.match(dashboard, /<RawEvidenceMethodology\s+id="raw-evidence"/);
  assert.doesNotMatch(dashboard, /function RawEvidence(?:Disclosure|Content)/);
  assert.match(raw, /mountAudit\s*&&\s*\(/);
  assert.equal((raw.match(/projectRawEvidenceAudit\(/g) ?? []).length, 1);
  for (const retained of ["RuleEvaluations", "ConclusionPanel", "EvidenceTimeline", "SourceList", "raw-evidence-conditions", "raw-evidence-provenance"]) {
    assert.equal(raw.includes(retained), true, retained);
  }
  assert.match(keyEvents, /No qualified key events in the current evidence\./);
  assert.match(market, /data-market-state-trajectory/);
  assert.match(theme, /data-theme-index-trend/);
  assert.match(market, /data-market-state-scale/);
  assert.match(theme, /data-theme-time-direction/);
  assert.match(`${market}\n${theme}`, /data-visual-start-date/);
  assert.match(`${market}\n${theme}`, /data-visual-end-date/);
  assert.match(`${market}\n${theme}`, /<svg/);
  assert.match(`${market}\n${theme}`, /Semantic (?:history|fallback)|sr-only/i);

  assert.deepEqual(STOCK_DETAIL_MODULE_IDS, [
    "evidence-summary",
    "price-activity",
    "score-decomposition",
    "market-context",
    "timeline",
    "raw-evidence",
  ]);
  assert.doesNotMatch(`${dashboard}\n${raw}\n${keyEvents}`, /Money\s*Flow|money[-_ ]?flow|Research Outputs/i);
});

test("Header and Hero source consume shared builders while native stage links remain available", () => {
  const nav = readFileSync("src/components/nav.tsx", "utf8");
  const hero = readFileSync("src/components/scene-3d/hero-3d.tsx", "utf8");
  assert.match(nav, /buildHeaderHomeLinks/);
  assert.deepEqual(HOME_NAV_ITEMS.map((item) => item.label), ["Research System", "Research Evidence", "Methodology"]);
  assert.doesNotMatch(nav, /\b(?:overflow-hidden|truncate)\b/);
  assert.match(nav, /text-\[0\.625rem\][^"\n]*sm:text-xs/);
  assert.match(hero, /buildHeroHomeLinks/);
  assert.match(hero, /<Link href=\{links\[index\]\.href\}/);
  assert.match(hero, /<EvidenceCta href=\{ctaHref\}/);
  assert.doesNotMatch(hero, /\/themes\/AI\/ranking/);
});

test("Hero geometry sources and scene constants remain frozen across interaction wiring", () => {
  const digest = (path) => createHash("sha256").update(readFileSync(path)).digest("hex").toUpperCase();
  assert.equal(digest("src/components/scene-3d/ai-node.tsx"), "2C39B7C0B1D17015A5115BDFA8DAAD38AD8048BAB429E950AEB7D603F15B8BF9");
  assert.equal(digest("src/components/scene-3d/research-network.ts"), "5DA4BE084D15B0F65CD5923FDAA3326AA0AC9B8C844950877117B9237BC6CB3A");
  const hero = readFileSync("src/components/scene-3d/hero-3d.tsx", "utf8");
  for (const constant of [
    "camera={{ position: [0, 3, 12], fov: 60, near: 0.1, far: 300 }}",
    '<fogExp2 attach="fog" args={["#000000", 0.014]} />',
    '<ambientLight intensity={0.3} />',
    '<pointLight position={[0, 5, -10]} intensity={0.6} color="#ffffff" />',
    "coreTarget={[1.5, -0.2, -0.2]}",
    "nearOffset={[0, 0.8, 8.5]}",
    "farOffset={[0, 2.2, 14.5]}",
    "initialZoomT={0.55}",
    "<Bloom intensity={0.35} luminanceThreshold={0.55} luminanceSmoothing={0.75} />",
  ]) assert.equal(hero.includes(constant), true, constant);
});

test("Homepage safe composition excludes legacy page ownership and trading copy", () => {
  const page = readFileSync("src/app/page.tsx", "utf8");
  const dashboard = [
    "src/components/research-dashboard/homepage-v2.tsx",
    "src/components/research-dashboard/research-conditions-section.tsx",
    "src/components/research-dashboard/research-outputs-section.tsx",
  ].map((path) => readFileSync(path, "utf8")).join("\n");
  for (const legacy of ["SnapScroll", "section-report", "section-assistant", "section-signals"]) assert.equal(page.includes(legacy), false);
  assert.doesNotMatch(dashboard, /\b(?:buy|sell|position|confidence|ready|avoid)\b/i);
});

test("Homepage transition keeps all five exact-date facts in a compact mobile grid", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const heroSource = readFileSync("src/components/scene-3d/hero-3d.tsx", "utf8");
  assert.match(homepage, /grid-cols-3/);
  assert.match(heroSource, /data-hero-mobile-network-stage[^>]+h-\[210px\]/);
  for (const label of ["Research date", "Market state", "Research state", "Evidence coverage", "Theme coverage"]) assert.match(homepage, new RegExp(label));
});

test("Homepage request states preserve typed empty and error contracts", () => {
  assert.deepEqual(projectHomepageRequestState({ kind: "loading", requestId: 1 }), {
    kind: "loading",
    retryable: false,
    status: null,
    code: null,
    requestId: null,
  });
  assert.deepEqual(projectHomepageRequestState({
    kind: "empty",
    requestId: 1,
    empty: { code: "NO_RESEARCH_SNAPSHOT", message: "No exact snapshot", requested_theme: "AI", requested_date: date, requested_code: null, available_dates: [date] },
  }), { kind: "empty", retryable: false, status: null, code: "NO_RESEARCH_SNAPSHOT", requestId: null });
  assert.deepEqual(projectHomepageRequestState({ kind: "error", requestId: 2, status: 503, canRetry: true, error: { code: "EVIDENCE_READ_FAILED", message: "Read failed", retryable: true, request_id: "req-2" } }), { kind: "error", retryable: true, status: 503, code: "EVIDENCE_READ_FAILED", requestId: "req-2" });
  assert.deepEqual(projectHomepageRequestState({ kind: "error", requestId: 3, status: 422, canRetry: false, error: { code: "EVIDENCE_CONFIG_INVALID", message: "Invalid configuration", retryable: false, request_id: "req-3" } }), { kind: "error", retryable: false, status: 422, code: "EVIDENCE_CONFIG_INVALID", requestId: "req-3" });
});

test("Homepage request reducer ignores stale responses and lifecycle aborts replacement and unmount", () => {
  const first = reduceEvidenceRequest(initialEvidenceRequestState, { type: "start", requestId: 1 });
  const second = reduceEvidenceRequest(first, { type: "start", requestId: 2 });
  const stale = reduceEvidenceRequest(second, { type: "resolveEmpty", requestId: 1, empty: { code: "NO_RESEARCH_SNAPSHOT", message: "old", requested_theme: "AI", requested_date: null, requested_code: null, available_dates: [] } });
  assert.deepEqual(stale, second);
  const calls = [];
  const next = beginEvidenceRequest({ requestId: 1, controller: { abort: () => calls.push("old") } }, 2, { abort: () => calls.push("new") });
  assert.deepEqual(calls, ["old"]);
  assert.deepEqual(cancelEvidenceRequest(next), { requestId: 2, controller: null });
  assert.deepEqual(calls, ["old", "new"]);
});

test("Homepage link focus accepts only same-home owned destinations", () => {
  assert.equal(resolveHomepageLinkFocusTarget("/?theme=AI#evidence-overview", "http://local.test/"), "evidence-overview");
  assert.equal(resolveHomepageLinkFocusTarget("http://local.test/?theme=AI#system-proof", "http://local.test/"), "system-proof");
  assert.equal(resolveHomepageLinkFocusTarget("/stocks/002049#evidence-summary", "http://local.test/"), null);
  assert.equal(resolveHomepageLinkFocusTarget("/#foreign", "http://local.test/"), null);
  assert.equal(resolveHomepageLinkFocusTarget("https://other.test/#research-state", "http://local.test/"), null);
});

test("Homepage link announcement emits exactly one validated owned destination", () => {
  const emitted = [];
  assert.equal(announceHomepageLinkFocus("/?theme=AI#research-state", "http://local.test/", id => emitted.push(id)), "research-state");
  assert.equal(announceHomepageLinkFocus("/report", "http://local.test/", id => emitted.push(id)), null);
  assert.equal(announceHomepageLinkFocus("/#invalid", "http://local.test/", id => emitted.push(id)), null);
  assert.deepEqual(emitted, ["research-state"]);
});

test("every typed request state owns the seven Homepage sections in exact order", () => {
  const states = [
    { kind: "idle" },
    { kind: "loading", requestId: 1 },
    { kind: "empty", requestId: 1, empty: { code: "NO_RESEARCH_SNAPSHOT", message: "No data", requested_theme: "AI", requested_date: date, requested_code: null, available_dates: [] } },
    { kind: "error", requestId: 1, status: 503, canRetry: true, error: { code: "EVIDENCE_READ_FAILED", message: "Unavailable", retryable: true, request_id: "safe" } },
    { kind: "error", requestId: 1, status: 422, canRetry: false, error: { code: "INVALID_DATE", message: "Invalid", retryable: false, request_id: "safe" } },
  ];
  for (const state of states) {
    const owners = projectHomepageSectionOwners(state);
    assert.deepEqual(owners.map((owner) => owner.id), HOME_SECTION_IDS);
    assert.equal(owners.every((owner) => owner.message.length > 0), true);
    assert.equal(owners.some((owner) => /91\/91|5\/5|TRACEABLE/.test(owner.message)), false);
  }
});

test("Homepage focus keeps owned anchors in every request state and uses typed fallback otherwise", () => {
  assert.equal(resolveHomepageStateFocusTarget("#market-context", "request-error-heading"), "market-context");
  assert.equal(resolveHomepageStateFocusTarget("#system-proof", "request-empty-heading"), "system-proof");
  assert.equal(resolveHomepageStateFocusTarget("#foreign", "request-error-heading"), "request-error-heading");
  assert.equal(resolveHomepageStateFocusTarget("", null), "research-workspace-heading");
});

test("Hero proof is honest for loading, empty, errors, complete data, and partial data", () => {
  for (const state of [
    { kind: "idle" },
    { kind: "loading", requestId: 1 },
    { kind: "empty", requestId: 1, empty: { code: "NO_RESEARCH_SNAPSHOT" } },
    { kind: "error", requestId: 1, status: 500, canRetry: true, error: { code: "EVIDENCE_READ_FAILED" } },
  ]) {
    const proof = projectHeroProof(state);
    assert.equal(proof.items.some((item) => /91\/91|5\/5|TRACEABLE/.test(item)), false);
  }
  const data = {
    kind: "data",
    requestId: 1,
    workspace: {
      research_state: "COMPLETE",
      coverage: {
        stock_rows: { expected: 7, observed: 7, status: "COMPLETE" },
        score_rows: { expected: 7, observed: 7, status: "COMPLETE" },
        market_indices: { expected: 3, observed: 3, status: "COMPLETE" },
        theme_index: { expected: 1, observed: 1, status: "COMPLETE" },
      },
      provenance: [{ id: "one" }, { id: "two" }],
    },
  };
  assert.deepEqual(projectHeroProof(data), {
    label: "Exact-date research snapshot",
    items: ["7/7 STOCK COVERAGE", "7/7 SCORE COVERAGE", "3/3 MARKET INDEX", "1/1 THEME INDEX", "2 PROVENANCE SOURCES"],
  });
  const partial = structuredClone(data);
  partial.workspace.research_state = "INSUFFICIENT";
  partial.workspace.coverage.score_rows = { expected: 7, observed: 4, status: "INCOMPLETE" };
  assert.equal(projectHeroProof(partial).label, "Partial exact-date snapshot");
  assert.equal(projectHeroProof(partial).items[0], "7/7 STOCK COVERAGE");
  assert.equal(projectHeroProof(partial).items[1], "4/7 SCORE COVERAGE");
});

test("Homepage context is shared for root and explicit query variants", () => {
  const cases = [
    [{}, { theme: "AI", date: undefined }],
    [{ theme: "Other" }, { theme: "Other", date: undefined }],
    [{ date }, { theme: "AI", date }],
    [{ theme: "AI", date }, { theme: "AI", date }],
  ];
  for (const [input, expected] of cases) {
    const context = resolveHomepageContext(input);
    assert.deepEqual(context, expected);
    assert.deepEqual(buildHeaderHomeLinks(context).map(x => x.href), ["research-network", "evidence-overview", "system-proof"].map(section => buildHomeSectionHref({ ...context, section })));
    assert.deepEqual(buildHeroHomeLinks(context).map(x => x.href), ["market-context", "research-state", "evidence-overview", "research-outputs"].map(section => buildHomeSectionHref({ ...context, section })));
  }
  assert.throws(() => resolveHomepageContext({ theme: ["AI", "Other"] }), /theme/i);
  assert.throws(() => resolveHomepageContext({ date: [date, date] }), /date/i);
});

test("Research Engine projection consumes root facts and never selected-company conclusions", () => {
  const workspace = {
    research_date: date,
    research_state: "CONSTRAINED",
    pipeline_version_availability: "UNAVAILABLE",
    coverage: {
      stock_rows: { expected: 91, observed: 90, status: "INCOMPLETE", source_date: date },
      score_rows: { expected: 91, observed: 89, status: "INCOMPLETE", source_date: date },
      market_indices: { expected: 5, observed: 5, status: "COMPLETE", source_date: date },
      theme_index: { expected: 1, observed: 1, status: "COMPLETE", source_date: date },
    },
    warnings: [{ code: "COVERAGE", message: "Persisted score coverage is incomplete", severity: "WARNING", source_refs: [] }],
    selected_company: { conclusion: { summary: "must not escape" } },
  };
  const projected = projectResearchEngineState(workspace);
  assert.equal(projected.researchDate, date);
  assert.equal(projected.researchState, "CONSTRAINED");
  assert.equal(projected.coverage, "90/91 stocks · 89/91 scores");
  assert.deepEqual(projected.constraints, ["Persisted score coverage is incomplete"]);
  assert.equal(projected.capabilityText, "Review is limited to persisted evidence under the recorded constraints.");
  assert.equal(projected.primaryConstraint, "Persisted score coverage is incomplete");
  assert.equal(projected.pipelineLabel, "Pipeline version availability");
  assert.equal(JSON.stringify(projected).includes("must not escape"), false);
  assert.equal(JSON.stringify(projected).includes("Provider status"), false);

  const noWarnings = { ...workspace, research_state: "COMPLETE", warnings: [], selected_company: { conclusion: { summary: "different hidden conclusion" } } };
  assert.equal(projectResearchEngineState(noWarnings).capabilityText, "Persisted exact-date workspace is available for review.");
  assert.equal(projectResearchEngineState(noWarnings).primaryConstraint, "No persisted root constraint");
  assert.equal(projectResearchEngineState({ ...noWarnings, research_state: "INSUFFICIENT" }).capabilityText, "Persisted evidence does not support a complete system-level research conclusion.");
  const reordered = { ...workspace, warnings: [
    { code: "FIRST", message: "First backend warning", severity: "WARNING", source_refs: [] },
    { code: "SECOND", message: "Second backend warning", severity: "WARNING", source_refs: [] },
  ] };
  assert.equal(projectResearchEngineState(reordered).primaryConstraint, "First backend warning");
});

test("real Homepage composition consumes typed state, shared context, focus, and engine projections", () => {
  const client = readFileSync("src/components/research-dashboard/research-system-client.tsx", "utf8");
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const engine = readFileSync("src/components/research-dashboard/research-engine-state.tsx", "utf8");
  const systemProof = readFileSync("src/components/research-dashboard/system-proof-section.tsx", "utf8");
  const nav = readFileSync("src/components/nav.tsx", "utf8");
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(client, /resolveHomepageStateFocusTarget/);
  assert.match(client, /scheduleOwnedFocus/);
  assert.match(client, /onRetry=\{load\}/);
  assert.match(homepage, /state: EvidenceRequestState/);
  assert.match(homepage, /projectHomepageSectionOwners\(state\)/);
  assert.match(homepage, /projectHeroProof\(state\)/);
  assert.match(homepage, /sectionOwners\.slice\(1\)\.map/);
  assert.match(engine, /projectResearchEngineState/);
  assert.match(engine, /engine\.capabilityText/);
  assert.match(engine, /engine\.primaryConstraint/);
  assert.match(nav, /resolveHomepageContext/);
  assert.match(page, /resolveHomepageContext/);
  assert.doesNotMatch([homepage, engine, systemProof].join("\n"), /Provider status/);
  assert.match(systemProof, /Pipeline version availability/);
});
