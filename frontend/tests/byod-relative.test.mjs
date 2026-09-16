import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runTestPython} from './test-python.mjs';
import {existsSync,readFileSync} from 'node:fs';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const contract=require('../.test-build-byod/lib/byod/local-contract.js');
const presentation=existsSync('.test-build-byod/lib/byod/local-relative-presentation.js')?require('../.test-build-byod/lib/byod/local-relative-presentation.js'):{};
const inspection=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(readFileSync('src/lib/research-dashboard/secondary-inspection.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText).toString('base64'));
const samples=JSON.parse(runTestPython(['-B','-c',`
import sys,json
sys.path.insert(0,'tests')
from test_byod_relative_strength import comparison_data,day
from data.byod.local_view import prepare_entry,project
rows=[(i,100+i*i/100) for i in range(1,301)]
theme=[(i,100+i) for i in range(1,301)]
cases=[(rows,theme,theme,300),(rows,theme,theme[60:120],301),(rows,theme,(),300),(rows,theme,theme[:1],301),([],[],(),1),([(1,1e308),(2,5e-324)],[(1,1e308),(2,5e-324)],(),2),([(1,5e-324),(2,1e308)],[(1,100),(2,100)],(),2)]
print(json.dumps([project(prepare_entry('example',comparison_data(s,t,b),metadata=None,comparison_codes=[],theme_id='DEMO_THEME',benchmark_id='DEMO_MARKET' if b else None),'000001',day(n)) for s,t,b,n in cases]))
`],{cwd:'..',encoding:'utf8',timeout:15000,maxBuffer:15*1024*1024}));
const identity=r=>({dataset:r.dataset_id,code:r.subject.code,date:r.as_of,theme:r.theme.id});
test('actual v4 fixed points extras zero underflow and numeric unavailable decode',()=>{
 for(const r of samples)assert.equal(contract.decodeLocalWorkspace(r,identity(r)).relative_plot.schema_version,'relative-plot.v1');
 assert.equal(samples[1].relative_plot.extra_date_facts.length,60);
 assert.equal(samples[5].relative_plot.points.at(-1).stock_rebased,0);
});
test('v1 v2 and v3 reject visibly',()=>{
 for(const version of ['byod-workspace.v1','byod-workspace.v2','byod-workspace.v3']){
  const r=structuredClone(samples[0]);r.schema_version=version;
  assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/UNSUPPORTED_LOCAL_RESPONSE/);
 }
});
test('fixed plot and extras validate atomically without filtering',()=>{
 const mutations=[r=>r.relative_plot.points.reverse(),r=>r.relative_plot.points.push({...r.relative_plot.points[0]}),
  r=>r.relative_plot.points[0].date='2027-01-01',r=>r.relative_plot.points[0].stock_rebased=-1,
  r=>r.relative_plot.points[1].stock_rebased=Infinity,r=>r.relative_plot.points[0].stock_rebased=99,
  r=>r.relative_plot.points[0].benchmark_rebased=null,r=>r.relative_plot.source_ref='source-1',
  r=>r.relative_plot.pair_status.available=false,r=>r.relative_plot.date_basis_version='PAIR_COMMON_V1',
  r=>r.relative_plot.base_date=null,r=>r.relative_plot.benchmark.name='private/path',
  r=>r.relative_plot.extra_date_facts.push(r.analytics.price_date_facts[0]),r=>r.relative_plot.private_manifest={}];
 for(const mutate of mutations){const r=structuredClone(samples[0]);mutate(r);assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/INVALID_LOCAL_RESPONSE/);}
 for(const mutate of [r=>r.relative_plot.extra_date_facts.pop(),r=>r.relative_plot.extra_date_facts.reverse(),r=>r.relative_plot.extra_date_facts[0].activity.numeric_count=19]){
  const r=structuredClone(samples[1]);mutate(r);assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/INVALID_LOCAL_RESPONSE/);
 }
});
test('local selection identity and fixed gap never borrow rolling facts',()=>{
 assert.equal(typeof presentation.localRelativeView,'function');
 const dto=contract.decodeLocalWorkspace(samples[0],identity(samples[0])),view=presentation.localRelativeView(dto);
 const first=view.points[0],selected=presentation.selectLocalRelative(view,{key:view.identity,date:first.date});
 assert.equal(selected.point.stock_theme_gap,first.stock_theme_gap);
 assert.notEqual(selected.point.stock_theme_gap,selected.facts.relative.current_theme_gap.value);
 assert.equal(presentation.selectLocalRelative(view,null).point.date,view.points.at(-1).date);
 assert.equal(presentation.localRelativeView({...dto,revision:'f'.repeat(64)}).identity===view.identity,false);
 assert.equal(presentation.selectLocalRelative(view,{key:'other',date:first.date}).point.date,view.points.at(-1).date);
});
test('local triple badge collision and finite scaling preserve true coordinates',()=>{
 assert.equal(typeof inspection.localInspectionBadges,'function');
 assert.equal(typeof presentation.localRelativeScale,'function');
 for(const ys of [[116,116,116],[324,324,324],[150,151,152],[290,150,151]]){
  const badges=inspection.localInspectionBadges(ys,116,324);
  assert.deepEqual(badges.map(b=>b.trueY),ys);
  const sorted=badges.map(b=>b.badgeY).sort((a,b)=>a-b);
  assert.ok(sorted[0]>=128&&sorted.at(-1)<=312&&sorted[1]-sorted[0]>=28&&sorted[2]-sorted[1]>=28);
 }
 const scale=presentation.localRelativeScale([0,1.79e308],116,324);
 for(const value of [0,100,1e308,1.79e308])assert.ok(Number.isFinite(scale.y(value)));
});
test('existing renderer binds local triple series and exact supplied dock facts',()=>{
 const s=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8');
 const workspace=readFileSync('src/components/byod/local-stock-workspace.tsx','utf8');
 assert.match(workspace,/<SecondaryRelative mode="LOCAL"/);
 assert.match(s,/data-inspection-horizontal="benchmark"/);
 assert.match(s,/data-inspection-value-badge="benchmark"/);
 assert.match(s,/localRelativeScale/);
 assert.match(s,/selectLocalRelative/);
});
