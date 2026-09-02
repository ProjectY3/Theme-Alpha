import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { projectPrimaryEvidenceSummary } from "../.test-build-research-evidence/research-evidence/presentation.js";

const read=(path)=>readFileSync(new URL(`../${path}`,import.meta.url),"utf8");

test("primary evidence summary preserves backend order without strength heuristics",()=>{
  const items=[
    {id:"support-first",category:"SUPPORT",text:"First support",source_refs:["one"]},
    {id:"support-later",category:"SUPPORT",text:"Later larger-looking support 99",source_refs:["two"]},
    {id:"context",category:"CONTEXT",text:"Context",source_refs:[]},
    {id:"gap-first",category:"DATA_GAP",text:"First gap",source_refs:["three"]},
    {id:"constraint-later",category:"CONSTRAINT",text:"Later constraint",source_refs:["four"]},
  ];
  assert.deepEqual(projectPrimaryEvidenceSummary(items),{
    support:items[0],
    constraint:items[3],
  });
  assert.deepEqual(projectPrimaryEvidenceSummary(items.slice(2)),{
    support:null,
    constraint:items[3],
  });
  assert.deepEqual(projectPrimaryEvidenceSummary([]),{support:null,constraint:null});
});

test("legacy ranking route delegates its server redirect to the shared resolver",()=>{
  const page=read("src/app/themes/[name]/ranking/page.tsx");
  assert.doesNotMatch(page,/^[\s\S]*["']use client["']/);
  assert.match(page,/resolveLegacyPageRoute/);
  assert.match(page,/redirect\(destination\)/);
  assert.doesNotMatch(page,/<RankingWorkspaceClient\b/);
});

test("ranking selection navigation is owned by row links, not stale render redirects",()=>{
  const table=read("src/components/research-evidence/ranking-table.tsx");
  assert.match(table,/ResearchSubjectLink/);
  assert.match(table,/code=\{item\.code\}/);
  assert.match(table,/theme=\{theme\}/);
  assert.match(table,/date=\{date\}/);
  assert.doesNotMatch(table,/router\.(?:push|replace)\(/);
});

test("Homepage overview owns semantic ranking UI without old endpoints",()=>{
  const files=["src/components/research-dashboard/evidence-overview.tsx","src/components/research-dashboard/evidence-universe-summary.tsx","src/components/research-dashboard/top-subjects.tsx","src/components/research-evidence/ranking-table.tsx"].map(read).join("\n");
  assert.match(files,/id="ranking"/); assert.match(files,/id="evidence-overview"/);
  assert.match(files,/<table\b/); assert.match(files,/Configured Universe Relative Rating/);
  assert.match(files,/Stocks/); assert.match(files,/Scores/); assert.match(files,/Indices/);
  assert.doesNotMatch(files,/\b(?:Live|Online)\b/);
  assert.doesNotMatch(files,/fetchRanking|fetchStockDetail|fetchSignals/);
  assert.match(files,/hidden overflow-x-auto md:block/);assert.match(files,/md:hidden/);
  assert.match(files,/summary\.warnings/);
  assert.doesNotMatch(files,/<main\b/);
  assert.doesNotMatch(files,/id="provenance"/);
  const overview=read("src/components/research-dashboard/evidence-overview.tsx");
  assert.match(overview,/<RankingDistribution/);
  assert.match(overview,/<TopSubjects/);
  assert.match(overview,/<RankingTable/);
  assert.doesNotMatch(overview,/canvas|selected_company/);
});

test("loading empty retry and nonretryable error remain distinct",()=>{
  const panel=read("src/components/research-evidence/request-state-panel.tsx");
  assert.match(panel,/state\.kind\s*===\s*"loading"/); assert.match(panel,/state\.kind\s*===\s*"empty"/); assert.match(panel,/state\.kind\s*===\s*"error"/);
  assert.match(panel,/state\.canRetry/); assert.match(panel,/<button\b/); assert.match(panel,/role="alert"/);
});
