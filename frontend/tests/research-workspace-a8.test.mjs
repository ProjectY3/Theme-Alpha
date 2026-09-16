import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(path, "utf8");
function loadTs(path) {
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  Function("exports", "module", output)(loaded.exports, loaded);
  return loaded.exports;
}

const paths = {
  projection: "src/lib/research-dashboard/key-events.ts",
  timeline: "src/components/research-dashboard/key-events.tsx",
  styles: "src/components/research-dashboard/key-events.module.css",
  reveal: "src/components/research-dashboard/key-events-reveal.ts",
  action: "src/components/research-dashboard/key-events-action.ts",
  related: "src/components/research-workspace/related-candidates.tsx",
  dashboard: "src/components/research-dashboard/stock-research-dashboard.tsx",
  shell: "src/components/research-workspace/workspace-shell.tsx",
  workspaceStyles: "src/components/research-workspace/workspace.module.css",
  evidenceClient: "src/components/research-evidence/stock-evidence-client.tsx",
  runner: "tests/browser-support/capture_research_workspace_a8.py",
};

test("A9 Secondary Search internal focus target clears the fixed Header without changing navigation", () => {
  const styles = read(paths.workspaceStyles);
  const client = read(paths.evidenceClient);

  assert.match(
    styles,
    /\.shell\s+:global\(#workspace-configured-search-input\)\s*\{[\s\S]*scroll-margin-top:\s*calc\(5rem\s*\+\s*env\(safe-area-inset-top\)\)/,
  );
  assert.match(client, /resolveMountedDetailFocusTarget\([\s\S]*decision\.internalTargetId/);
  assert.match(client, /if \(decision\.scroll\) focusTarget\.scrollIntoView\(\{ block: "start" \}\)/);
  assert.match(client, /focusTarget\.focus\(\{ preventScroll: decision\.scroll \}\)/);
  assert.match(client, /if \(hash === window\.location\.hash\) focusLocation\(hash\)/);
  assert.doesNotMatch(client, /history\.(?:pushState|replaceState)|window\.location\.hash\s*=/);
});

function workspace(timeline) {
  return {
    research_date: "2026-08-10",
    selected_company: {
      timeline,
      rule_events: [{ id: "r1", date: "2026-08-10", type: "research-event", severity: "INFO", content: "Recorded event", evidence_quality: "FULL", source_refs: ["source-a"] }],
      rule_evaluations: [],
    },
  };
}
const fact = (label, value, unit = null) => ({ label, value, unit });
const record = (id, date, type, facts, source_refs = ["source-a"]) => ({ id, date, type, title: "raw", facts, source_refs });

test("A8 projection is neutral bounded immutable and fails damaged adjacent chronology closed", () => {
  const api = loadTs(paths.projection);
  const valid = workspace([
    record("score-now", "2026-08-10", "SCORE", [fact("final_score", 72, "score"), fact("rating", "A")]),
    record("score-prior", "2026-08-09", "SCORE", [fact("final_score", 69, "score"), fact("rating", "B")]),
  ]);
  const output = api.projectKeyEvents(valid, "en");
  assert.equal(Object.isFrozen(output), true);
  assert.equal(output.length <= 5, true);
  assert.deepEqual(output, []);
  assert.deepEqual(valid.selected_company.timeline.map((item) => item.facts), [
    [fact("final_score", 72, "score"), fact("rating", "A")],
    [fact("final_score", 69, "score"), fact("rating", "B")],
  ]);
  assert.doesNotMatch(JSON.stringify(output), /opportunity|bullish|bearish|recommend|confidence/i);

  const damaged = workspace([
    record("score-now", "2026-08-10", "SCORE", [fact("final_score", 72, "score"), fact("rating", "A")]),
    record("score-bad", "invalid", "SCORE", [fact("final_score", 70, "score"), fact("rating", "A")]),
    record("score-old", "2026-08-08", "SCORE", [fact("final_score", 60, "score"), fact("rating", "B")]),
  ]);
  assert.deepEqual(api.projectKeyEvents(damaged, "en"), []);
});

test("F4 ordinary Timeline excludes score changes and uses the Research timeline title", () => {
  const api = loadTs(paths.projection);
  const mixed = workspace([
    record("event-r1", "2026-08-10", "RULE_EVENT", [fact("event", "Recorded event")]),
    record("score-now", "2026-08-10", "SCORE", [fact("final_score", 72, "score"), fact("rating", "A")]),
    record("price-now", "2026-08-10", "PRICE", [fact("change_pct", -1, "percent")]),
    record("theme-now", "2026-08-10", "THEME", [fact("theme_index", 4, "index")]),
    record("score-prior", "2026-08-09", "SCORE", [fact("final_score", 69, "score"), fact("rating", "B")]),
    record("theme-prior", "2026-08-09", "THEME", [fact("theme_index", 3, "index")]),
  ]);
  mixed.selected_company.rule_evaluations = [{
    id: "SINGLE_DAY_DRAWDOWN",
    result: "TRIGGERED",
    evaluated_at: "2026-08-10",
    source_refs: ["source-a"],
  }];
  const projected = api.projectKeyEvents(mixed, "zh");
  assert.deepEqual(projected.map((item) => item.kind), ["PERSISTED_RULE_EVENT", "PRICE_RULE", "THEME_CHANGE"]);
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  assert.match(locale, /title:\s*"研究时间线"/);
  assert.doesNotMatch(locale, /研究连续性/);
});

test("A8 matched persisted event requires exact id date and source identity", () => {
  const api = loadTs(paths.projection);
  const exact = workspace([record("event-r1", "2026-08-10", "RULE_EVENT", [fact("event", "Recorded event")])]);
  assert.equal(api.projectKeyEvents(exact, "en").length, 1);
  const wrongDate = workspace([record("event-r1", "2026-08-09", "RULE_EVENT", [fact("event", "Recorded event")])]);
  assert.deepEqual(api.projectKeyEvents(wrongDate, "en"), []);
  const wrongSource = workspace([record("event-r1", "2026-08-10", "RULE_EVENT", [], ["source-b"])]);
  assert.deepEqual(api.projectKeyEvents(wrongSource, "en"), []);
});

test("V3 historical Timeline exposes only localized title and date while malformed records fail closed", () => {
  const api = loadTs(paths.projection);
  const exact = workspace([record("event-r1", "2026-08-10", "RULE_EVENT", [fact("event", "Recorded event")])]);
  assert.deepEqual(api.projectHistoricalTimelinePresentation(exact, exact.selected_company.timeline, "2026-08-10", "zh"), [
    { id: "event-r1", date: "2026-08-10", title: "研究事件" },
  ]);
  assert.doesNotMatch(JSON.stringify(api.projectHistoricalTimelinePresentation(exact, exact.selected_company.timeline, "2026-08-10", "en")), /source-a|RULE_EVENT|Recorded event|facts|criterion/i);
  const damaged = structuredClone(exact);
  damaged.selected_company.timeline[0].facts[0].value = "Changed";
  assert.deepEqual(api.projectHistoricalTimelinePresentation(exact, damaged.selected_company.timeline, "2026-08-10", "zh"), []);
  assert.equal(exact.selected_company.timeline[0].facts[0].value, "Recorded event");

  const six = workspace(Array.from({ length: 6 }, (_, index) => record(`event-r${index + 1}`, "2026-08-10", "RULE_EVENT", [fact("event", `Event ${index + 1}`)])));
  six.selected_company.rule_events = Array.from({ length: 6 }, (_, index) => ({ id: `r${index + 1}`, date: "2026-08-10", type: "research-event", severity: "INFO", content: `Event ${index + 1}`, evidence_quality: "FULL", source_refs: ["source-a"] }));
  assert.deepEqual(api.projectHistoricalTimelinePresentation(six, six.selected_company.timeline, "2026-08-10", "en").map((item) => item.id), ["event-r1", "event-r2", "event-r3", "event-r4", "event-r5"]);
  const damagedSixth = structuredClone(six); damagedSixth.selected_company.timeline[5].facts[0].value = "Damaged";
  assert.deepEqual(api.projectHistoricalTimelinePresentation(six, damagedSixth.selected_company.timeline, "2026-08-10", "en"), []);
  const mixedDate = structuredClone(six); mixedDate.selected_company.timeline[5].date = "2026-08-09";
  assert.deepEqual(api.projectHistoricalTimelinePresentation(six, mixedDate.selected_company.timeline, "2026-08-10", "en"), []);
  assert.deepEqual(api.projectHistoricalTimelinePresentation(exact, exact.selected_company.timeline, "2026-08-09", "en"), []);
  assert.deepEqual(api.projectHistoricalTimelinePresentation(exact, exact.selected_company.timeline, "invalid", "en"), []);
});

test("A8 rule events require backend date-desc id-asc order without sort repair", () => {
  const api = loadTs(paths.projection);
  const w = workspace([
    record("event-r1", "2026-08-10", "RULE_EVENT", [fact("event", "Recorded event")]),
    record("event-r2", "2026-08-10", "RULE_EVENT", [fact("event", "Second")], ["source-b"]),
  ]);
  w.selected_company.rule_events.push({ id:"r2", date:"2026-08-10", type:"research-event", severity:"INFO", content:"Second", evidence_quality:"FULL", source_refs:["source-b"] });
  assert.deepEqual(api.projectKeyEvents(w).filter(x=>x.kind==="PERSISTED_RULE_EVENT").map(x=>x.id), ["event-r1","event-r2"]);

  const reversedSameDay = structuredClone(w);
  reversedSameDay.selected_company.timeline.reverse();
  assert.deepEqual(
    api.projectKeyEvents(reversedSameDay).filter((x) => x.kind === "PERSISTED_RULE_EVENT"),
    [],
  );

  const reversedDates = structuredClone(w);
  reversedDates.selected_company.timeline[0].date = "2026-08-09";
  reversedDates.selected_company.rule_events[0].date = "2026-08-09";
  assert.deepEqual(
    api.projectKeyEvents(reversedDates).filter((x) => x.kind === "PERSISTED_RULE_EVENT"),
    [],
  );

  const duplicate = structuredClone(w); duplicate.selected_company.timeline.push(structuredClone(duplicate.selected_company.timeline[0]));
  assert.deepEqual(api.projectKeyEvents(duplicate).filter(x=>x.kind==="PERSISTED_RULE_EVENT"), []);
  const damaged = structuredClone(w); damaged.selected_company.timeline[0].facts[0].value="Other";
  assert.deepEqual(api.projectKeyEvents(damaged).filter(x=>x.kind==="PERSISTED_RULE_EVENT"), []);
});

test("A8 exact PRICE condition requires exact evaluation date and a matching valid source", () => {
  const api = loadTs(paths.projection);
  const w = workspace([record("price-2026-08-10", "2026-08-10", "PRICE", [fact("change_pct",-1,"percent")])]);
  w.selected_company.rule_events=[];
  w.selected_company.rule_evaluations=[{
    id:"SINGLE_DAY_DRAWDOWN",
    result:"TRIGGERED",
    evaluated_at:"2026-08-10",
    source_refs:["source-a"],
  }];
  assert.equal(api.projectKeyEvents(w).filter(x=>x.kind==="PRICE_RULE").length,1);
  for (const mutate of [
    x=>{x.selected_company.rule_evaluations[0].result="NOT_TRIGGERED"},
    x=>{x.selected_company.rule_evaluations[0].evaluated_at="2026-08-09"},
    x=>{x.selected_company.rule_evaluations[0].source_refs=[]},
    x=>{x.selected_company.rule_evaluations[0].source_refs=["source-b"]},
    x=>{x.selected_company.timeline[0].date="2026-02-30"},
    x=>{x.selected_company.timeline[0].facts[0].value=Number.NaN},
    x=>{x.selected_company.timeline[0].facts=[]},
    x=>{x.selected_company.timeline[0].source_refs=[]},
  ]) { const bad=structuredClone(w); mutate(bad); assert.equal(api.projectKeyEvents(bad).some(x=>x.kind==="PRICE_RULE"),false); }
});

test("A8 raw score adjacency remains exact while ordinary Timeline excludes score changes", () => {
  const api=loadTs(paths.projection), score=(id,date,value)=>record(id,date,"SCORE",[fact("final_score",value,"score"),fact("rating","A")]);
  const w=workspace([score("s3","2026-08-10",3),score("s2","2026-08-09",3),score("s1","2026-08-08",2)]);w.selected_company.rule_events=[];
  assert.equal(api.projectKeyEvents(w).some(x=>x.kind==="SCORE_CHANGE"), false);
  assert.deepEqual(w.selected_company.timeline.map((item) => item.date), ["2026-08-10", "2026-08-09", "2026-08-08"]);
  const bad=structuredClone(w);bad.selected_company.timeline[1].date="bad";
  assert.deepEqual(api.projectKeyEvents(bad), []);
});

test("A8 theme change accepts truthful strength-only and index-only adjacent records", () => {
  const api = loadTs(paths.projection);
  const theme = (id, date, label, value, unit) =>
    record(id, date, "THEME", [fact(label, value, unit)]);

  const strengthOnly = workspace([
    theme("t3", "2026-08-10", "theme_strength", 3, "score"),
    theme("t2", "2026-08-09", "theme_strength", 3, "score"),
    theme("t1", "2026-08-08", "theme_strength", 2, "score"),
  ]);
  strengthOnly.selected_company.rule_events = [];
  assert.equal(
    api.projectKeyEvents(strengthOnly).filter((x) => x.kind === "THEME_CHANGE")[0].date,
    "2026-08-09",
  );

  const indexOnly = workspace([
    theme("i2", "2026-08-10", "theme_index", 4, "index"),
    theme("i1", "2026-08-09", "theme_index", 3, "index"),
  ]);
  indexOnly.selected_company.rule_events = [];
  assert.equal(api.projectKeyEvents(indexOnly).filter((x) => x.kind === "THEME_CHANGE").length, 1);
});

test("A8 reveal reducer makes reduced motion and media changes final exactly once", () => {
  assert.equal(existsSync(paths.reveal), true, "pure reveal state helper must exist");
  if (!existsSync(paths.reveal)) return;
  const { reconcileKeyEventsReveal } = loadTs(paths.reveal);
  assert.equal(reconcileKeyEventsReveal("pending", { reduced: false, intersecting: false }), "pending");
  assert.equal(reconcileKeyEventsReveal("pending", { reduced: true, intersecting: false }), "final");
  assert.equal(reconcileKeyEventsReveal("pending", { reduced: false, intersecting: true }), "final");
  assert.equal(reconcileKeyEventsReveal("final", { reduced: false, intersecting: false }), "final");
  assert.equal(reconcileKeyEventsReveal("final", { reduced: true, intersecting: false }), "final");
});

test("A8 Timeline uses concise product rows, exact-date inspect and deterministic first frame", () => {
  assert.equal(existsSync(paths.styles), true);
  const source = read(paths.timeline);
  const css = read(paths.styles);
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  assert.doesNotMatch(source, /<details|<summary|sourceRefs|event\.facts/);
  assert.match(source, /data-data-state=/);
  assert.match(source, /resolveKeyEventChartTarget\(event\.date, researchDate, inspectableDates\)/);
  assert.match(source, /IntersectionObserver/);
  assert.match(source, /addEventListener\("change"/);
  assert.match(source, /removeEventListener\("change"/);
  assert.match(source, /reconcileKeyEventsReveal/);
  assert.match(source, /getWorkspaceCopy\(locale\)\.timeline/);
  assert.match(locale, /timeline: Object\.freeze/);
  assert.match(source, /useState<KeyEventsRevealState>\("pending"\)/);
  assert.match(source, /data-reveal-state=\{revealState\}/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /\[data-reveal-state="pending"\]/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("A8 timeline action distinguishes current chart focus from historical inspection", () => {
  assert.equal(existsSync(paths.action), true, "timeline action resolver must exist");
  if (!existsSync(paths.action)) return;
  const { resolveKeyEventActionMode, resolveKeyEventChartTarget } = loadTs(paths.action);
  const validDates = ["2026-08-10", "2026-08-09"];
  assert.equal(
    resolveKeyEventActionMode("2026-08-10", "2026-08-10", validDates),
    "current-snapshot",
  );
  assert.equal(
    resolveKeyEventActionMode("2026-08-09", "2026-08-10", validDates),
    "historical-inspection",
  );
  assert.equal(resolveKeyEventActionMode("2026-08-08", "2026-08-10", validDates), null);
  assert.deepEqual(
    resolveKeyEventChartTarget("2026-08-09", "2026-08-10", validDates),
    { date: "2026-08-09", mode: "historical-inspection" },
  );

  const timeline = read(paths.timeline);
  const dashboard = read(paths.dashboard);
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  const runner = read(paths.runner);
  assert.match(timeline, /data-timeline-action-mode=\{chartTarget\.mode\}/);
  assert.match(timeline, /data-timeline-action-date=\{chartTarget\.date\}/);
  assert.match(dashboard, /if \(mode === "historical-inspection"\) pin\(date\)/);
  assert.match(dashboard, /focusTimelineDate/);
  assert.match(locale, /Locate on chart/);
  assert.match(locale, /在图表中定位/);
  assert.doesNotMatch(locale, /Inspect this date|检视该日期/);
  assert.match(runner, /data-timeline-action-mode/);
  assert.match(runner, /current-snapshot/);
  assert.match(runner, /historical-inspection/);
});

test("V3 third screen owns exactly Evidence Timeline and Related groups with explicit states", () => {
  const dashboard = read(paths.dashboard);
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  const related = read(paths.related);
  const evidence = read("src/components/research-workspace/evidence-list.tsx");
  const timeline = read(paths.timeline);
  assert.match(dashboard, /data-secondary-screen="relationships"[\s\S]*<SecondaryRelationship/);
  assert.equal((dashboard.match(/data-evidence-group=/g) ?? []).length, 1);
  assert.doesNotMatch(dashboard, /data-secondary-supporting-evidence/);
  assert.match(dashboard, /rule_events.filter\(event=>event.source_refs.length>0\).length>=2/);
  for (const source of [evidence, timeline, related]) assert.match(source, /data-data-state=/);
  assert.doesNotMatch(dashboard, /data-data-state="(?:real|unavailable)"/);
  assert.match(dashboard, /data-data-state="REAL_PRODUCT_DATA"/);
  assert.match(dashboard, /historicalTimeline.length>=2/);
  assert.doesNotMatch(dashboard, /WorkspaceTimelineRelatedContinuity|timeline-related/);
  assert.doesNotMatch(dashboard, /<RawEvidenceMethodology|<HistoricalContextAudit/);
  assert.doesNotMatch(dashboard, /<\/div>\s*\{!current && <HistoricalContextAudit/);
  assert.match(raw, /mountAudit && \([\s\S]*historicalContextAudit[\s\S]*<RawEvidenceContent/);
  assert.doesNotMatch(`${evidence}\n${timeline}\n${related}`, /displayScore|finalScore|rank|provenance|source_refs|sourceRefs/);
});

test("V3 evidence screen routes valid timeline inspection through pin then chart focus", () => {
  const source = read(paths.dashboard);
  assert.equal((source.match(/data-secondary-screen="relationships"/g) ?? []).length, 1);
  assert.equal((source.match(/data-evidence-group=/g) ?? []).length, 1);
  assert.doesNotMatch(source, /WorkspaceBelowFoldModule id="timeline-related"|WorkspaceTimelineRelatedContinuity/);
  assert.match(source, /priceProjection\.points\.map\(\(point\) => point\.date\)/);
  assert.match(source, /pin\(date\)/);
  assert.match(source, /\[data-price-chart-owner\]/);
});

test("A8 Related is neutral, bounded and always escapes to the existing Search owner", () => {
  const projection = read("src/lib/research-dashboard/unified-home-presentation.ts");
  const component = read(paths.related);
  assert.match(projection, /\.slice\(0, 5\)/);
  assert.doesNotMatch(component, /score|ranking|opportunity|confidence/i);
  assert.match(component, /#workspace-configured-search/);
  assert.match(component, /data-related-search-escape/);
  assert.doesNotMatch(component, /<input|ConfiguredResearchSearch/);
});

test("V3 Related preserves canonical navigation without legacy continuity chrome", () => {
  const dashboard = read(paths.dashboard);
  const related = read(paths.related);
  assert.doesNotMatch(dashboard, /data-workspace-module="timeline-related"|data-timeline-related-continuity|WorkspaceTimelineRelatedContinuity/);
  assert.match(related, /projectWorkspaceRelatedCandidates\(workspace, locale\)/);
  assert.match(related, /<Link[\s\S]*href=\{item\.href\}/);
  assert.match(related, /data-data-state=/);
  assert.doesNotMatch(related, /score|ranking|recommendation|top pick|推荐/i);
});

test("A8 round3 runner owns one fresh output and rejects historical or nonempty destinations", () => {
  const runner = read(paths.runner);
  assert.match(runner, /OUT=A8_DIR\/'browser-round3'/);
  assert.match(runner, /HISTORICAL_EVIDENCE=.*'browser'.*'browser-round2'/s);
  assert.match(runner, /OUT\.resolve\(\).*historical\.resolve\(\)/s);
  assert.match(runner, /OUT\.exists\(\).*any\(OUT\.iterdir\(\)\)/s);
  assert.match(runner, /raise (?:AssertionError|RuntimeError|FileExistsError)/);
  assert.match(runner, /prepare_fresh_output\(\)/);
  assert.doesNotMatch(runner, /^OUT=.*\/'browser'(?!-round3)/m);
  assert.doesNotMatch(runner, /^OUT=.*\/'browser-round2'/m);
});
