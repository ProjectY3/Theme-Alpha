import assert from "node:assert/strict";
import test from "node:test";

import {
  EVIDENCE_ANCHORS,
  EvidenceContractError,
  decodeEvidenceError,
  decodeEvidenceResponse,
} from "../.test-build-research-evidence/research-evidence/contract.js";
import {
  EvidenceClientError,
  buildEvidenceUrl,
  fetchResearchEvidence,
} from "../.test-build-research-evidence/research-evidence/client.js";
import {
  buildEvidenceHref,
  updateEvidenceLocation,
} from "../.test-build-research-evidence/research-evidence/navigation.js";
import {
  beginEvidenceRequest,
  focusTargetForState,
  initialRequestLifecycle,
  initialEvidenceRequestState,
  reduceEvidenceRequest,
} from "../.test-build-research-evidence/research-evidence/request-machine.js";
import { formatFactorDisplay } from "../.test-build-research-evidence/research-evidence/presentation.js";

const date = "2026-08-10";
const source = (id = "scores") => ({
  id,
  source_type: "DATABASE",
  source_name: "persisted research evidence",
  logical_resource: id,
  fields: ["date"],
  source_date: date,
  availability: "AVAILABLE",
  configured_provider_chain: [],
  observed_source: null,
  observed_source_availability: "UNAVAILABLE",
  note: null,
});
const metric = (expected, observed) => ({ expected, observed, status: expected === observed ? "COMPLETE" : "INCOMPLETE", source_date: date });
const factor = (id, state = "OBSERVED") => ({
  id,
  label: id,
  stored_score: state === "NEUTRAL_FALLBACK" ? 50 : 80,
  effective_score: state === "NEUTRAL_FALLBACK" ? 50 : 80,
  display_score: state === "NEUTRAL_FALLBACK" ? null : 80,
  weight: 0.25,
  contribution: state === "NEUTRAL_FALLBACK" ? 12.5 : 20,
  availability: state === "NEUTRAL_FALLBACK" ? "UNAVAILABLE" : "AVAILABLE",
  calculation_state: state,
  fallback_applied: state === "NEUTRAL_FALLBACK",
  fallback_value: state === "NEUTRAL_FALLBACK" ? 50 : null,
  fallback_reason: state === "NEUTRAL_FALLBACK" ? "History is insufficient" : null,
  method: `${id}.v1`, inputs: [], source_refs: ["scores"],
});
const factorSummary = (id) => ({ id, display_score: 80, contribution: 20, availability: "AVAILABLE" });
const ruleIds = ["MARKET_REGIME_GATE","SAMPLE_SCORE_THRESHOLD","RELATIVE_RATING_THRESHOLD","MA20_POSITION","DOWNSIDE_RATING_STATE","MA60_POSITION","SINGLE_DAY_DRAWDOWN","THREE_DAY_DRAWDOWN"];
const rules = ruleIds.map((id) => ({ id, label: id, result: "NOT_TRIGGERED", condition: "verified condition", threshold: [], observed_values: [], reason: "not triggered", severity: "INFO", evaluated_at: date, source_refs: ["scores"], group: null }));
const groups = [
  { id: "POSITIVE_RESEARCH_GATE", member_rule_ids: ["RELATIVE_RATING_THRESHOLD","SAMPLE_SCORE_THRESHOLD","MARKET_REGIME_GATE","MA20_POSITION"], operator: "AND", result: "NOT_TRIGGERED", reason: "not all conditions" },
  { id: "DOWNSIDE_RESEARCH_GATE", member_rule_ids: ["DOWNSIDE_RATING_STATE","MA60_POSITION"], operator: "AND", result: "NOT_TRIGGERED", reason: "not all conditions" },
];

function workspace() {
  const summaries = ["correlation","technical","overlap","value"].map(factorSummary);
  const factors = [factor("correlation"),factor("technical","NEUTRAL_FALLBACK"),factor("overlap"),factor("value","NEUTRAL_FALLBACK")];
  return {
    schema_version: "research-evidence.v1", methodology_version: "research-evidence.v1", methodology_fingerprint: "abc123",
    pipeline_version: null, pipeline_version_availability: "UNAVAILABLE",
    theme: { name: "AI", display_name: "AI", universe_size: 91 },
    request: { requested_date: date, requested_code: "002049", date_resolution: "EXPLICIT", code_resolution: "EXPLICIT" },
    research_date: date, latest_data_date: date, generated_at: "2026-08-10T08:00:00Z", research_state: "CONSTRAINED",
    coverage: { stock_rows: metric(91,91), score_rows: metric(91,91), market_indices: metric(5,5), theme_index: metric(1,1) },
    market_context: { date, status: "GREEN", detail: "Stable", indices: ["sh","hs300","zz500","zz1000","cyb"].map((id) => ({ id, name: id, change_pct: 0.5, availability: "AVAILABLE" })), weighted_change_pct: 0.5, availability: "AVAILABLE", evidence_quality: "FULL", history: [{date,status:"GREEN"}] },
    theme_context: { date, index_value: 101, index_change_pct: 1.2, index_availability: "AVAILABLE", strength_score: 50, strength_components: ["momentum","breadth","volume"].map((id) => ({id,score:50,availability:"UNAVAILABLE",calculation_state:"NEUTRAL_FALLBACK",fallback_reason:"default"})), rank: 1, strength_availability: "UNAVAILABLE", evidence_quality: "PARTIAL", labels: [], index_history: [{date,value:101,change_pct:1.2}] },
    ranking: { date, total: 1, sort: "FINAL_SCORE_DESC_CODE_ASC", items: [{ rank:1,code:"002049",name:"紫光国微",final_score:59.014,rating:"AAA",rating_basis:"RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",factor_summary:summaries }] },
    selected_company: { subject:{code:"002049",name:"紫光国微",theme:"AI",concepts:[],concept_mapping_availability:"AVAILABLE"}, price:{date,open:67,high:69,low:66,close:68,volume:1,amount:2,change_pct:1.16,turnover:1.1,market_cap:null,market_cap_availability:"UNAVAILABLE",history_points:58,history_start_date:"2026-05-01",history_end_date:date}, score:{date,code:"002049",name:"紫光国微",rank:1,universe_size:91,final_score:59.014,rating:"AAA",rating_basis:"RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",factors}, evidence_summary:[{id:"support",category:"SUPPORT",text:"Correlation is the strongest observed factor.",source_refs:["scores"]},{id:"gap",category:"DATA_GAP",text:"Technical history and value inputs are unavailable.",source_refs:["scores"]}], rule_evaluations:rules, rule_groups:groups, rule_events:[], timeline:[{id:"price",date,type:"PRICE",title:"Price",facts:[],source_refs:["scores"]}] },
    conclusion:{status:"CONSTRAINED",summary:"Evidence is constrained by unavailable factors.",basis:["Persisted score"],unavailable_factors:["technical","value"],is_investment_advice:false},
    invalidation_conditions:["RESEARCH_DATE_MISMATCH","STOCK_COVERAGE_INCOMPLETE","SCORE_COVERAGE_INCOMPLETE","INDEX_COVERAGE_INCOMPLETE","THEME_INDEX_MISSING","PRICE_ROW_MISSING","SCORE_ROW_MISSING","TECH_HISTORY_INSUFFICIENT","VALUE_INPUT_MISSING","CONCEPT_MAPPING_MISSING","SCORE_CONTRIBUTION_MISMATCH"].map((code) => ({code,triggered:false,severity:"INFO",condition:"verified",observed:[],consequence:"none"})),
    warnings:[], provenance:[source()], outputs:[{id:"ranking",label:"Ranking",href:"/themes/AI/ranking",availability:"AVAILABLE"},{id:"theme-index",label:"Theme index",href:"/themes/AI/index",availability:"AVAILABLE"},{id:"report",label:"Report",href:"/report",availability:"AVAILABLE"},{id:"signals",label:"Signals",href:"/signals",availability:"AVAILABLE"}],
  };
}

test("strict decoder accepts complete contract and rejects semantic mutations", () => {
  const response = { state:"data",data:workspace(),empty:null };
  assert.equal(decodeEvidenceResponse(response).state, "data");
  assert.throws(() => decodeEvidenceResponse({...response, extra:true}), /extra|Unexpected/);
  const badFuture = structuredClone(response); badFuture.data.selected_company.timeline[0].date="2026-08-11";
  assert.throws(() => decodeEvidenceResponse(badFuture), /research_date|future/);
  const badRequestDate=structuredClone(response);badRequestDate.data.request.requested_date="2026-08-11";
  assert.throws(()=>decodeEvidenceResponse(badRequestDate),/research_date|future|look beyond/);
  const badFallback = structuredClone(response); badFallback.data.selected_company.score.factors[1].display_score=50;
  assert.throws(() => decodeEvidenceResponse(badFallback), /display_score|fallback/);
  const badRules = structuredClone(response); badRules.data.selected_company.rule_evaluations.reverse();
  assert.throws(() => decodeEvidenceResponse(badRules), /rule/i);
  const badFactorCount=structuredClone(response);badFactorCount.data.selected_company.score.factors.pop();
  assert.throws(()=>decodeEvidenceResponse(badFactorCount),/factor/i);
  const badIndexCount=structuredClone(response);badIndexCount.data.market_context.indices.pop();
  assert.throws(()=>decodeEvidenceResponse(badIndexCount),/indice/i);
  const badInvalidationCount=structuredClone(response);badInvalidationCount.data.invalidation_conditions.pop();
  assert.throws(()=>decodeEvidenceResponse(badInvalidationCount),/invalidation/i);
  const impossibleDate=structuredClone(response);impossibleDate.data.research_date="2026-02-31";
  assert.throws(()=>decodeEvidenceResponse(impossibleDate),/date/i);
});

test("decoder rejects drift across every major nested domain",()=>{
  const base={state:"data",data:workspace(),empty:null};
  const mutations=[
    x=>x.data.market_context.indices[0].extra=true,
    x=>x.data.theme_context.labels=[{label:"x",strength:1,avg_change:1,up_ratio:1,amount:1,stock_count:1,availability:"BROKEN"}],
    x=>x.data.ranking.items[0].final_score=Infinity,
    x=>x.data.selected_company.subject.code=1,
    x=>x.data.selected_company.price.extra=true,
    x=>x.data.selected_company.score.rating="Z",
    x=>x.data.selected_company.score.factors[0].inputs=[{name:"x",value:1,unit:null,source_date:"2026-08-11",availability:"AVAILABLE"}],
    x=>x.data.selected_company.evidence_summary[0].category="PREDICTION",
    x=>x.data.selected_company.rule_evaluations[0].result="YES",
    x=>x.data.selected_company.rule_groups[0].operator="OR",
    x=>x.data.selected_company.rule_events=[{id:"x",date, type:"x",severity:"BAD",content:"x",evidence_quality:"FULL",source_refs:[]}],
    x=>x.data.selected_company.timeline[0].facts=[{label:"x",value:false,unit:null}],
    x=>x.data.conclusion.extra=true,
    x=>x.data.invalidation_conditions[0].extra=true,
    x=>x.data.warnings=[{code:"x",message:"x",severity:"BAD",source_refs:[]}],
    x=>x.data.provenance[0].source_type="REMOTE",
    x=>x.data.outputs[0].id="other",
    x=>x.data.request.date_resolution="LATEST",
    x=>x.data.generated_at="2026-08-10T08:00:00+08:00",
  ];
  for(const mutate of mutations){const sample=structuredClone(base);mutate(sample);assert.throws(()=>decodeEvidenceResponse(sample),EvidenceContractError)}
  assert.throws(()=>decodeEvidenceResponse({state:"empty",data:{},empty:null}),EvidenceContractError);
});

test("decoder distinguishes legal empty and strict error", () => {
  const empty={state:"empty",data:null,empty:{code:"NO_RESEARCH_SNAPSHOT",message:"No snapshot",requested_theme:"AI",requested_date:date,requested_code:null,available_dates:[date]}};
  assert.equal(decodeEvidenceResponse(empty).state,"empty");
  assert.equal(decodeEvidenceError({error:{code:"EVIDENCE_READ_FAILED",message:"Could not read",retryable:true,request_id:"r1"}}).error.retryable,true);
});

test("navigation owns nine anchors and rejects absent page destinations", () => {
  assert.deepEqual(EVIDENCE_ANCHORS,["ranking","market-context","evidence-summary","score-decomposition","triggered-rules","timeline","conclusion","provenance","research-outputs"]);
  assert.equal(buildEvidenceHref({page:"detail",theme:"AI",code:"002049",date,anchor:"evidence-summary"}),`/stocks/002049?theme=AI&date=${date}#evidence-summary`);
  assert.throws(() => buildEvidenceHref({page:"ranking",theme:"AI",anchor:"timeline"}),/not owned/i);
  assert.equal(updateEvidenceLocation("/themes/AI/ranking?date=2026-08-09&stock=1#ranking",{date,stock:"002049",anchor:"evidence-summary"}),`/themes/AI/ranking?date=${date}&stock=002049#evidence-summary`);
});

test("request reducer ignores stale completion and preserves mutual exclusion", () => {
  const w=workspace();
  let s=reduceEvidenceRequest(initialEvidenceRequestState,{type:"start",requestId:1});
  s=reduceEvidenceRequest(s,{type:"start",requestId:2});
  s=reduceEvidenceRequest(s,{type:"resolveData",requestId:1,workspace:w});
  assert.equal(s.kind,"loading");
  s=reduceEvidenceRequest(s,{type:"resolveData",requestId:2,workspace:w});
  assert.equal(s.kind,"data");
  assert.equal(reduceEvidenceRequest(s,{type:"start",requestId:3}).kind,"loading");
});

test("request lifecycle aborts prior work and exposes stable focus targets",()=>{
  let aborted=0;const first={abort:()=>aborted++};const second={abort:()=>aborted++};
  let lifecycle=initialRequestLifecycle;
  lifecycle=beginEvidenceRequest(lifecycle,1,first);
  lifecycle=beginEvidenceRequest(lifecycle,2,second);
  assert.equal(aborted,1);assert.equal(lifecycle.requestId,2);
  assert.equal(focusTargetForState({kind:"error",canRetry:false}),"request-error-heading");
  assert.equal(focusTargetForState({kind:"error",canRetry:true}),"retry-evidence-button");
  assert.equal(focusTargetForState({kind:"empty"}),"request-empty-heading");
  assert.equal(focusTargetForState({kind:"data"}),"research-workspace-heading");
});

test("client performs one GET and exposes stable retry policy", async () => {
  process.env.NEXT_PUBLIC_API_URL="https://api.example.invalid";
  assert.equal(buildEvidenceUrl({theme:"AI",date,code:"002049"}),`https://api.example.invalid/themes/AI/evidence?date=${date}&code=002049`);
  const calls=[];
  const result=await fetchResearchEvidence({theme:"AI",date,code:"002049"},async (url,init)=>{calls.push({url,init});return new Response(JSON.stringify({state:"data",data:workspace(),empty:null}),{status:200,headers:{"content-type":"application/json"}})});
  assert.equal(result.state,"data"); assert.equal(calls.length,1); assert.equal(calls[0].init.method,"GET");
  await assert.rejects(fetchResearchEvidence({theme:"AI"},async()=>new Response(JSON.stringify({error:{code:"INVALID_RESEARCH_DATE",message:"bad",retryable:false,request_id:"r"}}),{status:422,headers:{"content-type":"application/json"}})),(error)=>error instanceof EvidenceClientError && error.canRetry===false);
});

test("client preserves contract failures as nonretryable typed errors", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.invalid";
  const invalidData = { state: "data", data: workspace(), empty: null };
  invalidData.data.market_context.indices[0].change_pct = "not-a-number";

  await assert.rejects(
    fetchResearchEvidence(
      { theme: "AI" },
      async () => new Response(JSON.stringify(invalidData), { status: 200 }),
    ),
    (error) =>
      error instanceof EvidenceClientError &&
      error.status === 200 &&
      error.detail.code === "EVIDENCE_CONTRACT_INVALID" &&
      error.canRetry === false &&
      error.message === "Research evidence response did not match the expected contract",
  );

  await assert.rejects(
    fetchResearchEvidence(
      { theme: "AI" },
      async () => new Response("not-json", { status: 200 }),
    ),
    (error) =>
      error instanceof EvidenceClientError &&
      error.status === 200 &&
      error.detail.code === "INVALID_RESPONSE" &&
      error.canRetry === false,
  );

  await assert.rejects(
    fetchResearchEvidence(
      { theme: "AI" },
      async () => new Response(JSON.stringify({ detail: "wrong envelope" }), { status: 422 }),
    ),
    (error) =>
      error instanceof EvidenceClientError &&
      error.status === 422 &&
      error.detail.code === "EVIDENCE_CONTRACT_INVALID" &&
      error.canRetry === false,
  );

  await assert.rejects(
    fetchResearchEvidence(
      { theme: "AI" },
      async () => new Response(JSON.stringify({ error: { code: "INVALID_RESEARCH_DATE", message: "bad", retryable: false, request_id: "r" } }), { status: 422 }),
    ),
    (error) =>
      error instanceof EvidenceClientError &&
      error.status === 422 &&
      error.detail.code === "INVALID_RESEARCH_DATE" &&
      error.canRetry === false,
  );
});

test("contract failures identify their nested field path", () => {
  const response = { state: "data", data: workspace(), empty: null };
  response.data.selected_company.score.factors[0].inputs = [
    { name: "window", value: Infinity, unit: null, source_date: date, availability: "AVAILABLE" },
  ];
  assert.throws(
    () => decodeEvidenceResponse(response),
    (error) =>
      error instanceof EvidenceContractError &&
      error.message.includes("selected_company.score.factors[0].inputs[0].value"),
  );
});

test("presentation never displays neutral fallback as observed score",()=>{
  assert.deepEqual(formatFactorDisplay(factor("technical","NEUTRAL_FALLBACK")),{label:"Unavailable / Neutral Fallback",displayScore:null,audit:"Effective 50.00 · contribution 12.50"});
});
