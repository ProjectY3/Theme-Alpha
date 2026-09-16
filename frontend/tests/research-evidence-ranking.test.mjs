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

test("ranking route renders the secondary full-ranking client and keeps legacy stock redirects",()=>{
  const page=read("src/app/themes/[name]/ranking/page.tsx");
  assert.doesNotMatch(page,/^[\s\S]*["']use client["']/);
  assert.match(page,/import \{ Suspense \} from "react"/);
  assert.match(page,/FullRankingClient/);
  assert.match(page,/await params/);
  assert.match(page,/await searchParams/);
  assert.match(page,/resolveLegacyPageRoute/);
  assert.match(page,/if \(stock !== undefined\)[\s\S]*redirect\(/);
  assert.match(page,/<Suspense[\s\S]*<FullRankingClient theme=\{name\} date=\{date\}/);
  assert.doesNotMatch(page,/const destination = resolveLegacyPageRoute[\s\S]*redirect\(destination\)/);
});

test("full-ranking client owns complete data and distinct request states",()=>{
  const layout=read("src/app/layout.tsx");
  const page=read("src/app/themes/[name]/ranking/page.tsx");
  const client=read("src/components/research-dashboard/full-ranking-client.tsx");
  assert.match(client,/fetchResearchEvidence/);
  assert.match(client,/reduceEvidenceRequest/);
  assert.match(client,/beginEvidenceRequest/);
  assert.match(client,/cancelEvidenceRequest/);
  assert.match(client,/projectEvidenceOverview/);
  assert.match(client,/items=\{view\.items\}/);
  assert.doesNotMatch(client,/rankingPreview/);
  assert.match(client,/getFullRankingCopy\(locale\)/);
  assert.match(client,/\{copy\.back\}/);
  assert.match(client,/\{copy\.heading\}/);
  assert.match(client,/\{copy\.introBefore\} \{view\.summary\.researchDate\}\{copy\.introAfter\}/);
  assert.equal((layout.match(/<main\b/g)??[]).length,1);
  assert.match(layout,/<main id="main-content">/);
  assert.equal((page.match(/<main\b/g)??[]).length,0);
  assert.equal((client.match(/<main\b/g)??[]).length,0);
  assert.equal((page.match(/data-full-ranking-state="suspense"/g)??[]).length,1);
  for(const state of ["loading","empty","error","data"]){
    assert.equal((client.match(new RegExp(`data-full-ranking-state="${state}"`,"g"))??[]).length,1);
  }
  assert.equal((client.match(/<h1\b/g)??[]).length,4);
  assert.match(client,/\{copy\.errorTitle\}[\s\S]*\{copy\.requestId\}: \{state\.error\.request_id\}/);
});

test("ranking selection navigation is owned by row links, not stale render redirects",()=>{
  const table=read("src/components/research-evidence/ranking-table.tsx");
  assert.match(table,/ResearchSubjectLink/);
  assert.match(table,/code=\{item\.code\}/);
  assert.match(table,/theme=\{theme\}/);
  assert.match(table,/date=\{date\}/);
  assert.doesNotMatch(table,/router\.(?:push|replace)\(/);
});

test("Homepage overview links to secondary ranking without mounting dense ranking UI",()=>{
  const files=["src/components/research-dashboard/evidence-overview.tsx","src/components/research-dashboard/evidence-universe-summary.tsx","src/components/research-evidence/ranking-table.tsx","src/lib/research-dashboard/homepage-locale.ts"].map(read).join("\n");
  assert.match(files,/id="ranking"/); assert.match(files,/id="evidence-overview"/);
  assert.match(files,/<table\b/); assert.match(files,/copy\.relative/);
  assert.doesNotMatch(files,/Configured Universe/i);
  assert.match(files,/Stocks/); assert.match(files,/Scores/); assert.match(files,/Indices/);
  assert.doesNotMatch(files,/\b(?:Live|Online)\b/);
  assert.doesNotMatch(files,/fetchRanking|fetchStockDetail|fetchSignals/);
  assert.match(files,/hidden overflow-x-auto md:block/);assert.match(files,/md:hidden/);
  assert.match(files,/summary\.warnings/);
  assert.doesNotMatch(files,/<main\b/);
  assert.doesNotMatch(files,/id="provenance"/);
  const overview=read("src/components/research-dashboard/evidence-overview.tsx");
  const candidates=read("src/components/research-dashboard/current-candidates.tsx");
  assert.doesNotMatch(overview,/RankingDistribution|RankingTable|rankingPreview/);
  assert.match(overview,/href=\{view\.fullRankingHref\}/);
  assert.match(overview,/href="#system-proof"/);
  assert.doesNotMatch(overview,/TopSubjects|top-subjects/);
  assert.equal((candidates.match(/data-featured-candidate/g)??[]).length,1);
  assert.equal((candidates.match(/data-supporting-candidates/g)??[]).length,1);
  assert.match(candidates,/href=\{supporting\.href\}/);
  assert.doesNotMatch(overview,/canvas|selected_company/);
});

test("loading empty retry and nonretryable error remain distinct",()=>{
  const panel=read("src/components/research-evidence/request-state-panel.tsx");
  assert.match(panel,/state\.kind\s*===\s*"loading"/); assert.match(panel,/state\.kind\s*===\s*"empty"/); assert.match(panel,/state\.kind\s*===\s*"error"/);
  assert.match(panel,/state\.canRetry/); assert.match(panel,/<button\b/); assert.match(panel,/role="alert"/);
});
