import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import {runTestPython} from './test-python.mjs';
const require=createRequire(import.meta.url);
const contract=existsSync('.test-build-byod/lib/byod/local-contract.js')?require('../.test-build-byod/lib/byod/local-contract.js'):{};
const presentation=require('../.test-build-byod/lib/byod/local-presentation.js');
const expected={dataset:'example',code:'000001',date:'2026-01-02',theme:'X'};
const analyticsSamples=JSON.parse(runTestPython(['-B','-c',`
import sys,json
sys.path.insert(0,'tests')
from test_byod_adapters import manifest,row
from data.byod.models import SourceReceipt
from data.byod.validation import normalize_rows
from data.byod.local_relative import project_workspace_analytics
result={}
for kind in ('LOCAL_BYOD','SYNTHETIC'):
 m=manifest(as_of='2026-01-02',source_id='invented',source_name='Invented local test',source_kind=kind,local_use_attested=kind=='LOCAL_BYOD',amount_unit='CNY',volume_unit='SHARES',turnover_unit='PERCENT',entities=[dict(code='000001',name='Invented stock',kind='STOCK'),dict(code='X',name='Invented theme',kind='RESEARCH_THEME')])
 d=normalize_rows([row(date='2026-01-01',open='10',high='12',low='9',close='11',volume='0',amount='',turnover_rate='2')],m,'csv.v1',SourceReceipt(0,0,0,0,'0'*64))
 a,p=project_workspace_analytics(d,'000001','X','2026-01-02')
 result[kind]=dict(analytics=a,relative_plot=p)
print(json.dumps(result))
`],{cwd:'..',encoding:'utf8',timeout:10000}));
function sample(){
 const point={date:'2026-01-01',open:10,high:12,low:9,close:11,volume:0,amount:null,turnover_rate:2};
 return {schema_version:'byod-workspace.v5',...structuredClone(analyticsSamples.LOCAL_BYOD),dataset_id:'example',revision:'a'.repeat(64),subject:{code:'000001',name:'Invented stock'},theme:{id:'X',name:'Invented theme'},benchmark_id:null,requested_as_of:expected.date,as_of:expected.date,
 source:{source_id:'invented',source_name:'Invented local test',source_kind:'LOCAL_BYOD',quality:'NOT_CONNECTED',reasons:['MISSING_OBSERVATION']},units:{price:'CNY',amount:'CNY',volume:'SHARES',turnover_rate:'PERCENT'},
 observation_range:{start_date:point.date,end_date:point.date,displayed_count:1},history:[point],snapshot:{available:false,observation_date:null,open:null,high:null,low:null,close:null,volume:null,amount:null,turnover_rate:null,quality:'NOT_CONNECTED',reasons:['MISSING_OBSERVATION']},last_observed_date:point.date,
 known_symbols:[{code:'000001',name:'Invented stock',source_name:'Invented local test'}],
 graph:{center_id:'stock:000001',nodes:[{id:'stock:000001',entity_id:'000001',type:'STOCK',name:'Invented stock',selected:true},{id:'theme:X',entity_id:'X',type:'RESEARCH_THEME',name:'Invented theme',selected:false}],
 edges:[{source:'stock:000001',target:'theme:X',type:'RESEARCH_MEMBERSHIP',quality:'PARTIAL',provenance:{stock_code:'000001',theme_id:'X',effective_from:point.date,effective_to:null,source_date:point.date,source_id:'members',source_ref:'invented-reference',membership_basis:'CONFIGURED_RESEARCH_THEME',specificity:'LOW'},source_provenance:{source_id:'members',source_name:'Invented membership test',source_kind:'LOCAL_BYOD'}}],considered_count:0,displayed_count:0,truncated:false,scope:'LOCAL_CONFIGURED_COMPARISON_SET',reasons:[]},factor_details:[],deferred_stages:[]};
}
test('atomic decoder rejects unknown schema/nonfinite/private fields rather than filtering',()=>{
 assert.equal(typeof contract.decodeLocalWorkspace,'function');
 for(const raw of [{schema_version:'other'},{schema_version:'byod-workspace.v1',history:[{close:Infinity}]},{manifest:{path:'private'}}])assert.throws(()=>contract.decodeLocalWorkspace(raw,{dataset:'x',code:'000001',date:'2026-01-01',theme:'X'}));
});

test('missing snapshot does not erase available dated history or sourced membership',()=>{
 const dto=contract.decodeLocalWorkspace(sample(),expected),graph=presentation.localGraphPresentation(dto),view=presentation.localPriceView(dto);
 assert.equal(dto.snapshot.quality,'NOT_CONNECTED');assert.equal(graph.capability,'PARTIAL');assert.equal(graph.edges.length,1);assert.equal(graph.edges[0].value,undefined);
 assert.equal(view.points[0].date,'2026-01-01');assert.equal(view.points[0].turnover,2);assert.equal(view.points[0].volume,0);assert.equal(view.points[0].amount,null);assert.equal(view.points[0].changePct,null);assert.deepEqual(view.rawAudit,[]);
 assert.ok(Object.isFrozen(dto.history[0]));assert.equal(dto.subject.code,'000001');
});

test('synthetic membership truth survives a local price source; empty means unavailable',()=>{
 const raw=sample();raw.graph.edges[0].quality='PROTOTYPE';raw.graph.edges[0].source_provenance.source_kind='SYNTHETIC';
 assert.equal(presentation.localGraphPresentation(contract.decodeLocalWorkspace(raw,expected)).capability,'PROTOTYPE');
 raw.graph.edges=[];raw.graph.nodes.length=1;
 assert.equal(presentation.localGraphPresentation(contract.decodeLocalWorkspace(raw,expected)).capability,'NOT_CONNECTED');
});

test('malformed consumed history, provenance, graph and identity fail atomically',()=>{
 const mutations=[r=>r.history[0].close=NaN,r=>r.history[0].close='11',r=>r.history[0].volume=true,r=>r.history[0].high=5,r=>r.history[0].date='2026-02-30',r=>r.history.push({...r.history[0]}),r=>r.history[0].date='2027-01-01',r=>r.units.turnover_rate='FRACTION',r=>r.graph.nodes.push({...r.graph.nodes[0]}),r=>r.graph.edges[0].target='theme:missing',r=>r.graph.edges[0].coefficient=0,r=>r.graph.edges[0].provenance.source_date='2027-01-01',r=>r.graph.edges[0].source_provenance.source_kind='SYNTHETIC',r=>r.graph.displayed_count=9,r=>r.subject.code='1',r=>r.theme.id='other',r=>r.revision='bad',r=>r.private_path='private',r=>r.known_symbols.push({...r.known_symbols[0]}),r=>r.history=Array(121).fill(r.history[0])];
 for(const mutate of mutations){const raw=sample();mutate(raw);assert.throws(()=>contract.decodeLocalWorkspace(raw,expected),/INVALID_LOCAL_RESPONSE/);}
});

function factorSample(){
 const r=sample();r.source.source_kind='SYNTHETIC';Object.assign(r,structuredClone(analyticsSamples.SYNTHETIC));r.graph.edges[0].quality='PROTOTYPE';
 r.known_symbols.push({code:'000002',name:'Invented two',source_name:'Invented local test'});
 const f=(name,budget,value,count,required,target,method)=>({name,budget,value,correlation:null,available:value!==null,quality:value===null?'NOT_CONNECTED':'PROTOTYPE',window_completeness:count===0?'EMPTY':count===target?'COMPLETE':'PARTIAL',sample_count:count,required_count:required,target_count:target,start_date:count?'2026-01-01':null,end_date:count?'2026-01-02':null,reasons:[],method_version:method,unit:'FRACTION',pair_identities:Array.from({length:count},()=>['2026-01-01','2026-01-02'])});
 const factors={A:f('A',35,.5,2,2,2,'theme-membership-jaccard.v1'),B:f('B',30,.5,40,40,60,'matched-observed-interval-return-correlation.v1'),C:f('C',20,null,0,40,60,'matched-prior20-amount-activity-correlation.v2'),D:f('D',15,null,0,1,1,'business-rule-unavailable.v1')};
 factors.A.pair_identities=[['2026-01-01'],['2026-01-01']];factors.A.end_date='2026-01-01';
 const dateAt=i=>new Date(Date.UTC(2026,0,2)-i*86400000).toISOString().slice(0,10);
 factors.B.pair_identities=Array.from({length:40},(_,i)=>[dateAt(40-i),dateAt(39-i)]);factors.B.start_date=dateAt(40);factors.B.correlation=.5;
 r.factor_details=[{id:'000001:000002',stock_a:'000001',stock_b:'000002',as_of:expected.date,method_version:'relationship-factors.v2-prior20',quality:'PROTOTYPE',reasons:[],raw_weighted:.325,coverage_percent:65,coverage_fraction:.65,normalized_score:.5,contributions:Object.values(factors).map(f=>({name:f.name,budget:f.budget,raw:f.available?f.value*f.budget/100:0,normalized:f.available?f.value*f.budget/65:null})),factors,memberships_a:[r.graph.edges[0].provenance],memberships_b:[{...r.graph.edges[0].provenance,stock_code:'000002'}],sources:[r.graph.edges[0].source_provenance],calendar_provided:false,calendar_verified:false}];
 return r;
}
test('factor source truth and frozen method/count contracts cannot be promoted or replaced',()=>{
 const raw=factorSample();contract.decodeLocalWorkspace(raw,expected);
 for(const mutate of [r=>r.factor_details[0].factors.B.quality='REAL',r=>r.factor_details[0].quality='REAL',r=>{r.factor_details[0].factors.B.target_count=999;r.factor_details[0].factors.B.method_version='unapproved-method.v99';}]){
  const altered=structuredClone(raw);mutate(altered);assert.throws(()=>contract.decodeLocalWorkspace(altered,expected),/INVALID_LOCAL_RESPONSE/);
 }
});

test('LOCAL v5 rejects prior aggregate and Factor C methods without accepting both versions',()=>{
 const raw=factorSample();contract.decodeLocalWorkspace(raw,expected);
 for(const mutate of [r=>r.factor_details[0].method_version='relationship-factors.v1',r=>r.factor_details[0].factors.C.method_version='matched-amount-median20-activity-correlation.v1']){
  const altered=structuredClone(raw);mutate(altered);assert.throws(()=>contract.decodeLocalWorkspace(altered,expected),/INVALID_LOCAL_RESPONSE/);
 }
});

test('synthetic memberships keep A and aggregate prototype with locally declared price',()=>{
 const raw=factorSample();raw.source.source_kind='LOCAL_BYOD';Object.assign(raw,structuredClone(analyticsSamples.LOCAL_BYOD));raw.factor_details[0].sources[0].source_kind='SYNTHETIC';raw.graph.edges[0].source_provenance.source_kind='SYNTHETIC';raw.factor_details[0].factors.B.quality='PARTIAL';
 assert.equal(contract.decodeLocalWorkspace(raw,expected).factor_details[0].quality,'PROTOTYPE');
 raw.factor_details[0].factors.A.quality='PARTIAL';assert.throws(()=>contract.decodeLocalWorkspace(raw,expected),/INVALID_LOCAL_RESPONSE/);
});

test('factor dates, correlation, contribution and membership owner integrity are atomic',()=>{
 const raw=factorSample();contract.decodeLocalWorkspace(raw,expected);
 for(const mutate of [r=>r.factor_details[0].factors.B.pair_identities.fill(['2026-01-01','2026-01-02']),r=>r.factor_details[0].factors.B.start_date='2099-01-01',r=>r.factor_details[0].factors.B.correlation=null,r=>r.factor_details[0].contributions[0].raw=.99,r=>r.factor_details[0].contributions[3].raw=.15,r=>r.factor_details[0].memberships_a.forEach(m=>m.stock_code='000002')]){
  const altered=structuredClone(raw);mutate(altered);assert.throws(()=>contract.decodeLocalWorkspace(altered,expected),/INVALID_LOCAL_RESPONSE/);
 }
});

test('membership truth is exact for configured, documented and synthetic provenance',()=>{
 for(const [basis,specificity,kind,truth] of [['CONFIGURED_RESEARCH_THEME','LOW','LOCAL_BYOD','PARTIAL'],['SOURCE_DOCUMENTED_RESEARCH_THEME','UNASSESSED','LOCAL_BYOD','REAL'],['CONFIGURED_RESEARCH_THEME','LOW','SYNTHETIC','PROTOTYPE']]){
  const r=sample(),edge=r.graph.edges[0];Object.assign(edge.provenance,{membership_basis:basis,specificity});edge.source_provenance.source_kind=kind;edge.quality=truth;
  assert.equal(contract.decodeLocalWorkspace(r,expected).graph.edges[0].quality,truth);
  for(const wrong of ['REAL','PARTIAL','PROTOTYPE','NOT_CONNECTED'].filter(q=>q!==truth)){edge.quality=wrong;assert.throws(()=>contract.decodeLocalWorkspace(r,expected),/INVALID_LOCAL_RESPONSE/);}
 }
});
