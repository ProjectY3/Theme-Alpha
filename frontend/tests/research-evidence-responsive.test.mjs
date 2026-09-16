import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  PAGE_ANCHORS,
  detailFocusDecision,
  scheduleOwnedFocus,
} from "../.test-build-research-evidence/research-evidence/navigation.js";
import {
  TIMELINE_FILTERS,
  resolveTimelineFilterKey,
  timelineTabState,
} from "../.test-build-research-evidence/research-evidence/timeline.js";
import {
  projectFactorAvailabilitySummary,
  resolveResponsiveDisclosure,
  mobileDisclosureModel,
  projectCompactContext,
} from "../.test-build-research-evidence/research-evidence/responsive-presentation.js";
import { projectScoreContribution } from "../.test-build-research-evidence/research-evidence/score-visualization.js";
import { projectRankingDistribution, moveDistributionFocus, rankingMarkDescription } from "../.test-build-research-evidence/research-evidence/ranking-distribution.js";
import { buildRankingItemHref } from "../.test-build-research-evidence/research-evidence/navigation.js";

test("score contribution separates available evidence from neutral fallback audit", () => {
  const view = projectScoreContribution({ final_score: 59.014, factors: [
    { id:"correlation",label:"Correlation",weight:.4,contribution:36.548,availability:"AVAILABLE",calculation_state:"DERIVED",display_score:91.37 },
    { id:"technical",label:"Technical",weight:.3,contribution:15,availability:"UNAVAILABLE",calculation_state:"NEUTRAL_FALLBACK",display_score:null },
    { id:"overlap",label:"Concept Overlap",weight:.2,contribution:null,availability:"UNAVAILABLE",calculation_state:"NOT_COMPUTED",display_score:null },
    { id:"value",label:"Scale Heuristic",weight:.1,contribution:null,availability:"NOT_APPLICABLE",calculation_state:"NOT_COMPUTED",display_score:null },
  ]});
  assert.equal(view.finalScore,59.014);
  assert.deepEqual(view.primary.map(x=>[x.id,x.weight,x.contribution,x.state]),[["correlation",.4,36.548,"DERIVED"]]);
  assert.deepEqual(view.audit.map(x=>[x.id,x.contribution,x.state,x.displayScore]),[["technical",15,"NEUTRAL_FALLBACK",null],["overlap",null,"NOT_COMPUTED",null],["value",null,"NOT_COMPUTED",null]]);
  assert.equal(view.primary[0].visualRatio, 1);
  assert.ok(view.audit.every((item) => item.visualRatio === null));
  assert.throws(()=>projectScoreContribution({final_score:59,factors:[{id:"technical",label:"Technical",weight:.3,contribution:15,availability:"UNAVAILABLE",calculation_state:"NEUTRAL_FALLBACK",display_score:50}]}),/fallback display/i);
});

test("ranking distribution preserves every persisted item and owns roving focus", () => {
  const items=[
    {rank:1,code:"002049",name:"A",final_score:59.014,rating:"AAA",href:"/stocks/002049"},
    {rank:2,code:"688008",name:"B",final_score:59.014,rating:"AA",href:"/stocks/688008"},
    {rank:3,code:"300308",name:"C",final_score:40,rating:"A",href:"/stocks/300308"},
  ];
  const view=projectRankingDistribution(items,"688008");
  assert.deepEqual(view.marks.map(x=>[x.code,x.rank,x.score,x.selected,x.tabIndex,x.href]),[["002049",1,59.014,false,-1,"/stocks/002049"],["688008",2,59.014,true,0,"/stocks/688008"],["300308",3,40,false,-1,"/stocks/300308"]]);
  assert.equal(moveDistributionFocus(1,"ArrowRight",3),2);
  assert.equal(moveDistributionFocus(1,"ArrowLeft",3),0);
  assert.equal(moveDistributionFocus(1,"Home",3),0);
  assert.equal(moveDistributionFocus(1,"End",3),2);
  assert.throws(()=>projectRankingDistribution([...items,{...items[2],code:"x",rank:3}],"688008"),/duplicate rank/i);
  assert.throws(()=>projectRankingDistribution([{...items[0],final_score:Infinity}],"002049"),/finite/i);
  assert.throws(()=>projectRankingDistribution(items,"missing"),/selected/i);
});

test("ranking marks share one exact pointer and keyboard description", () => {
  const mark = {
    code: "002049",
    name: "紫光国微",
    rank: 1,
    score: 59.014,
    rating: "AAA",
    selected: true,
    tabIndex: 0,
    href: "/stocks/002049?theme=AI&date=2026-08-10#evidence-summary",
  };
  assert.equal(
    rankingMarkDescription(mark, 91),
    "紫光国微 002049, rank 1 of 91, score 59.014",
  );

  const source = read("src/components/research-evidence/ranking-distribution.tsx");
  assert.match(source, /const description = locale === "en"/);
  assert.match(source, /\? rankingMarkDescription\(mark, denominator\)/);
  assert.match(source, /localizedCopy\.rank[\s\S]*localizedCopy\.score/);
  assert.match(source, /const denominator = isPreview \? total \?\? view\.marks\.length : view\.marks\.length/);
  assert.match(source, /aria-label=\{description\}/);
  assert.match(source, /title=\{description\}/);
  assert.match(source, /min-h-11/);
  assert.match(source, /data-ranking-mark-shape/);
  assert.match(source, /hidden text-\[10px\][^\"]*sm:block/);
  assert.match(source, /className=\{layoutClass\}/);
  assert.match(source, /\? "mt-1 grid grid-cols-\[repeat\(auto-fit/);
  assert.match(source, /lg:grid-cols-\[repeat\(91,minmax\(0,1fr\)\)\]/);
  assert.match(source, /href=\{mark\.href\}/);
  assert.match(source, /event\.key === " "/);
  assert.match(source, /event\.currentTarget\.click\(\)/);
  assert.doesNotMatch(source, /router\.push/);
});

test("distribution and semantic ranking rows share the complete canonical href", () => {
  const items = [
    { rank: 1, code: "002049", name: "A", final_score: 59.014, rating: "AAA", href: buildRankingItemHref({ theme: "AI", date: "2026-08-10", code: "002049" }) },
    { rank: 2, code: "688008", name: "B", final_score: 58.846, rating: "AA", href: buildRankingItemHref({ theme: "AI", date: "2026-08-10", code: "688008" }) },
  ];
  const distribution = projectRankingDistribution(items, "002049");
  const semanticRows = items.map((item) => item.href);

  assert.deepEqual(distribution.marks.map((mark) => mark.href), semanticRows);
  assert.deepEqual(semanticRows, [
    "/stocks/002049?theme=AI&date=2026-08-10#evidence-summary",
    "/stocks/688008?theme=AI&date=2026-08-10#evidence-summary",
  ]);
});

test("empty ranking distribution renders an honest noninteractive state", () => {
  const distribution = read(
    "src/components/research-evidence/ranking-distribution.tsx",
  );
  assert.match(distribution, /if \(!view\.marks\.length\)/);
  assert.match(distribution, /localizedCopy\.fullEmpty/);
  assert.match(distribution, /localizedCopy\.fullEmptyCount/);
  assert.doesNotMatch(distribution, /#\{view\.selected\?\.rank\} \/ 0/);
});

test("ranking distribution retains bounded preview support outside the compact Homepage entry", () => {
  const overview = read(
    "src/components/research-dashboard/evidence-overview.tsx",
  );
  const distribution = read(
    "src/components/research-evidence/ranking-distribution.tsx",
  );
  assert.doesNotMatch(overview, /RankingDistribution|rankingPreview|view\.total/);
  assert.match(overview, /href=\{view\.fullRankingHref\}/);
  assert.match(distribution, /mode\?: "full" \| "preview"/);
  assert.match(distribution, /total\?: number/);
  assert.match(distribution, /mode = "full"/);
  assert.match(distribution, /const denominator = isPreview \? total \?\? view\.marks\.length : view\.marks\.length/);
  assert.match(distribution, /rankingMarkDescription\(mark, denominator\)/);
  assert.match(distribution, /interactiveMarks\[nextIndex\]\.rank \+ " \/ " \+ denominator/);

  const previewCopyStart = distribution.indexOf("const copy = isPreview");
  const previewCopyEnd = distribution.indexOf("} : {", previewCopyStart);
  assert.notEqual(previewCopyStart, -1);
  assert.notEqual(previewCopyEnd, -1);
  const previewCopy = distribution.slice(previewCopyStart, previewCopyEnd);
  assert.match(previewCopy, /localizedCopy\.previewSection/);
  assert.match(previewCopy, /localizedCopy\.previewHeading/);
  assert.match(previewCopy, /localizedCopy\.previewSubjects/);
  assert.doesNotMatch(previewCopy, /persisted|exact-date|all subjects|Configured-universe/i);

  const previewLayout = distribution.match(/const layoutClass = isPreview\s*\? "([^"]+)"/)?.[1] ?? "";
  assert.match(previewLayout, /auto-fit/);
  assert.doesNotMatch(previewLayout, /repeat\(91/);
});

test("Batch2 components consume pure projections and preserve canonical navigation", () => {
  const score = read("src/components/research-evidence/score-contribution-visual.tsx");
  assert.match(score,/projectScoreContribution/);
  assert.match(score,/Primary evidence contributions/);
  assert.match(score,/Audit fallback contributions/);
  assert.match(score,/they are not observed research evidence/i);
  assert.doesNotMatch(score,/\(item\.contribution\?\?0\)\*2/);
  assert.match(score,/motion-reduce:transition-none/);
  const distribution=read("src/components/research-evidence/ranking-distribution.tsx");
  assert.match(distribution,/projectRankingDistribution/);
  assert.match(distribution,/moveDistributionFocus/);
  assert.match(distribution,/<ol[\s\S]+aria-label=\{copy\.listLabel\}/);
  assert.match(distribution,/listLabel: localizedCopy\.fullSubjects/);
  assert.match(distribution,/aria-current=\{mark\.selected \? "true" : undefined\}/);
  assert.match(distribution,/href=\{mark\.href\}/);
  assert.match(distribution,/event\.key === " "/);
  assert.match(distribution,/event\.currentTarget\.click\(\)/);
  assert.doesNotMatch(distribution,/router\.push/);
  assert.doesNotMatch(distribution,/useState/);
  const ranking=read("src/components/research-dashboard/evidence-overview.tsx");
  assert.doesNotMatch(ranking,/RankingDistribution|RankingTable/);
  assert.match(ranking,/href=\{view\.fullRankingHref\}/);
  const decomposition=read("src/components/research-evidence/score-decomposition.tsx");
  assert.match(decomposition,/<ScoreContributionVisual/);
});

test("Homepage evidence hierarchy is a compact ordered secondary link list", () => {
  const source = read("src/components/research-dashboard/evidence-overview.tsx");
  const ordered = ["featured?.href", "href={view.fullRankingHref}", 'href="#system-proof"'];
  ordered.reduce((cursor, token) => {
    const next = source.indexOf(token);
    assert.ok(next > cursor, `${token} must preserve the approved order`);
    return next;
  }, -1);
  assert.doesNotMatch(source, /EvidenceUniverseSummary|RankingDistribution|RankingTable/);
  assert.doesNotMatch(source, /TopSubjects|top-subjects/);
  assert.doesNotMatch(source, /selected_company|Selected Company|<aside/);
});

test("ranking distribution keeps native link semantics inside native list items", () => {
  const source = read("src/components/research-evidence/ranking-distribution.tsx");
  assert.match(source, /<ol[\s\S]+<li[\s\S]+<a/);
  assert.doesNotMatch(source, /<a\s+[\s\S]{0,160}role="listitem"/);
  assert.doesNotMatch(source, /role="list"/);
  assert.match(source, /<li[\s\S]+aria-label=\{`\$\{description\}; \$\{localizedCopy\.detailUnavailable\}`\}/);
});

test("desktop ranking exposes Rank values and names whole-row links with rank and score", () => {
  const source = read("src/components/research-evidence/ranking-table.tsx");
  assert.doesNotMatch(source, /<span aria-hidden="true">\{item\.rank\}<\/span>/);
  assert.match(source, /\$\{copy\.openRank\} \$\{item\.rank\}/);
  assert.match(source, /\$\{copy\.score\} \$\{item\.final_score\.toFixed\(3\)\}/);
  assert.match(source, /item\.href &&/);
});

test("mobile Homepage defers dense ranking while full ranking widgets retain touch targets", () => {
  const source = read("src/components/research-dashboard/evidence-overview.tsx");
  assert.doesNotMatch(source, /RankingDistribution|RankingTable|rankingPreview/);
  assert.match(source, /min-h-11/);
  assert.doesNotMatch(source, /TopSubjects|top-subjects/);
  const distribution = read("src/components/research-evidence/ranking-distribution.tsx");
  const candidates = read("src/components/research-dashboard/current-candidates.tsx");
  assert.match(distribution, /min-h-11/);
  assert.match(distribution, /lg:grid-cols-\[repeat\(91,minmax\(0,1fr\)\)\]/);
  assert.match(candidates, /data-supporting-candidates[\s\S]*href=\{supporting\.href\}[\s\S]*min-h-11/);
});

test("compact factor availability reports DTO order without exposing fallback scores", () => {
  const projected = projectFactorAvailabilitySummary([
    { id: "correlation", label: "Correlation", availability: "AVAILABLE", calculation_state: "DERIVED", display_score: 91.37 },
    { id: "technical", label: "Technical", availability: "UNAVAILABLE", calculation_state: "NEUTRAL_FALLBACK", display_score: null },
    { id: "overlap", label: "Concept Overlap", availability: "UNAVAILABLE", calculation_state: "NOT_COMPUTED", display_score: null },
    { id: "value", label: "Scale Heuristic", availability: "UNAVAILABLE", calculation_state: "OBSERVED", display_score: null },
    { id: "derived-gap", label: "Derived Gap", availability: "UNAVAILABLE", calculation_state: "DERIVED", display_score: null },
    { id: "not-applicable", label: "Not Applicable", availability: "NOT_APPLICABLE", calculation_state: "NOT_COMPUTED", display_score: null },
  ]);
  assert.deepEqual(projected, [
    { id: "correlation", label: "Correlation", status: "Available / Derived", value: "91.37" },
    { id: "technical", label: "Technical", status: "Unavailable / Neutral Fallback", value: "—" },
    { id: "overlap", label: "Concept Overlap", status: "Unavailable / Not Computed", value: "—" },
    { id: "value", label: "Scale Heuristic", status: "Unavailable / Observed", value: "\u2014" },
    { id: "derived-gap", label: "Derived Gap", status: "Unavailable / Derived", value: "\u2014" },
    { id: "not-applicable", label: "Not Applicable", status: "Not Applicable", value: "\u2014" },
  ]);
  assert.throws(() => projectFactorAvailabilitySummary([
    { id: "unknown", label: "Unknown", availability: "UNAVAILABLE", calculation_state: "UNKNOWN", display_score: null },
  ]), /Unsupported factor availability state/);
});

const frontend = path.resolve(import.meta.dirname, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");

test("mobile ranking owns a card projection while the wide table remains desktop only", () => {
  const source = read("src/components/research-evidence/ranking-table.tsx");
  assert.match(source, /hidden[^\n"]*md:block[\s\S]*<table/);
  assert.match(source, /<ol[^>]*md:hidden/);
  assert.match(source, /MobileRankingItem/);
  assert.match(source, /min-h-11/);
});

test("detail responsive order follows the approved information architecture", () => {
  const source = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const markers = [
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
  for (const marker of markers) {
    const next = source.indexOf(marker);
    assert.ok(next > cursor, `${marker} must follow the preceding mobile section`);
    cursor = next;
  }
  assert.match(source, /id="price-activity"[\s\S]*<ResearchExplanation[\s\S]*data-secondary-screen="theme"[\s\S]*data-secondary-screen="evidence"[\s\S]*<EvidenceList[\s\S]*<KeyEvents[\s\S]*<RelatedCandidates[\s\S]*<RawEvidenceMethodology/);
  assert.doesNotMatch(source, /EngineScorePanel|WorkspaceStatusRail|score-decomposition|Recorded constraints/);
  assert.doesNotMatch(source, /\border-(?:first|last|none|\[)/);
});

test("mobile compact context projects authoritative workspace facts only", () => {
  const view = projectCompactContext({
    research_date: "2026-08-10",
    latest_data_date: "2026-08-10",
    research_state: "CONSTRAINED",
    coverage: {
      stock_rows: { expected: 91, observed: 91, status: "COMPLETE" },
      score_rows: { expected: 91, observed: 91, status: "COMPLETE" },
      market_indices: { expected: 5, observed: 5, status: "COMPLETE" },
    },
    market_context: { status: "YELLOW", availability: "AVAILABLE" },
    theme_context: { index_availability: "AVAILABLE", strength_availability: "UNAVAILABLE" },
  });
  assert.deepEqual(view, {
    researchDate: "2026-08-10",
    freshness: "Exact-date",
    researchState: "CONSTRAINED",
    stockCoverage: "91 / 91",
    scoreCoverage: "91 / 91",
    indexCoverage: "5 / 5",
    marketStatus: "YELLOW / AVAILABLE",
    themeStatus: "Index AVAILABLE / Strength UNAVAILABLE",
  });
  const compact = read("src/components/research-evidence/compact-context-strip.tsx");
  assert.match(compact, /context\.researchState/);
  assert.match(compact, />Research state</);
});

test("mobile disclosure defaults keep two factors open and lower-priority regions collapsed", () => {
  assert.deepEqual(mobileDisclosureModel(["correlation", "technical", "overlap", "value"]), {
    factors: [
      { id: "correlation", open: true },
      { id: "technical", open: true },
      { id: "overlap", open: false },
      { id: "value", open: false },
    ],
    priceOpen: false,
    rulesOpen: false,
    provenanceOpen: false,
  });
  assert.equal(resolveResponsiveDisclosure(true, false), true);
  assert.equal(resolveResponsiveDisclosure(false, false), false);
  assert.equal(resolveResponsiveDisclosure(false, true), true);
});

test("owned anchors and pure focus decisions remain exact", () => {
  assert.deepEqual(PAGE_ANCHORS.ranking, ["ranking", "market-context", "evidence-summary", "research-outputs"]);
  assert.deepEqual(PAGE_ANCHORS.detail, ["evidence-summary", "price-activity", "score-decomposition", "market-context", "timeline", "raw-evidence"]);
  assert.equal(detailFocusDecision("#timeline").targetId, "timeline");
  assert.equal(detailFocusDecision("#provenance").targetId, "raw-evidence");
  assert.equal(detailFocusDecision("#ranking").targetId, "research-workspace-heading");
});

test("timeline tabs expose complete roving state and labelled panel ownership", () => {
  assert.deepEqual(TIMELINE_FILTERS, ["ALL", "PRICE", "SCORE", "THEME", "RULE_EVENT"]);
  assert.equal(resolveTimelineFilterKey("ALL", "ArrowRight"), "PRICE");
  assert.equal(resolveTimelineFilterKey("ALL", "ArrowLeft"), "RULE_EVENT");
  assert.equal(resolveTimelineFilterKey("THEME", "Home"), "ALL");
  assert.equal(resolveTimelineFilterKey("PRICE", "End"), "RULE_EVENT");
  assert.deepEqual(timelineTabState("PRICE").map(({ selected, tabIndex }) => [selected, tabIndex]), [
    [false, -1], [true, 0], [false, -1], [false, -1], [false, -1],
  ]);
  const source = read("src/components/research-evidence/evidence-timeline.tsx");
  assert.match(source, /id=\{`evidence-timeline-tab-\$\{item\}`\}/);
  assert.match(source, /aria-controls="evidence-timeline-results"/);
  assert.match(source, /role="tabpanel"/);
  assert.match(source, /aria-labelledby=\{`evidence-timeline-tab-\$\{filter\}`\}/);
  assert.match(source, /role="status"/);
  assert.doesNotMatch(source, /aria-label=\{`\$\{labels\[filter\]\} timeline records`\}/);
});

test("rapid detail hash changes cancel the pending frame before scheduling the next", () => {
  let nextId = 0;
  const callbacks = new Map();
  const cancelled = [];
  const schedule = (callback) => {
    const id = ++nextId;
    callbacks.set(id, callback);
    return id;
  };
  const cancel = (id) => {
    cancelled.push(id);
    callbacks.delete(id);
  };
  const focused = [];
  const first = scheduleOwnedFocus(null, cancel, schedule, () => focused.push("timeline"));
  const second = scheduleOwnedFocus(first, cancel, schedule, () => focused.push("provenance"));
  assert.deepEqual(cancelled, [first]);
  callbacks.get(second)();
  assert.deepEqual(focused, ["provenance"]);

  const source = read("src/components/research-evidence/stock-evidence-client.tsx");
  const focusLocation = source.slice(source.indexOf("const focusLocation"), source.indexOf("focusLocation();"));
  assert.match(focusLocation, /scheduleFocus\(/);
  assert.match(source, /addEventListener\("hashchange", focusHashChange\)/);
  assert.match(source, /removeEventListener\("hashchange", focusHashChange\)/);
  assert.match(source, /addEventListener\(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequested\)/);
  assert.match(source, /removeEventListener\(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequested\)/);
});

test("workspace loading animations honor reduced motion and content does not depend on motion", () => {
  for (const relative of [
    "src/components/research-evidence/evidence-suspense-fallback.tsx",
    "src/components/research-evidence/request-state-panel.tsx",
  ]) {
    const source = read(relative);
    assert.match(source, /animate-pulse/);
    assert.match(source, /motion-reduce:animate-none/);
  }
  const all = fs.readdirSync(path.join(frontend, "src/components/research-evidence"))
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => read(`src/components/research-evidence/${name}`))
    .join("\n");
  assert.doesNotMatch(all, /auto-scroll|parallax|particle|animate-spin|animate-bounce/i);
});

test("programmatic stock heading focus is visible without an input-like colored rectangle", () => {
  const source = read("src/components/research-dashboard/company-header.tsx");
  const heading = source.match(/<h1[\s\S]*?id="research-workspace-heading"[\s\S]*?<\/h1>/)?.[0] ?? "";
  assert.match(heading, /tabIndex=\{-1\}/);
  assert.match(heading, /focus:outline focus:outline-2 focus:outline-transparent/);
  assert.match(heading, /focus-visible:underline/);
  assert.match(heading, /focus-visible:decoration-\[var\(--ta-cyan\)\]/);
  assert.match(heading, /focus-visible:underline-offset-8/);
  assert.doesNotMatch(heading, /focus(?:-visible)?:outline-(?:cyan|sky|blue|teal)/);
  assert.doesNotMatch(heading, /outline-none/);

  const workspaceStyles = read("src/components/research-workspace/workspace.module.css");
  const genericFocusRule = workspaceStyles.indexOf(".shell :global(a:focus-visible)");
  const headingFocusRule = workspaceStyles.indexOf(".primaryChart :global(#research-workspace-heading:focus-visible)");
  assert.notEqual(genericFocusRule, -1);
  assert.notEqual(headingFocusRule, -1);
  assert.match(workspaceStyles, /\.primaryChart :global\(\[data-price-identity\]\)[\s\S]*\.primaryChart :global\(#research-workspace-heading:focus-visible\)\s*\{[\s\S]*?outline:\s*2px solid var\(--ta-cyan\);[\s\S]*?outline-offset:\s*0\.35rem;[\s\S]*?\}/);

  const evidenceShell = read("src/components/research-evidence/workspace-shell.tsx");
  assert.match(evidenceShell, /id="research-workspace-heading"[\s\S]*focus:outline focus:outline-2/);
  assert.doesNotMatch(evidenceShell, /id="research-workspace-heading"[^>]*outline-none/);

  for (const relative of [
    "src/components/research-dashboard/interactive-price-activity.tsx",
    "src/components/research-evidence/theme-context.tsx",
  ]) {
    const source = read(relative);
    assert.match(source, /focus-visible:outline-2/);
  }

  const timeline = read("src/components/research-evidence/research-timeline-visual.tsx");
  assert.match(timeline, /aria-pressed=\{selectedRecord\}/);
  assert.match(timeline, /selectedRecord[\s\S]*border-l-4[\s\S]*border-cyan-800[\s\S]*bg-cyan-50/);
});

test("wide evidence tables are locally scrollable instead of overflowing the page", () => {
  const price = read("src/components/research-dashboard/interactive-price-activity.tsx");
  assert.doesNotMatch(price, /<table|overflow-x-auto|copy\.exactRecords/);
  assert.match(price, /data-chart-chrome/);
  const theme = read("src/components/research-evidence/theme-context.tsx");
  assert.match(theme, /overflow-x-auto/);
  assert.match(theme, /tabIndex=\{0\}/);
  assert.match(theme, /aria-label=\{copy\.scrollableRecords\}|aria-label="(?:Scrollable|Exact price range)/);
  const company = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  assert.match(company, /<CompanyHeader/);
  assert.equal((raw.match(/<FactorEvidence/g) ?? []).length, 0);
  assert.equal((raw.match(/projectRawEvidenceAudit\(/g) ?? []).length, 1);
  assert.match(raw, /factor\.inputs\.map/);
  assert.match(company, /workspaceStyles\.evidenceSecondaryGroups/);
  assert.match(read("src/components/research-evidence/market-context.tsx"), /<div className="min-w-0">/);
  assert.match(read("src/components/research-evidence/theme-context.tsx"), /<div className="min-w-0">/);
});

test("detail disclosures render one semantic subtree and timeline owns one accessible name", () => {
  const company = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const raw = read("src/components/research-dashboard/raw-evidence-methodology.tsx");
  assert.equal((company.match(/<PriceMarketStructure/g) ?? []).length, 1);
  assert.equal((raw.match(/<RuleEvaluations/g) ?? []).length, 1);
  assert.equal((company.match(/<OutputLinks/g) ?? []).length, 0);
  assert.equal((raw.match(/<SourceList/g) ?? []).length, 1);
  const disclosure = read("src/components/research-evidence/mobile-evidence-disclosure.tsx");
  assert.doesNotMatch(disclosure, /md:!block/);
  assert.match(disclosure, /resolveResponsiveDisclosure\(isDesktop, mobileOpen\)/);
  assert.match(disclosure, /<details open=\{open\}/);
  assert.match(disclosure, /tabIndex=\{isDesktop \? -1 : 0\}/);
  const score = read("src/components/research-evidence/score-decomposition.tsx");
  assert.doesNotMatch(score, /md:!block/);
  assert.match(score, /resolveResponsiveDisclosure\(isDesktop, mobileOpen\)/);
  assert.match(score, /<details open=\{open\}/);
  assert.doesNotMatch(score, /aria-hidden=\{isDesktop \|\| undefined\}/);
  assert.match(score, /onKeyDown=\{\(event\) => \{ if \(isDesktop\) event\.preventDefault\(\); \}\}/);
  const timeline = read("src/components/research-evidence/evidence-timeline.tsx");
  assert.match(timeline, /role="tabpanel"/);
  assert.match(timeline, /aria-labelledby={`evidence-timeline-tab-\${filter}`}/);
  assert.doesNotMatch(timeline, /aria-label={`\${labels\[filter\]} timeline records`}/);
  assert.match(timeline, /role="status"/);
});

test("stock workspace owns one focus frame across state transitions and unmount", () => {
  const source = read("src/components/research-evidence/stock-evidence-client.tsx");
  assert.match(source, /const focusFrame = useRef<number \| null>\(null\)/);
  assert.match(source, /focusFrame\.current = scheduleOwnedFocus/);
  assert.match(source, /cancelAnimationFrame\(focusFrame\.current\)/);
  assert.doesNotMatch(source, /requestAnimationFrame\(\(\) => document\.getElementById/);
});
