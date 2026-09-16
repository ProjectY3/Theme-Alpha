import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {runTestPython} from './test-python.mjs';
const require=createRequire(import.meta.url);
const contract=require('../.test-build-byod/lib/byod/local-contract.js');
const presentation=existsSync('.test-build-byod/lib/byod/local-analytics-presentation.js')?require('../.test-build-byod/lib/byod/local-analytics-presentation.js'):{};
const samples=JSON.parse(runTestPython(['-B','-c',`
import sys,json
sys.path.insert(0,'tests')
from test_byod_relative_strength import comparison_data,day
from test_byod_position_activity import dataset
from data.byod.local_view import prepare_entry,project
rows=[(i,100+i) for i in range(1,141)]
cases=[(comparison_data(rows,rows,rows),140,'DEMO_MARKET'),(comparison_data(rows,rows,rows[:2]),141,'DEMO_MARKET'),(comparison_data(rows,rows,local=True),140,None),(dataset([]),1,None),(dataset([0]*70,flat=True),70,None),(dataset([10]*69+[None]),70,None),(dataset([10]*3,local=True),3,None)]
cases.extend([(comparison_data(rows[:4],rows[:4],rows[:4]),4,'DEMO_MARKET'),(comparison_data(rows[:1],rows[:1],rows[:1]),1,'DEMO_MARKET'),(comparison_data(rows,rows,rows[:1]),140,'DEMO_MARKET'),(comparison_data(rows,rows,rows),141,'DEMO_MARKET')])
print(json.dumps([project(prepare_entry('example',d,metadata=None,theme_id='DEMO_THEME',benchmark_id=b,comparison_codes=[]),'000001',day(n)) for d,n,b in cases]))
`],{cwd:'..',encoding:'utf8',timeout:15000,maxBuffer:12*1024*1024}));
const identity=r=>({dataset:r.dataset_id,code:r.subject.code,date:r.as_of,theme:r.theme.id});
test('all actual Python v4 projections decode including full, stale missing, local, empty, zero, null and partial',()=>{
 for(const r of samples)assert.equal(contract.decodeLocalWorkspace(r,identity(r)).analytics.requested_date,r.as_of);
});
test('v1 raises bounded unsupported version, never canonical fallback',()=>{
 const r=structuredClone(samples[0]);r.schema_version='byod-workspace.v1';delete r.analytics;
 assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/UNSUPPORTED_LOCAL_RESPONSE/);
});
test('exact analytics keys identity source dates finite units methods truth counts and references fail closed',()=>{
 const mutations=[r=>r.analytics.private_manifest={},r=>r.analytics.sources.push({...r.analytics.sources[0]}),
 r=>r.analytics.sources[0].source_name='private/path',r=>r.analytics.sources[0].adjustment_vintage='yesterday',
 r=>r.analytics.sources[0].source_updated_at='2026-02-30T00:00:00+00:00',r=>r.analytics.sources[0].dataset_as_of='2020-01-01',
 r=>r.analytics.requested_date='2026-01-01',r=>r.analytics.requested_facts.date='2026-01-01',
 r=>r.analytics.price_date_facts.pop(),r=>r.analytics.price_date_facts.reverse(),
 r=>r.analytics.price_date_facts[0].position.position_60.value=Infinity,
 r=>r.analytics.price_date_facts[0].position.position_60.value=true,
 r=>r.analytics.price_date_facts[0].position.position_60.value=1.1,
 r=>r.analytics.price_date_facts[0].position.position_60.unit='PERCENT',
 r=>r.analytics.price_date_facts[0].position.high_60.method_version='position-activity.v2-prior20',
 r=>r.analytics.price_date_facts[0].position.high_60.quality='REAL',
 r=>r.analytics.price_date_facts[0].position.high_60.source_ref='source-1',
 r=>r.analytics.price_date_facts[0].position.high_60.reasons.push('UNKNOWN_REASON'),
 r=>r.analytics.price_date_facts[0].position.high_60.observed_count=61,
 r=>r.analytics.price_date_facts[0].activity.numeric_count=21,
 r=>r.analytics.price_date_facts[0].activity.selected_amount=null,
 r=>r.analytics.price_date_facts[0].activity.category='LOW',
 r=>r.analytics.price_date_facts[0].relative.theme_id='other',
 r=>r.analytics.price_date_facts[0].relative.base_date='2020-01-01',
 r=>r.analytics.price_date_facts[0].relative.stale=true];
 for(const mutate of mutations){const r=structuredClone(samples[0]);mutate(r);assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/INVALID_LOCAL_RESPONSE/);}
});
test('fact selection exact pin return and invalid inspect never use chart fallback',()=>{
 assert.equal(typeof presentation.selectLocalAnalytics,'function');
 const dto=contract.decodeLocalWorkspace(samples[1],identity(samples[1]));
 const initial=presentation.selectLocalAnalytics(dto,null),first=dto.history[0].date;
 assert.equal(initial.facts.date,dto.as_of);assert.equal(initial.facts.observation_date,null);
 assert.equal(presentation.selectLocalAnalytics(dto,first).facts.date,first);
 assert.equal(presentation.selectLocalAnalytics(dto,'bad').invalidInspect,true);
 assert.equal(presentation.selectLocalAnalytics(dto,'bad').facts.date,dto.as_of);
 assert.equal(presentation.selectLocalAnalytics(dto,null).facts,initial.facts);
});
test('actual supplied facts reject contradictory window prerequisites and comparison bases',()=>{
 const last=r=>r.analytics.price_date_facts.at(-1);
 const available=(f,value)=>Object.assign(f,{available:true,value,quality:'PROTOTYPE'});
 const mutations=[
  [0,r=>last(r).activity.baseline.value=0],
  [0,r=>last(r).position.high_60.window_completeness='PARTIAL'],
  [0,r=>last(r).activity.numeric_count=19],
  [0,r=>{last(r).position.low_60.value=last(r).position.high_60.value;}],
  [0,r=>last(r).relative.pair_status.window_completeness='PARTIAL'],
  [0,r=>last(r).relative.date_basis_version='PAIR_COMMON_V1'],
  [0,r=>{const s=last(r).relative.pair_status;s.available=false;s.quality='NOT_CONNECTED';last(r).relative.base_date=null;}],
  [0,r=>{const s=last(r).relative.benchmark_status;s.available=false;s.quality='NOT_CONNECTED';}],
  [6,r=>{const f=last(r).position.position_60;available(f,.5);f.quality='PARTIAL';}],
  [6,r=>{const f=last(r).position.high_60;available(f,100);f.quality='PARTIAL';}],
  [6,r=>{const f=last(r).activity.baseline;available(f,10);f.quality='PARTIAL';}],
  [4,r=>{available(last(r).activity.ratio,1);last(r).activity.category='NORMAL';}],
  [5,r=>{available(last(r).activity.ratio,1);last(r).activity.category='NORMAL';}],
  [1,r=>last(r).relative.date_basis_version='PAIR_COMMON_V1'],
  [1,r=>{const b=r.analytics.requested_facts.facts;b.position.high_60.window_completeness='COMPLETE';}],
  [7,r=>available(last(r).relative.theme_change_20,.1)],
  [8,r=>{const b=last(r);Object.assign(b.relative.pair_status,{available:true,quality:'PROTOTYPE'});b.relative.base_date=b.relative.pair_status.start_date;}],
  [9,r=>{Object.assign(last(r).relative.benchmark_status,{available:true,quality:'PROTOTYPE'});}],
  [0,r=>{const b=r.analytics.price_date_facts[0];available(b.relative.theme_change_20,.1);b.relative.theme_change_20.observed_count=20;b.relative.theme_change_20.window_completeness='PARTIAL';}],
 ];
 assert.equal(last(contract.decodeLocalWorkspace(samples[5],identity(samples[5]))).activity.baseline.available,true);
 assert.equal(last(samples[5]).activity.selected_amount,null);
 for(const [index,mutate] of mutations){const r=structuredClone(samples[index]);const before=JSON.stringify(r);mutate(r);assert.notEqual(JSON.stringify(r),before,'mutation must change its witness');assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/INVALID_LOCAL_RESPONSE/);}
});
test('local dock binds existing owner with median and index points without canonical formula edits',()=>{
 const component=readFileSync('src/components/byod/local-stock-workspace.tsx','utf8');
 const dock=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8');
 assert.match(component,/<SecondaryIntelligence/);assert.match(component,/inspectionDate=\{selected\.facts\.date\}/);
 assert.match(dock,/20-observation median/);assert.match(dock,/index points/);assert.match(dock,/localFactInterpretation/);assert.doesNotMatch(dock,/D9_DEFERRED/);
});
test('finite extreme fractional display does not overflow to Infinity and retains zero',()=>{
 assert.doesNotMatch(presentation.localFactValue({value:1e308,unit:'FRACTION'}),/Infinity/);
 assert.equal(presentation.localFactValue({value:0,unit:'FRACTION'}),'0.00%');
 assert.equal(presentation.localFactValue({value:.5,unit:'FRACTION_OF_RANGE'}),'50.00%');
});
test('empty local chart explicitly resolves existing coordinator as unavailable for visible dock',()=>{
 const component=readFileSync('src/components/byod/local-stock-workspace.tsx','utf8');
 assert.match(component,/resolveChartError\(\)/);
 assert.match(component,/<LocalUnavailablePrice/);
});
