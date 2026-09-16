import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  PRICE_REVEAL_DURATION_MS,
  projectPriceMarketStructure,
  resolvePriceRevealFrame,
} from "../.test-build-research-evidence/research-evidence/price-presentation.js";
import {
  TIMELINE_FILTERS,
  filterTimeline,
  filterTimelineByDate,
  timelineDatesForFilter,
  filteredTimelineDateRows,
  persistedTimelineEventIds,
  projectResearchTimeline,
  resolveTimelineDateKey,
  resolveTimelineDateSelection,
  resolveTimelineFilterKey,
  resolveTimelineDateForFilter,
  timelineSelectionFromRecord,
  visualTimelineDateRows,
  resolveTimelineSelection,
  selectTimelineRecord,
  timelineTabState,
} from "../.test-build-research-evidence/research-evidence/timeline.js";
import {
  projectMarketContext,
  projectRuleAudit,
  projectStrengthComponents,
  projectThemeContext,
} from "../.test-build-research-evidence/research-evidence/detail-presentation.js";
import {
  PAGE_ANCHORS,
  buildEvidenceHref,
  detailFocusDecision,
  resolveDetailReadyFocus,
  resolveMountedDetailFocusTarget,
} from "../.test-build-research-evidence/research-evidence/navigation.js";

const frontend = path.resolve(import.meta.dirname, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");
const date = "2026-08-10";

const timeline = [
  { id: "price-1", date, type: "PRICE", title: "Exact price", facts: [{ label: "Close", value: 68, unit: "CNY" }], source_refs: ["stock_daily"] },
  { id: "score-1", date, type: "SCORE", title: "Persisted score", facts: [], source_refs: ["stock_scores"] },
  { id: "theme-1", date, type: "THEME", title: "Theme context", facts: [], source_refs: ["theme_index"] },
  { id: "event-1", date, type: "RULE_EVENT", title: "Persisted event", facts: [], source_refs: ["signals"] },
];

const validPriceFacts = [
  { label: "open", value: 67, unit: "price" },
  { label: "high", value: 69, unit: "price" },
  { label: "low", value: 66, unit: "price" },
  { label: "close", value: 68, unit: "price" },
  { label: "volume", value: 123456, unit: "volume" },
  { label: "amount", value: 9876543, unit: "amount" },
  { label: "change_pct", value: 1.16, unit: "percent" },
  { label: "turnover", value: 2.4, unit: "percent" },
];
const priceTimeline = (facts = validPriceFacts, itemDate = date) => [{
  id: `price-${itemDate}`,
  date: itemDate,
  type: "PRICE",
  title: "Persisted price snapshot",
  facts,
  source_refs: ["stock_daily"],
}];

test("detail route is a Next 16 server Suspense shell", () => {
  const page = read("src/app/stocks/[code]/page.tsx");
  const client = read("src/components/research-evidence/stock-evidence-client.tsx");
  assert.match(page, /params:\s*Promise<\{\s*code:\s*string;?\s*\}>/);
  assert.match(page, /<Suspense[\s\S]*<StockEvidenceClient code=\{code\}/);
  assert.doesNotMatch(page, /useSearchParams|useRouter|fetchStockDetail|fetchSignals|recharts|gsap/);
  assert.match(client, /"use client"/);
  assert.match(client, /useSearchParams/);
  assert.match(client, /fetchResearchEvidence\(\{\s*theme,\s*date,\s*code,/);
  assert.doesNotMatch(client, /fetchStockDetail|fetchSignals|calculate|movingAverage|candlestick/);
});

test("detail workspace preserves legacy anchors while ordinary composition omits score audit UI", () => {
  assert.deepEqual(PAGE_ANCHORS.detail, [
    "evidence-summary",
    "price-activity",
    "score-decomposition",
    "market-context",
    "timeline",
    "raw-evidence",
  ]);
  assert.equal(
    buildEvidenceHref({ page: "detail", theme: "AI", code: "002049", date, anchor: "timeline" }),
    `/stocks/002049?theme=AI&date=${date}#timeline`,
  );
  const source = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  const explanation = read("src/components/research-dashboard/research-explanation.tsx");
  const presentation = read("src/lib/research-dashboard/stock-presentation.ts");
  const score = read("src/components/research-dashboard/engine-score-panel.tsx");
  assert.match(explanation, /id="evidence-summary"/);
  assert.match(score, /id="score-decomposition"/);
  const ordered = [
    "<CompanyHeader",
    'id="price-activity"',
    "<ResearchExplanation",
    'data-secondary-screen="theme"',
    'id="market-context"',
    'data-secondary-screen="evidence"',
    "<EvidenceList",
    'id="timeline"',
    "<RelatedCandidates",
    'id="raw-evidence"',
  ];
  let cursor = -1;
  for (const id of ordered) {
    const next = source.indexOf(id);
    assert.ok(next > cursor, `${id} must follow the preceding section`);
    cursor = next;
  }
  assert.doesNotMatch(source, /id="ranking"|<OutputLinks|EngineScorePanel|WorkspaceStatusRail|score-decomposition|Recorded constraints/);
  assert.match(explanation, /projectWorkspaceAnalysis\(workspace, locale\)/);
  assert.match(explanation, /getWorkspaceCopy\(locale\)/);
  assert.match(explanation, /data-ai-analysis/);
  assert.equal((explanation.match(/data-ai-analysis-section/g) ?? []).length, 4);
  let analysisCursor = -1;
  for (const label of ["copy.aiAnalysis.fundFlow", "copy.aiAnalysis.position", "copy.aiAnalysis.catalyst", "copy.aiAnalysis.watch"]) {
    const next = explanation.indexOf(label);
    assert.ok(next > analysisCursor, `${label} must follow the preceding AI Analysis section`);
    analysisCursor = next;
  }
  assert.match(explanation, /copy\.aiAnalysis\.fundFlowPending/);
  assert.match(explanation, /copy\.aiAnalysis\.positionPending/);
  assert.match(explanation, /copy\.aiAnalysis\.catalystPending/);
  assert.match(explanation, /items=\{presentation\.watchNext\}/);
  assert.match(presentation, /workspace\.selected_company\.evidence_summary/);
  assert.match(presentation, /item\.category === "SUPPORT"[\s\S]*item\.category === "CONTEXT"/);
  assert.match(presentation, /item\.category === "CONSTRAINT"[\s\S]*item\.category === "DATA_GAP"/);
  assert.match(presentation, /WorkspaceAnalysisSemantic/);
  assert.match(presentation, /resolveWorkspaceAnalysisChartRange/);
  assert.doesNotMatch(presentation.slice(presentation.indexOf("export function projectWorkspaceAnalysis"), presentation.indexOf("export function projectPresentationAvailability")), /workspace\.conclusion|final_score|\.rank/);
  assert.match(presentation, /index_history\.length > 1/);
  assert.doesNotMatch(explanation, /workspace\.conclusion\.summary|projectStockResearchSnapshot|final_score|rating|unavailable_factors|contribution/);
  assert.doesNotMatch(explanation, /view\.primaryItems\.map/);
  assert.doesNotMatch(explanation, /grid-cols-4|repeat\(4/);
  assert.doesNotMatch(explanation, /\.sort\(|\.reverse\(/);
  assert.match(raw, /audit\.evidenceSummary\.map/);
  assert.match(raw, /sourceRefs/);
  for (const [label, metric] of [
    ["Stock coverage", "stockRows"],
    ["Score coverage", "scoreRows"],
    ["Market index coverage", "marketIndices"],
    ["Theme index coverage", "themeIndex"],
  ]) {
    assert.match(raw, new RegExp(`label: "${label}", metric: audit\\.coverage\\.${metric}`));
  }
  assert.match(raw, /coverageRows\.map/);
  assert.match(raw, /<dl[^>]*data-raw-coverage-audit/);
  assert.match(raw, /formatRawCoverageMetric\(row\.metric\)/);
  assert.match(raw, /id="raw-evidence-disclosure"/);
});

test("current Stock Detail pairs the primary chart with four-part AI Analysis while historical inspection stays separate", () => {
  const dashboard = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const explanation = read("src/components/research-dashboard/research-explanation.tsx");
  const historical = read("src/components/research-dashboard/historical-inspection-summary.tsx");
  const header = read("src/components/research-dashboard/company-header.tsx");
  const navigation = read("src/components/research-workspace/workspace-navigation.tsx");
  const context = read("src/components/research-dashboard/snapshot-context.tsx");

  assert.match(explanation, /projectWorkspaceAnalysis\(workspace, locale\)/);
  assert.match(explanation, /getWorkspaceCopy\(locale\)/);
  assert.match(explanation, /data-ai-analysis/);
  assert.equal((explanation.match(/data-ai-analysis-section/g) ?? []).length, 4);
  assert.doesNotMatch(header, /Persisted engine score|Configured-universe relative rating/);
  assert.doesNotMatch(header, /score\?\.rank|score\.final_score|grid-cols-\[minmax\(0,1fr\)_auto\]/);
  assert.match(navigation, /locale === "zh" \? "返回" : "Back"/);
  assert.match(navigation, /data-secondary-back/);
  assert.match(header, /company\.subject\.code/);
  assert.match(header, /workspace\.theme\.display_name/);
  assert.match(context, /getWorkspaceCopy\(locale\)/);
  assert.match(context, /projectWorkspaceResearchContext\(workspace\)/);
  assert.match(context, /copy\.coverage\[context\.coverageState\]/);
  assert.match(context, /formatHomepageResearchState\(locale, context\.researchState\)/);
  assert.doesNotMatch(context, /final_score|\.rank|methodology_fingerprint|unavailable_factors/);
  assert.doesNotMatch(historical, /projectWorkspaceAnalysis|projectHomepageBriefing|projectHomepageCandidates|getHomepageCopy|getWorkspaceCopy/);
  assert.match(dashboard, /\{current && <WorkspaceAnalysis[\s\S]*<ResearchExplanation workspace=\{workspace\} locale=\{locale\} \/>[\s\S]*<\/WorkspaceAnalysis>\}/);
  assert.doesNotMatch(dashboard, /<HistoricalInspectionSummary|<LinkedInspectionPanel/);
});

test("detail focus decisions preserve current anchors and deterministically map legacy anchors", () => {
  assert.deepEqual(detailFocusDecision("#timeline"), { targetId: "timeline", disclosureId: null, internalTargetId: null, scroll: true });
  assert.deepEqual(detailFocusDecision("#provenance"), { targetId: "raw-evidence", disclosureId: "raw-evidence-disclosure", internalTargetId: "raw-evidence-provenance", scroll: true });
  assert.deepEqual(detailFocusDecision("#triggered-rules"), { targetId: "raw-evidence", disclosureId: "raw-evidence-disclosure", internalTargetId: "raw-evidence-conditions", scroll: true });
  assert.deepEqual(detailFocusDecision("timeline"), { targetId: "timeline", disclosureId: null, internalTargetId: null, scroll: true });
  assert.deepEqual(detailFocusDecision("#ranking"), { targetId: "research-workspace-heading", disclosureId: null, internalTargetId: null, scroll: false });
  assert.deepEqual(detailFocusDecision("#missing"), { targetId: "research-workspace-heading", disclosureId: null, internalTargetId: null, scroll: false });
  assert.deepEqual(detailFocusDecision(""), { targetId: "research-workspace-heading", disclosureId: null, internalTargetId: null, scroll: false });
});

test("price projection consumes only exact timeline PRICE grammar", () => {
  const view = projectPriceMarketStructure(priceTimeline());
  assert.equal(view.state, "available");
  assert.deepEqual(view.points[0], {
    date,
    open: 67,
    high: 69,
    low: 66,
    close: 68,
    volume: 123456,
    amount: 9876543,
    changePct: 1.16,
    turnover: 2.4,
    sourceRefs: ["stock_daily"],
  });
  assert.match(view.activityNote, /Trading Activity/);
  assert.match(view.activityNote, /not capital flow/i);
  assert.match(view.textAlternative, /2026-08-10.*Open 67.*Close 68/);
  assert.equal(projectPriceMarketStructure([]).state, "unavailable");

  const bad = (facts, dates = [date]) =>
    projectPriceMarketStructure(dates.flatMap((itemDate) => priceTimeline(facts, itemDate)));
  assert.equal(bad(validPriceFacts.filter((fact) => fact.label !== "open")).state, "unavailable");
  assert.equal(bad([...validPriceFacts, validPriceFacts[0]]).state, "unavailable");
  assert.equal(bad([...validPriceFacts, { label: "vwap", value: 67.5, unit: "price" }]).state, "unavailable");
  assert.equal(bad(validPriceFacts.map((fact) => fact.label === "volume" ? { ...fact, unit: "shares" } : fact)).state, "unavailable");
  assert.equal(bad(validPriceFacts.map((fact) => fact.label === "amount" ? { ...fact, value: Infinity } : fact)).state, "unavailable");
  assert.equal(bad(validPriceFacts, [date, date]).state, "unavailable");
  assert.equal(bad(validPriceFacts.map((fact) => fact.label === "low" ? { ...fact, value: 68.5 } : fact)).state, "unavailable");
  const requiredOnly = validPriceFacts.filter((fact) => ["open", "high", "low", "close"].includes(fact.label));
  const requiredOnlyView = projectPriceMarketStructure(priceTimeline(requiredOnly));
  assert.equal(requiredOnlyView.state, "available");
  assert.deepEqual(requiredOnlyView.state === "available" && requiredOnlyView.points[0], {
    date,
    open: 67,
    high: 69,
    low: 66,
    close: 68,
    volume: null,
    amount: null,
    changePct: null,
    turnover: null,
    sourceRefs: ["stock_daily"],
  });
  assert.equal(requiredOnlyView.state === "available" && requiredOnlyView.volumeMax, null);
  const source = read("src/lib/research-evidence/price-presentation.ts");
  assert.doesNotMatch(source, /PriceEvidence|selected_company\.price|fetchStockDetail|candlestick|interpolat|synthetic/i);
});

test("B2 price reveal is bounded, immutable, and Reduced Motion resolves directly to the final frame", () => {
  assert.ok(PRICE_REVEAL_DURATION_MS >= 800 && PRICE_REVEAL_DURATION_MS <= 1500);
  assert.deepEqual(resolvePriceRevealFrame(0, false), {
    state: "initial",
    progress: 0,
    candleCoverLeftPercent: 0,
    activityCoverBottomPercent: 0,
  });
  assert.deepEqual(resolvePriceRevealFrame(0.5, false), {
    state: "revealing",
    progress: 0.5,
    candleCoverLeftPercent: 50,
    activityCoverBottomPercent: 50,
  });
  assert.deepEqual(resolvePriceRevealFrame(1, false), {
    state: "final",
    progress: 1,
    candleCoverLeftPercent: 100,
    activityCoverBottomPercent: 100,
  });
  assert.deepEqual(resolvePriceRevealFrame(0, true), resolvePriceRevealFrame(1, false));
  assert.deepEqual(resolvePriceRevealFrame(Number.NaN, false), resolvePriceRevealFrame(0, false));
  assert.ok(Object.isFrozen(resolvePriceRevealFrame(0.5, false)));

  const timeline = priceTimeline();
  const before = structuredClone(timeline);
  const view = projectPriceMarketStructure(timeline);
  resolvePriceRevealFrame(0.5, false);
  assert.deepEqual(timeline, before);
  assert.equal(view.state === "available" && view.points.length, 1);
});

test("interactive price activity renders exact candles, volume, and semantic rows", () => {
  const component = read(
    "src/components/research-dashboard/interactive-price-activity.tsx",
  );
  const wrapper = read(
    "src/components/research-evidence/price-market-structure.tsx",
  );
  assert.match(component, /createChart/);
  assert.match(component, /CandlestickSeries/);
  assert.match(component, /HistogramSeries/);
  assert.match(component, /projectChartChronology/);
  assert.match(component, /data-price-chart-owner/);
    assert.match(component, /copy\.unavailable/);
    assert.match(component, /point\.volume\?\.toLocaleString\(\) \?\? copy\.unavailable/);
  assert.doesNotMatch(component, /<table|copy\.exactRecords|copy\.coverageAudit/);
  assert.match(component, /data-chart-chrome[\s\S]*point\.open[\s\S]*point\.amount/);
  assert.match(component, /mode=\{chartState\.previewPoint \? "preview" : onReturnLatest \? "selected" : "latest"\}/);
  assert.match(component, /\{onReturnLatest && \([\s\S]*data-pinned-inspection-date[\s\S]*copy\.returnToSnapshot/);
  assert.match(component, /const pinnedMarker = useMemo\([\s\S]*\(\) => onReturnLatest[\s\S]*:\s*null/);
    assert.match(component, /copy\.activityDisclaimer/);
  assert.match(component, /createWorkspaceEntranceCoordinator/);
  assert.match(component, /coordinator\?\.subscribe\(applySnapshot\)/);
  assert.match(component, /resolvePriceRevealFrame/);
  assert.match(component, /data-price-reveal-state/);
  assert.match(component, /data-price-candle-reveal-mask/);
  assert.match(component, /data-price-activity-reveal-mask/);
  assert.match(component, /aria-hidden="true"/);
  assert.match(component, /pointer-events-none/);
  assert.match(component, /applySnapshot[\s\S]*snapshot\.klineProgress[\s\S]*snapshot\.volumeProgress/);
  assert.match(component, /coordinator\?\.resolveChart\(\{[\s\S]*activityAvailable:/);
  assert.match(component, /coordinator\?\.resolveChartError\(\)/);
  assert.doesNotMatch(component, /Promise\.all\(|\.animate\(/);
  assert.doesNotMatch(component, /(?:candles|volume)\.setData\([^)]*slice\(/);
  assert.doesNotMatch(component, /point\.(?:open|high|low|close|volume)\s*\*/);
  assert.equal((component.match(/tabIndex=\{0\}/g) ?? []).length, 1);
  assert.doesNotMatch(wrapper, /projectPriceMarketStructure/);
  assert.match(wrapper, /<InteractivePriceActivity/);
  assert.doesNotMatch(wrapper, /workspace\.selected_company\.price|copy\.historyRange|copy\.marketCapAvailability|<details/);
  assert.doesNotMatch(wrapper, /copy\.scaleAuditNote|coverageAudit/);
  assert.match(wrapper, /copy\.priceUnavailable/);
  assert.doesNotMatch(wrapper, /鈥|路|�/);
});

test("timeline filters preserve backend order and real records only", () => {
  assert.deepEqual(TIMELINE_FILTERS, ["ALL", "PRICE", "SCORE", "THEME", "RULE_EVENT"]);
  assert.deepEqual(filterTimeline(timeline, "ALL"), timeline);
  assert.deepEqual(filterTimeline(timeline, "PRICE").map((item) => item.id), ["price-1"]);
  assert.deepEqual(filterTimeline(timeline, "RULE_EVENT").map((item) => item.id), ["event-1"]);
  assert.equal(filterTimeline([], "THEME").length, 0);
  assert.equal(resolveTimelineFilterKey("ALL", "ArrowRight"), "PRICE");
  assert.equal(resolveTimelineFilterKey("ALL", "ArrowLeft"), "RULE_EVENT");
  assert.equal(resolveTimelineFilterKey("THEME", "Home"), "ALL");
  assert.equal(resolveTimelineFilterKey("PRICE", "End"), "RULE_EVENT");
  assert.equal(resolveTimelineFilterKey("SCORE", "Enter"), "SCORE");
  assert.deepEqual(
    timelineTabState("THEME").map(({ filter, selected, tabIndex }) => ({ filter, selected, tabIndex })),
    [
      { filter: "ALL", selected: false, tabIndex: -1 },
      { filter: "PRICE", selected: false, tabIndex: -1 },
      { filter: "SCORE", selected: false, tabIndex: -1 },
      { filter: "THEME", selected: true, tabIndex: 0 },
      { filter: "RULE_EVENT", selected: false, tabIndex: -1 },
    ],
  );
});

test("research timeline projection preserves backend facts and admits only persisted rule events", () => {
  const input = [
    {
      id: "price-2026-08-08",
      date: "2026-08-08",
      type: "PRICE",
      title: "Persisted price",
      facts: [{ label: "close", value: 67.2, unit: "price" }],
      source_refs: ["stock_daily"],
    },
    {
      id: "derived-rule-evaluation",
      date: "2026-08-09",
      type: "RULE_EVENT",
      title: "Derived evaluation must not become an event",
      facts: [{ label: "result", value: "TRIGGERED", unit: null }],
      source_refs: ["rule_evaluations"],
    },
    {
      id: "score-2026-08-10",
      date,
      type: "SCORE",
      title: "Persisted score",
      facts: [{ label: "final_score", value: 59.014, unit: "score" }],
      source_refs: ["stock_scores"],
    },
    {
      id: "persisted-event-1",
      date,
      type: "RULE_EVENT",
      title: "Persisted event",
      facts: [{ label: "severity", value: "WARNING", unit: null }],
      source_refs: ["signals"],
    },
    {
      id: "theme-2026-08-10",
      date,
      type: "THEME",
      title: "Persisted theme",
      facts: [{ label: "index", value: 101.2, unit: "index" }],
      source_refs: ["theme_index"],
    },
  ];

  const projection = projectResearchTimeline(input, ["persisted-event-1"]);
  assert.deepEqual(projection.records.map((record) => record.id), [
    "price-2026-08-08",
    "score-2026-08-10",
    "persisted-event-1",
    "theme-2026-08-10",
  ]);
  assert.deepEqual(projection.lanes.map((lane) => lane.type), [
    "PRICE",
    "SCORE",
    "THEME",
    "RULE_EVENT",
  ]);
  assert.deepEqual(projection.lanes[3].records.map((record) => record.id), [
    "persisted-event-1",
  ]);
  assert.equal(projection.ruleEventEmptyText, null);
  assert.deepEqual(projection.records[0], input[0]);
  assert.notEqual(projection.records[0], input[0]);
  assert.notEqual(projection.records[0].facts, input[0].facts);
  assert.notEqual(projection.records[0].source_refs, input[0].source_refs);

  const noEvents = projectResearchTimeline(
    input.filter((record) => record.type !== "RULE_EVENT"),
    [],
  );
  assert.deepEqual(noEvents.lanes[3].records, []);
  assert.equal(noEvents.ruleEventEmptyText, "No persisted rule events for this snapshot.");
});

test("persisted rule event ids map to their exact timeline record ids", () => {
  assert.deepEqual(
    persistedTimelineEventIds([{ id: "persisted-signal-1" }, { id: "persisted-signal-8" }]),
    ["event-persisted-signal-1", "event-persisted-signal-8"],
  );
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  assert.match(raw, /persistedTimelineEventIds\(company\.rule_events\)/);
});

test("timeline selection exposes exact raw facts without changing record order", () => {
  const projection = projectResearchTimeline(timeline, ["event-1"]);
  const selected = selectTimelineRecord(projection, "theme-1");
  assert.deepEqual(selected, timeline[2]);
  assert.notEqual(selected, timeline[2]);
  assert.notEqual(selected?.facts, timeline[2].facts);
  assert.notEqual(selected?.source_refs, timeline[2].source_refs);
  assert.deepEqual(projection.records.map((record) => record.id), timeline.map((record) => record.id));
  assert.equal(selectTimelineRecord(projection, "missing"), null);
});

test("timeline projection creates shared date rows with four aligned lane buckets", () => {
  const records = [
    { id: "theme-a", date: "2026-08-09", type: "THEME", title: "Theme A", facts: [], source_refs: ["theme_index"] },
    { id: "price-b", date, type: "PRICE", title: "Price B", facts: [], source_refs: ["stock_daily"] },
    { id: "score-a", date: "2026-08-09", type: "SCORE", title: "Score A", facts: [], source_refs: ["stock_scores"] },
    { id: "event-b", date, type: "RULE_EVENT", title: "Event B", facts: [], source_refs: ["signals"] },
  ];
  const projection = projectResearchTimeline(records, ["event-b"]);
  assert.deepEqual(projection.dates, ["2026-08-09", date]);
  assert.deepEqual(projection.dateRows.map((row) => row.date), projection.dates);
  assert.deepEqual(projection.dateRows[0].lanes.map((lane) => [lane.type, ...lane.records.map((record) => record.id)]), [
    ["PRICE"],
    ["SCORE", "score-a"],
    ["THEME", "theme-a"],
    ["RULE_EVENT"],
  ]);
  assert.deepEqual(projection.dateRows[1].lanes.map((lane) => [lane.type, ...lane.records.map((record) => record.id)]), [
    ["PRICE", "price-b"],
    ["SCORE"],
    ["THEME"],
    ["RULE_EVENT", "event-b"],
  ]);
});

test("timeline primary visual bounds the date axis while audit keeps every record", () => {
  const many = Array.from({ length: 20 }, (_, index) => ({
    ...timeline[0],
    id: `price-${index}`,
    date: `2026-07-${String(31 - index).padStart(2, "0")}`,
  }));
  const projection = projectResearchTimeline(many, []);
  assert.deepEqual(visualTimelineDateRows(projection, "ALL", 12).map((row) => row.date), projection.dates.slice(0, 12));
  assert.equal(visualTimelineDateRows(projection, "PRICE", 12).length, 12);
  assert.equal(projection.records.length, 20);
});

test("mobile date selection keeps exact subsets and roves without creating records", () => {
  const projection = projectResearchTimeline([
    { ...timeline[0], date: "2026-08-08" },
    { ...timeline[1], date: "2026-08-09" },
    timeline[2],
    timeline[3],
  ], ["event-1"]);
  assert.deepEqual(filterTimelineByDate(projection, date).map((record) => record.id), ["theme-1", "event-1"]);
  assert.deepEqual(filterTimelineByDate(projection, "missing"), []);
  assert.equal(resolveTimelineDateKey(projection.dates, "2026-08-09", "ArrowRight"), date);
  assert.equal(resolveTimelineDateKey(projection.dates, "2026-08-08", "ArrowLeft"), date);
  assert.equal(resolveTimelineDateKey(projection.dates, "2026-08-09", "Home"), "2026-08-08");
  assert.equal(resolveTimelineDateKey(projection.dates, "2026-08-09", "End"), date);
  assert.equal(resolveTimelineDateKey([], null, "ArrowRight"), null);
});

test("timeline selection fails closed to the visible first record after filter changes", () => {
  const projection = projectResearchTimeline(timeline, ["event-1"]);
  assert.equal(resolveTimelineSelection(projection, "ALL", "theme-1"), "theme-1");
  assert.equal(resolveTimelineSelection(projection, "PRICE", "theme-1"), "price-1");
  assert.equal(resolveTimelineSelection(projection, "RULE_EVENT", "missing"), "event-1");
  assert.equal(resolveTimelineSelection(projectResearchTimeline([], []), "ALL", "missing"), null);
});

test("desktop date rows retain the shared axis while exposing exact filtered lanes", () => {
  const projection = projectResearchTimeline(timeline, ["event-1"]);
  const priceRows = filteredTimelineDateRows(projection, "PRICE");
  assert.deepEqual(priceRows.map((row) => row.date), projection.dates);
  assert.deepEqual(priceRows[0].lanes.map((lane) => [lane.type, ...lane.records.map((record) => record.id)]), [
    ["PRICE", "price-1"], ["SCORE"], ["THEME"], ["RULE_EVENT"],
  ]);
  assert.deepEqual(filteredTimelineDateRows(projection, "ALL"), projection.dateRows);
});

test("mobile selection fails closed within both selected date and category", () => {
  const projection = projectResearchTimeline([
    { ...timeline[0], date: "2026-08-08" },
    { ...timeline[1], date: "2026-08-09" },
    timeline[2],
    timeline[3],
  ], ["event-1"]);
  assert.equal(resolveTimelineDateSelection(projection, date, "ALL", "score-1"), "theme-1");
  assert.equal(resolveTimelineDateSelection(projection, date, "RULE_EVENT", "theme-1"), "event-1");
  assert.equal(resolveTimelineDateSelection(projection, "2026-08-09", "PRICE", "score-1"), null);
  assert.equal(resolveTimelineDateSelection(projection, null, "ALL", "theme-1"), null);
});

test("mobile date resolution follows the active category without stale empty detail", () => {
  const projection = projectResearchTimeline([
    { ...timeline[0], id: "price-old", date: "2026-08-09" },
    { ...timeline[1], id: "score-new", date },
  ], []);
  assert.equal(resolveTimelineDateForFilter(projection, "2026-08-09", "PRICE"), "2026-08-09");
  assert.equal(resolveTimelineDateForFilter(projection, "2026-08-09", "SCORE"), date);
  assert.equal(resolveTimelineDateForFilter(projection, date, "RULE_EVENT"), null);
  assert.equal(resolveTimelineDateForFilter(projection, "missing", "ALL"), "2026-08-09");
  assert.deepEqual(timelineDatesForFilter(projection, "PRICE"), ["2026-08-09"]);
  assert.deepEqual(timelineDatesForFilter(projection, "SCORE"), [date]);
  assert.deepEqual(timelineDatesForFilter(projection, "RULE_EVENT"), []);
});

test("selecting any timeline record keeps its date and record identity together", () => {
  assert.deepEqual(timelineSelectionFromRecord(timeline[2]), {
    selectedDate: timeline[2].date,
    selectedId: timeline[2].id,
  });
});

test("timeline visual owns responsive lanes, categorized mobile records, and exact selection details", () => {
  const visual = read("src/components/research-evidence/research-timeline-visual.tsx");
  const wrapper = read("src/components/research-evidence/evidence-timeline.tsx");

  assert.match(wrapper, /persistedRuleEventIds: string\[\]/);
  assert.match(wrapper, /projectResearchTimeline\(items, persistedRuleEventIds\)/);
  assert.match(wrapper, /<ResearchTimelineVisual/);
  assert.match(visual, /data-timeline-desktop-axis/);
  assert.match(visual, /projection\.lanes\.map/);
  assert.match(visual, /data-timeline-lane=\{lane\.type\}/);
  assert.match(visual, /PRICE: "Price"/);
  assert.match(visual, /SCORE: "Score"/);
  assert.match(visual, /THEME: "Theme"/);
  assert.match(visual, /RULE_EVENT: "Rule Events"/);
  assert.match(visual, /data-timeline-mobile-list/);
  assert.match(visual, /selectTimelineRecord/);
  assert.match(visual, /selected\.facts/);
  assert.match(visual, /selected\.source_refs/);
  assert.match(visual, /ruleEventEmptyText/);
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  assert.match(raw, /persistedTimelineEventIds\(company\.rule_events\)/);
  assert.match(raw, /persistedRuleEventIds=/);
});

test("condition groups precede all eight inspectable rules and preserve persisted events", () => {
  const rules = read("src/components/research-evidence/rule-evaluations.tsx");
  const groups = rules.indexOf('id="composite-gates-heading"');
  const evaluations = rules.indexOf("audit.evaluations.map");
  const events = rules.indexOf('id="persisted-events-heading"');
  assert.ok(groups >= 0 && groups < evaluations, "composite groups must summarize before evaluations");
  assert.ok(evaluations < events, "persisted events remain separate after evaluations");
  assert.match(rules, /audit\.evaluations\.map/);
  assert.match(rules, /audit\.groups\.map/);
  assert.match(rules, /audit\.events\.map/);
});

test("audit projections preserve rule, persisted event, market, and theme DTO facts", () => {
  const company = {
    rule_evaluations: [{ id: "MARKET_REGIME_GATE", severity: "CRITICAL", source_refs: ["market_status"], result: "TRIGGERED" }],
    rule_groups: [{ id: "POSITIVE_RESEARCH_GATE", result: "NOT_TRIGGERED" }],
    rule_events: [{ id: "event-1", date, type: "risk", severity: "WARNING", content: "Persisted event", evidence_quality: "PARTIAL", source_refs: ["signals"] }],
  };
  const audit = projectRuleAudit(company);
  assert.deepEqual(audit.evaluations[0], company.rule_evaluations[0]);
  assert.deepEqual(audit.events[0], company.rule_events[0]);
  assert.notEqual(audit.evaluations[0], company.rule_evaluations[0]);
  assert.notEqual(audit.events[0].source_refs, company.rule_events[0].source_refs);

  const market = {
    date,
    status: "YELLOW",
    detail: "mixed",
    indices: [],
    weighted_change_pct: -0.42,
    availability: "AVAILABLE",
    evidence_quality: "FULL",
    history: [{ date: "2026-08-08", status: "GREEN" }, { date, status: "YELLOW" }],
  };
  assert.deepEqual(projectMarketContext(market), {
    weightedChangePct: -0.42,
    history: market.history,
  });

  const theme = {
    date,
    index_value: 101.2,
    index_change_pct: 0.73,
    index_availability: "AVAILABLE",
    strength_score: 57,
    strength_components: [],
    rank: 1,
    strength_availability: "AVAILABLE",
    evidence_quality: "FULL",
    labels: [
      { label: "AI", strength: 80, avg_change: 1.2, up_ratio: 62, amount: 123456, stock_count: 12, availability: "AVAILABLE" },
      ...Array.from({ length: 10 }, (_, index) => ({ label: `L${index}`, strength: index, avg_change: 0, up_ratio: 0, amount: index, stock_count: 1, availability: "AVAILABLE" })),
    ],
    index_history: [{ date: "2026-08-08", value: 99.5, change_pct: 0.2 }, { date, value: 101.2, change_pct: 0.73 }],
  };
  const themeView = projectThemeContext(theme);
  assert.equal(themeView.indexChangePct, 0.73);
  assert.deepEqual(themeView.indexHistory, theme.index_history);
  assert.equal(themeView.labels.length, 10);
  assert.deepEqual(themeView.labels[0], theme.labels[0]);
});

test("context and conclusion hierarchy keeps every audited fact behind compact primary readings", () => {
  const market = read("src/components/research-evidence/market-context.tsx");
  const theme = read("src/components/research-evidence/theme-context.tsx");
  const conclusion = read("src/components/research-evidence/conclusion-panel.tsx");

  assert.match(market, /data-market-primary/);
  assert.match(market, /data-market-indices/);
  assert.match(market, /data-market-state-trajectory/);
  assert.match(market, /data-market-primary[\s\S]*<MarketStateTrajectory[\s\S]*<details[^>]*data-market-audit[\s\S]*data-market-indices/);
  assert.match(market, /context\.indices\.map/);
  assert.match(theme, /data-theme-primary/);
  assert.match(theme, /<details[^>]*data-theme-audit/);
  assert.match(theme, /projectStrengthComponents/);
  assert.match(theme, /component\.fallbackReason/);
  assert.match(conclusion, /data-conclusion-primary/);
  assert.match(conclusion, /data-invalidation-audit/);
  assert.match(conclusion, /<details[^>]*data-invalidation-audit/);
  assert.match(conclusion, /conclusion\.status/);
  assert.match(conclusion, /conclusion\.summary/);
  assert.match(conclusion, /conclusion\.unavailable_factors/);
  assert.match(conclusion, /workspace\.invalidation_conditions\.filter/);
  assert.match(conclusion, /triggeredInvalidations\.map/);
  assert.match(conclusion, /untriggeredInvalidations\.map/);
  assert.ok(conclusion.indexOf("data-conclusion-primary") < conclusion.indexOf("data-invalidation-audit"));
  assert.ok(conclusion.indexOf("data-conclusion-primary") < conclusion.indexOf("triggered-constraints-heading"));
});

test("timeline keeps an always-available semantic audit alternative", () => {
  const visual = read("src/components/research-evidence/research-timeline-visual.tsx");
  assert.match(visual, /data-timeline-semantic-audit/);
  assert.match(visual, /projection\.records\.map/);
  assert.match(visual, /record\.facts\.map/);
  assert.match(visual, /record\.source_refs/);
  assert.doesNotMatch(visual, /data-timeline-semantic-audit[^>]*md:hidden/);
});

test("F4 retired score hash opens the lazy Raw audit and focuses its mounted target", () => {
  const dashboard = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  const score = detailFocusDecision("#score-decomposition");
  assert.deepEqual(score, {
    targetId: "raw-evidence",
    disclosureId: "raw-evidence-disclosure",
    internalTargetId: "raw-evidence-methodology-heading",
    scroll: true,
  });
  assert.equal(resolveMountedDetailFocusTarget(score, false), null);
  assert.equal(resolveDetailReadyFocus("#score-decomposition", "#score-decomposition"), "#score-decomposition");
  assert.equal(resolveMountedDetailFocusTarget(score, true), "raw-evidence-methodology-heading");
  assert.match(raw, /"#score-decomposition"/);
  assert.match(raw, /RAW_HASHES\.has\(window\.location\.hash\)/);
  assert.match(raw, /STOCK_DETAIL_TARGET_READY_EVENT/);
  assert.doesNotMatch(dashboard, /EngineScorePanel|id="score-decomposition"/);
});

test("F4 retired conclusion hash resolves directly to the mounted AI owner", () => {
  const explanation = read("src/components/research-dashboard/research-explanation.tsx");
  const conclusion = detailFocusDecision("#conclusion");
  assert.deepEqual(conclusion, {
    targetId: "evidence-summary",
    disclosureId: null,
    internalTargetId: null,
    scroll: true,
  });
  assert.match(explanation, /<section id="evidence-summary"/);
  assert.equal(resolveMountedDetailFocusTarget(conclusion, false), "evidence-summary");
  assert.equal(resolveDetailReadyFocus("#conclusion", "#conclusion"), null);
});

test("neutral theme components hide fallback scores from the primary evidence view", () => {
  const components = projectStrengthComponents([
    { id: "momentum", score: 50, availability: "UNAVAILABLE", calculation_state: "NEUTRAL_FALLBACK", fallback_reason: "insufficient history" },
    { id: "breadth", score: 50, availability: "UNAVAILABLE", calculation_state: "NOT_COMPUTED", fallback_reason: "source unavailable" },
    { id: "volume", score: 61.5, availability: "AVAILABLE", calculation_state: "DERIVED", fallback_reason: null },
  ]);
  assert.deepEqual(components[0], {
    id: "momentum",
    displayScore: null,
    status: "Unavailable / Neutral Fallback",
    fallbackReason: "insufficient history",
    auditEffectiveScore: 50,
  });
  assert.deepEqual(components[1], {
    id: "breadth",
    displayScore: null,
    status: "Unavailable / Not Computed",
    fallbackReason: "source unavailable",
    auditEffectiveScore: null,
  });
  assert.deepEqual(components[2], {
    id: "volume",
    displayScore: 61.5,
    status: "DERIVED",
    fallbackReason: null,
    auditEffectiveScore: null,
  });
});

test("detail components preserve backend facts and neutral fallback semantics", () => {
  const score = read("src/components/research-evidence/score-decomposition.tsx");
  const rules = read("src/components/research-evidence/rule-evaluations.tsx");
  const theme = read("src/components/research-evidence/theme-context.tsx");
  const timelineSource = read("src/components/research-evidence/evidence-timeline.tsx");
  const conclusion = read("src/components/research-evidence/conclusion-panel.tsx");
  const provenance = read("src/components/research-evidence/source-list.tsx");
  assert.match(score, /Unavailable \/ Neutral Fallback/);
  assert.match(score, /fallback_reason/);
  assert.match(score, /effective_score/);
  assert.match(score, /contribution/);
  assert.match(score, /inputs\.map/);
  assert.doesNotMatch(score, /width:.*score|score\s*\/\s*100/);
  assert.match(rules, /projectRuleAudit/);
  assert.match(rules, /audit\.evaluations\.map/);
  assert.match(rules, /audit\.groups\.map/);
  assert.match(rules, /audit\.events\.map/);
  assert.match(rules, /No persisted events for this exact date/);
  assert.doesNotMatch(rules, /BUY|SELL|ENTRY|EXIT|POSITION|Trading/i);
  assert.match(timelineSource, /projectResearchTimeline/);
  assert.match(read("src/components/research-evidence/research-timeline-visual.tsx"), /filterTimeline/);
  assert.match(timelineSource, /role="tablist"/);
  assert.match(timelineSource, /aria-controls="evidence-timeline-results"/);
  assert.match(conclusion, /is_investment_advice/);
  assert.match(conclusion, /invalidation_conditions/);
  assert.match(provenance, /observed_source/);
  assert.match(provenance, /Actual provider not persisted/);
  const labelTable = theme.slice(theme.indexOf("Top theme labels"));
  assert.match(labelTable, /成交额/);
  assert.match(labelTable, /not net capital inflow/i);
  assert.match(labelTable, /not institutional or northbound capital/i);
});

test("detail workspace has no legacy data composition or trading copy", () => {
  const files = [
    "src/app/stocks/[code]/page.tsx",
    "src/components/research-evidence/stock-evidence-client.tsx",
    "src/components/research-dashboard/stock-research-dashboard.tsx",
    "src/components/research-dashboard/engine-score-panel.tsx",
    "src/components/research-dashboard/research-explanation.tsx",
    "src/components/research-evidence/score-decomposition.tsx",
    "src/components/research-evidence/rule-evaluations.tsx",
    "src/components/research-evidence/price-market-structure.tsx",
  ];
  const source = files.map(read).join("\n");
  assert.doesNotMatch(source, /fetchStockDetail|fetchSignals|fetchRanking|\/api\/stocks|\/api\/signals/);
  assert.doesNotMatch(source, /\b(BUY|SELL|ENTRY|EXIT|POSITION)\b/);
  assert.doesNotMatch(source, /capital flow|资金流|predicts?|recommends?/i);
});
