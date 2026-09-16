import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(path, "utf8");

function loadTs(path, stubs = {}) {
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (id) => {
    if (id in stubs) return stubs[id];
    throw new Error(`Unexpected runtime import: ${id}`);
  };
  Function("exports", "module", "require", output)(loaded.exports, loaded, localRequire);
  return loaded.exports;
}

function navigationStub() {
  return {
    buildStockDetailHref: ({ code, theme, date, lang }) =>
      `/stocks/${code}?theme=${encodeURIComponent(theme)}&date=${date}&lang=${lang}`,
    buildStockDetailTopHref: () => "#",
    buildFullRankingHref: () => "#",
  };
}

function loadUnified() {
  return loadTs("src/lib/research-dashboard/unified-home-presentation.ts", {
    "./data-capabilities": { canRenderCapability: () => true },
    "./home-presentation": { projectHomepageBriefing: () => null },
    "./navigation": navigationStub(),
  });
}

function relatedWorkspace() {
  return {
    research_date: "2026-08-10",
    theme: { name: "AI", display_name: "人工智能" },
    selected_company: { subject: { code: "002049", theme: "AI" } },
    ranking: {
      date: "2026-08-10",
      items: [
        { code: "300308", name: "中际旭创" },
        { code: "000977", name: "浪潮信息" },
        { code: "002230", name: "科大讯飞" },
        { code: "688111", name: "金山办公" },
        { code: "300502", name: "新易盛" },
        { code: "600000", name: "第六对象" },
      ],
    },
  };
}

function detail(code, name, date = "2026-08-10", change = 2.35) {
  return {
    code,
    name,
    themes: [{ name: "AI", display_name: "人工智能", stock_name: name }],
    daily: [
      { date: "2026-08-09", change_pct: -0.5 },
      { date, change_pct: change },
    ],
    scores_history: [],
    signals: [],
  };
}

test("P9 Related projects backend-order seeds into exact same-date factual changes", () => {
  const api = loadUnified();
  const workspace = relatedWorkspace();
  const seeds = api.projectWorkspaceRelatedCandidates(workspace, "zh");
  assert.equal(seeds.items.length, 5);
  assert.deepEqual(seeds.items.map((item) => item.code), ["300308", "000977", "002230", "688111", "300502"]);

  const first = api.projectWorkspaceRelatedCandidateSnapshot(
    seeds.items[0],
    detail("300308", "中际旭创"),
    workspace,
  );
  assert.deepEqual(first, {
    code: "300308",
    name: "中际旭创",
    theme: "人工智能",
    changePct: 2.35,
    date: "2026-08-10",
    href: "/stocks/300308?theme=AI&date=2026-08-10&lang=zh",
  });
  assert.equal(Object.isFrozen(first), true);
});

test("P9 Related exact-date projection fails closed for damaged identity, theme, chronology or change", () => {
  const api = loadUnified();
  const workspace = relatedWorkspace();
  const seed = api.projectWorkspaceRelatedCandidates(workspace, "en").items[0];
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, detail("000977", "中际旭创"), workspace), null);
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, { ...detail("300308", "中际旭创"), themes: [] }, workspace), null);
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, detail("300308", "中际旭创", "2026-08-09"), workspace), null);
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, detail("300308", "中际旭创", "2026-08-10", Number.NaN), workspace), null);
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, { ...detail("300308", "中际旭创"), daily: [
    { date: "2026-08-10", change_pct: 1 },
    { date: "2026-08-09", change_pct: 2 },
  ] }, workspace), null);
  assert.equal(api.projectWorkspaceRelatedCandidateSnapshot(seed, { ...detail("300308", "中际旭创"), daily: [
    { date: "2026-08-09", change_pct: 1 },
    { date: "2026-08-10", change_pct: 2 },
    { date: "2026-08-11", change_pct: 3 },
  ] }, workspace), null);
});

test("P9 Related seed ownership requires one legal exact ranking date before any request", () => {
  const api = loadUnified();
  for (const rankingDate of [undefined, "invalid", "2026-08-09", "2026-08-11"]) {
    const workspace = relatedWorkspace();
    workspace.ranking.date = rankingDate;
    const result = api.projectWorkspaceRelatedCandidates(workspace, "zh");
    assert.equal(result.state, "unavailable");
    assert.equal(result.items.length, 0);
  }
});

test("P9 Related request outcomes distinguish unavailable error and partial truth", () => {
  const api = loadUnified();
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 0, 0), "unavailable");
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 5, 0), "error");
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 2, 3), "partial");
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 2, 0), "error");
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 0, 2), "limited");
  assert.equal(api.resolveWorkspaceRelatedRequestState(5, 0, 5), "available");
});

const timelineFact = (label, value, unit = null) => ({ label, value, unit });
const timelineRecord = (id, date, type, facts) => ({
  id, date, type, title: "raw", facts, source_refs: [type === "SCORE" ? "stock_scores" : "stock_daily"],
});
function timelineWorkspace(timeline) {
  return {
    research_date: "2026-08-10",
    selected_company: { timeline, rule_events: [], rule_evaluations: [] },
  };
}

test("P9 Timeline validates the full Backend date-desc type-priority id-asc tuple before projection", () => {
  const api = loadTs("src/lib/research-dashboard/key-events.ts");
  const scoreNow = timelineRecord("score-2026-08-10", "2026-08-10", "SCORE", [
    timelineFact("final_score", 72, "score"), timelineFact("rating", "A"),
  ]);
  const priceNow = timelineRecord("price-2026-08-10", "2026-08-10", "PRICE", [
    timelineFact("change_pct", -1.2, "percent"),
  ]);
  const scorePrior = timelineRecord("score-2026-08-09", "2026-08-09", "SCORE", [
    timelineFact("final_score", 69, "score"), timelineFact("rating", "B"),
  ]);
  assert.equal(api.projectKeyEvents(timelineWorkspace([scoreNow, priceNow, scorePrior])).length, 0);
  assert.deepEqual(api.projectKeyEvents(timelineWorkspace([priceNow, scoreNow, scorePrior])), []);
  assert.deepEqual(api.projectKeyEvents(timelineWorkspace([scorePrior, scoreNow, priceNow])), []);
  assert.deepEqual(api.projectKeyEvents(timelineWorkspace([{ ...scoreNow, date: "invalid" }, priceNow, scorePrior])), []);
  const eventA = timelineRecord("event-a", "2026-08-10", "RULE_EVENT", [timelineFact("event", "A")]);
  const eventB = timelineRecord("event-b", "2026-08-10", "RULE_EVENT", [timelineFact("event", "B")]);
  eventA.source_refs = ["source-a"];
  eventB.source_refs = ["source-a"];
  const orderedEvents = timelineWorkspace([eventA, eventB, scoreNow, priceNow, scorePrior]);
  orderedEvents.selected_company.rule_events = [
    { id: "a", date: "2026-08-10", type: "research-event", severity: "INFO", content: "A", evidence_quality: "FULL", source_refs: ["source-a"] },
    { id: "b", date: "2026-08-10", type: "research-event", severity: "INFO", content: "B", evidence_quality: "FULL", source_refs: ["source-a"] },
  ];
  assert.equal(api.projectKeyEvents(orderedEvents).length, 2);
  assert.deepEqual(api.projectKeyEvents(timelineWorkspace([eventB, eventA, scoreNow, priceNow, scorePrior])), []);
});

test("P9 timeline action resolves one exact chart-date target and never invents an invalid control", () => {
  const api = loadTs("src/components/research-dashboard/key-events-action.ts");
  assert.deepEqual(
    api.resolveKeyEventChartTarget("2026-08-09", "2026-08-10", ["2026-08-09", "2026-08-10"]),
    { date: "2026-08-09", mode: "historical-inspection" },
  );
  assert.deepEqual(
    api.resolveKeyEventChartTarget("2026-08-10", "2026-08-10", ["2026-08-09", "2026-08-10"]),
    { date: "2026-08-10", mode: "current-snapshot" },
  );
  assert.equal(api.resolveKeyEventChartTarget("invalid", "2026-08-10", ["2026-08-10"]), null);
  assert.equal(api.resolveKeyEventChartTarget("2026-08-08", "2026-08-10", ["2026-08-10"]), null);
  const firstName = api.buildKeyEventActionLabel("在图表中定位", "已记录研究事件", "2026-08-10", 1, "第", "项");
  const secondName = api.buildKeyEventActionLabel("在图表中定位", "已记录主题变化", "2026-08-09", 2, "第", "项");
  assert.equal(firstName, "在图表中定位: 第1项 · 已记录研究事件 · 2026-08-10");
  assert.notEqual(firstName, secondName);
});

test("P9 same-day persisted actions have unique localized names without changing the exact chart target", () => {
  const projection = loadTs("src/lib/research-dashboard/key-events.ts");
  const action = loadTs("src/components/research-dashboard/key-events-action.ts");
  const workspace = {
    research_date: "2026-08-10",
    selected_company: {
      timeline: [
        { id: "event-r1", date: "2026-08-10", type: "RULE_EVENT", title: "raw", facts: [timelineFact("event", "条件一")], source_refs: ["rule_events"] },
        { id: "event-r2", date: "2026-08-10", type: "RULE_EVENT", title: "raw", facts: [timelineFact("event", "条件二")], source_refs: ["rule_events"] },
      ],
      rule_events: [
        { id: "r1", date: "2026-08-10", type: "research-event", severity: "INFO", content: "条件一", evidence_quality: "FULL", source_refs: ["rule_events"] },
        { id: "r2", date: "2026-08-10", type: "research-event", severity: "WARNING", content: "条件二", evidence_quality: "PARTIAL", source_refs: ["rule_events"] },
      ],
      rule_evaluations: [],
    },
  };
  const targets = projection.projectKeyEventsPresentation(workspace, "zh").map((event, index) => ({
    label: action.buildKeyEventActionLabel("在图表中定位", event.title, event.date, index + 1, "第", "项"),
    target: action.resolveKeyEventChartTarget(event.date, workspace.research_date, ["2026-08-10"]),
  }));
  const englishLabels = projection.projectKeyEventsPresentation(workspace, "en").map((event, index) =>
    action.buildKeyEventActionLabel("Locate on chart", event.title, event.date, index + 1, "Item ", ""),
  );

  assert.equal(targets.length, 2);
  assert.equal(new Set(targets.map((item) => item.label)).size, 2);
  assert.equal(new Set(englishLabels).size, 2);
  assert.deepEqual(targets.map((item) => item.target), [
    { date: "2026-08-10", mode: "current-snapshot" },
    { date: "2026-08-10", mode: "current-snapshot" },
  ]);
  assert.deepEqual(targets.map((item) => item.label), [
    "在图表中定位: 第1项 · 研究事件 · 2026-08-10",
    "在图表中定位: 第2项 · 研究事件 · 2026-08-10",
  ]);
  assert.deepEqual(englishLabels, [
    "Locate on chart: Item 1 · Research event · 2026-08-10",
    "Locate on chart: Item 2 · Research event · 2026-08-10",
  ]);
});

test("P9 Timeline and Related expose exact-date protocols without score, rank or recommendation copy", () => {
  const timeline = read("src/components/research-dashboard/key-events.tsx");
  const related = read("src/components/research-workspace/related-candidates.tsx");
  assert.match(timeline, /data-timeline-action-date=\{chartTarget\.date\}/);
  assert.match(timeline, /onLocateDate\(chartTarget\.date, chartTarget\.mode\)/);
  assert.match(timeline, /aria-label=\{buildKeyEventActionLabel\(\s*copy\.inspect,\s*event\.title,\s*event\.date,\s*index \+ 1,\s*copy\.ordinalPrefix,\s*copy\.ordinalSuffix,\s*\)\}/);
  assert.match(related, /fetchStockDetail/);
  assert.match(related, /AbortController/);
  assert.match(related, /controller\.abort\(\)/);
  assert.match(related, /result\.status !== "fulfilled"/);
  assert.match(related, /data-related-change-date/);
  assert.match(related, /data-related-theme/);
  assert.doesNotMatch(related, /score|rank|recommend|top pick|best stock/i);
});

test("F4 Related is a compact same-theme opportunity switcher with exact localized titles", () => {
  const related = read("src/components/research-workspace/related-candidates.tsx");
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  const css = read("src/components/research-workspace/workspace.module.css");

  assert.match(locale, /title:\s*"Other opportunities in this theme"/);
  assert.match(locale, /title:\s*"同主题其他机会"/);
  assert.match(related, /data-related-candidate-count/);
  assert.match(related, /data-related-theme=\{item\.theme\}/);
  assert.match(related, /data-related-change-date=\{item\.date\}/);
  assert.match(related, /\{item\.name\}/);
  assert.match(related, /\{item\.code\}/);
  assert.match(related, /\{formatChange\(item\.changePct\)\}%/);
  assert.match(related, /data-data-state=/);
  assert.match(related, /data-related-search-escape/);
  assert.doesNotMatch(related, /copy\.(?:why|state)/);
  assert.match(related, /className=\{styles\.relatedCandidateName\}[\s\S]*\{item\.name\}[\s\S]*\{item\.code\}/);
  assert.match(related, /className=\{styles\.relatedCandidateMeta\}[\s\S]*data-related-theme[\s\S]*data-related-change-date/);
  assert.match(css, /\.relatedCandidateIdentity\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*0\.65fr\)\s+minmax\(0,\s*1\.35fr\)/);
  assert.match(css, /\.relatedCandidateMeta\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-wrap:\s*wrap/);
});

test("F4 mixed Timeline retains truthful non-score events in transport order", () => {
  const api = loadTs("src/lib/research-dashboard/key-events.ts");
  const mixed = timelineWorkspace([
    timelineRecord("event-r1", "2026-08-10", "RULE_EVENT", [timelineFact("event", "条件一")]),
    timelineRecord("score-now", "2026-08-10", "SCORE", [timelineFact("final_score", 72, "score"), timelineFact("rating", "A")]),
    timelineRecord("theme-now", "2026-08-10", "THEME", [timelineFact("theme_index", 4, "index")]),
    timelineRecord("score-prior", "2026-08-09", "SCORE", [timelineFact("final_score", 69, "score"), timelineFact("rating", "B")]),
    timelineRecord("theme-prior", "2026-08-09", "THEME", [timelineFact("theme_index", 3, "index")]),
  ]);
  mixed.selected_company.rule_events = [
    { id: "r1", date: "2026-08-10", type: "research-event", severity: "INFO", content: "条件一", evidence_quality: "FULL", source_refs: ["rule_events"] },
  ];
  mixed.selected_company.timeline[0].source_refs = ["rule_events"];
  const output = api.projectKeyEvents(mixed, "zh");
  assert.deepEqual(output.map((item) => item.kind), ["PERSISTED_RULE_EVENT", "THEME_CHANGE"]);
  assert.equal(output.some((item) => item.kind === "SCORE_CHANGE"), false);
  assert.deepEqual(api.projectKeyEvents({ ...mixed, selected_company: { ...mixed.selected_company, timeline: [...mixed.selected_company.timeline].reverse() } }), []);

  const timeline = read("src/components/research-dashboard/key-events.tsx");
  const styles = read("src/components/research-dashboard/key-events.module.css");
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  const timelineCopyBlocks = [...locale.matchAll(/timeline:\s*Object\.freeze\(\{([^}]+)\}\)/g)]
    .map((match) => match[1]);
  assert.equal(timelineCopyBlocks.length, 2);
  assert.doesNotMatch(timelineCopyBlocks.join("\n"), /continuity|persisted|recorded|连续性|已持久化|已记录/i);
  assert.match(timeline, /data-key-event-density=\{events\.length === 1 \? "sparse" : "standard"\}/);
  assert.match(styles, /\[data-key-event-density="sparse"\]\s+\.item\s*\{[\s\S]*padding-block:/);
  const workspaceStyles = read("src/components/research-workspace/workspace.module.css");
  assert.match(workspaceStyles, /\.timelineRelatedContinuity:has\(\[data-key-event-density="sparse"\]\)\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(workspaceStyles, /\.timelineRelatedContinuity:has\(\[data-key-event-density="sparse"\]\)\s*>\s*\[data-related-pane\]\s*\{[\s\S]*border-left:\s*0;[\s\S]*border-top:/);
  const sparseOwner = workspaceStyles.match(
    /\.timelineRelatedContinuity:has\(\[data-key-event-density="sparse"\]\)\s*\{([^}]*)\}/,
  )?.[1] ?? "";
  assert.doesNotMatch(sparseOwner, /min-height:/);
});
