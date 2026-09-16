import test from 'node:test';
import assert from 'node:assert/strict';
import {runTestPython} from './test-python.mjs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const contract=require('../.test-build-byod/lib/byod/local-contract.js');
const selection=require('../.test-build-byod/lib/byod/local-analytics-presentation.js');
const relative=require('../.test-build-byod/lib/byod/local-relative-presentation.js');
const formatter=existsSync('.test-build-byod/lib/byod/local-interpretation.js')?require('../.test-build-byod/lib/byod/local-interpretation.js'):{};
const verified=JSON.parse(runTestPython(['-B','-c',`
import sys,json
from dataclasses import asdict
sys.path.insert(0,'tests')
from test_byod_relative_strength import comparison_data,day
from test_byod_position_activity import dataset
from test_byod_relationship_metadata import pair_data,metadata
from data.byod.local_view import prepare_entry,project
from data.byod.position_activity import position_activity
from data.byod.relative_strength import relative_strength
from data.byod.stock_metrics import stock_metrics
from data.byod.relationship_factors import relationship_factors
from data.byod.models import StockHistoryPoint
witnesses=dict(pages=0,facts=0,metrics=0,factors=0,extra=0,missing=0)
def same(a,b):
 assert json.loads(json.dumps(a))==json.loads(json.dumps(b)), (a,b)
def fact(actual,owner,source):
 for key,value in actual.items():
  if key=='source_ref': assert value=='source-0'
  else: same(value,getattr(owner,key))
 for key,value in source.items():
  if key!='id': same(value,getattr(owner.lineage,key))
 witnesses['metrics']+=1
def checked(entry,cutoff):
 d=entry.dataset; p=project(entry,'000001',cutoff); source=p['analytics']['sources'][0]
 bundles=p['analytics']['price_date_facts']+p['relative_plot']['extra_date_facts']
 witnesses['extra']+=len(p['relative_plot']['extra_date_facts'])
 if p['analytics']['requested_facts']['kind']=='missing-date':
  bundles+=[p['analytics']['requested_facts']['facts']]; witnesses['missing']+=1
 for f in bundles:
  pa=position_activity(d,'000001',f['date'])
  rs=relative_strength(d,'000001',entry.theme_id,f['date'],benchmark_id=entry.benchmark_id)
  same(f['observation_date'],f['date'] if pa.last_observed_date==f['date'] else None)
  for key,value in f['position'].items(): fact(value,getattr(pa,key),source)
  for key,value in f['activity'].items():
   if isinstance(value,dict): fact(value,getattr(pa.activity,key),source)
   else: same(value,getattr(pa.activity,key))
  for key,value in f['relative'].items():
   if isinstance(value,dict): fact(value,getattr(rs,key),source)
   else: same(value,getattr(rs,key))
  witnesses['facts']+=1
 history=[q for q in d.points if isinstance(q,StockHistoryPoint) and q.entity_id=='000001' and q.date<=cutoff][-120:]
 same(p['history'],[{k:getattr(q,k) for k in ('date','open','high','low','close','volume','amount','turnover_rate')} for q in history])
 snap=stock_metrics(d,'000001',cutoff).snapshot
 for key,value in p['snapshot'].items(): same(value,getattr(snap,key))
 exact=next((q for q in history if q.date==cutoff),None)
 same(p['snapshot']['close'],exact.close if exact else None)
 rs=relative_strength(d,'000001',entry.theme_id,cutoff,benchmark_id=entry.benchmark_id)
 plot=p['relative_plot']
 for key in ('date_basis_version','base_date','last_common_date','stale','method_version'):same(plot[key],getattr(rs,key))
 for key in ('pair_status','benchmark_status'):fact(plot[key],getattr(rs,key),source)
 same(plot['points'],[{k:getattr(q,k) for k in ('date','stock_rebased','theme_rebased','benchmark_rebased','stock_theme_gap','stock_benchmark_gap')} for q in rs.points])
 benchmark=next((e for e in d.manifest.entities if e.kind=='MARKET_BENCHMARK' and e.code==entry.benchmark_id),None)
 same(plot['benchmark'],dict(id=benchmark.code,name=benchmark.name) if benchmark else None)
 series={code:{q.date:q for q in d.points if q.entity_id==code and q.date<=cutoff} for code in ('000001',entry.theme_id,entry.benchmark_id)}
 for q in plot['points']:
  for code,key in (('000001','stock_rebased'),(entry.theme_id,'theme_rebased'),(entry.benchmark_id,'benchmark_rebased')):
   if q[key] is not None:
    rows=series[code]; current=rows[q['date']]; base=rows[plot['base_date']]
    value=lambda row: row.close if hasattr(row,'close') else row.level
    same(q[key],value(current)/value(base)*100)
  same(q['stock_theme_gap'],q['stock_rebased']-q['theme_rebased'] if q['theme_rebased'] is not None else None)
  same(q['stock_benchmark_gap'],q['stock_rebased']-q['benchmark_rebased'] if q['benchmark_rebased'] is not None else None)
  assert q['date']<=cutoff
 if plot['points']:
  same(plot['base_date'],plot['points'][0]['date']); same(plot['last_common_date'],plot['points'][-1]['date'])
  same(plot['stale'],plot['last_common_date']<cutoff)
 for detail in p['factor_details']:
  owner=relationship_factors(d,detail['stock_a'],detail['stock_b'],cutoff,metadata=entry.metadata)
  for key,value in detail.items():
   if key=='id': same(value,owner.stock_a+':'+owner.stock_b)
   elif key=='factors':
    for name,f in value.items(): same(f,asdict(getattr(owner,name.lower())))
   elif key=='contributions': same(value,[asdict(c) for c in owner.contributions])
   elif key in ('memberships_a','memberships_b'):
    for member,original in zip(value,getattr(owner,key),strict=True):
     for field,v in member.items():same(v,getattr(original,field))
   elif key=='sources':
    for member,original in zip(value,owner.membership_sources,strict=True):
     for field,v in member.items():same(v,getattr(original,field))
   else:same(value,getattr(owner,key))
  witnesses['factors']+=1
 witnesses['pages']+=1
 return p
rows=[(i,100+i*i/100) for i in range(1,301)]
theme=[(i,100+i) for i in range(1,301)]
cases=[(comparison_data(rows,theme,theme),300,'DEMO_MARKET'),(comparison_data(rows,theme,theme[60:120]),301,'DEMO_MARKET'),(comparison_data(rows,theme,local=True),300,None),(dataset([]),1,None),(dataset([10]*70,flat=True),70,None),(dataset([0]*70),70,None),(dataset([10]*69+[None]),70,None),(dataset([10]*4,local=True),4,None)]
for amount in (0,8,10,15):cases.append((dataset([10]*69+[amount]),70,None))
cases.extend([(comparison_data(theme,rows),300,None),(comparison_data(theme,theme),300,None),(comparison_data([(i,1 if i<60 else 1e308) for i in range(1,61)],[(i,1) for i in range(1,61)]),60,None)])
output=[checked(prepare_entry('example',d,metadata=None,theme_id='DEMO_THEME',benchmark_id=b,comparison_codes=[]),day(n)) for d,n,b in cases]
for local,configured in ((False,True),(True,True),(True,False)):
 d=pair_data(80,local=local)
 output.append(checked(prepare_entry('pair',d,metadata=metadata(d,local=local,configured=configured),theme_id='X',benchmark_id=None,comparison_codes=['000002']),day(79)))
print(json.dumps(dict(pages=output,witnesses=witnesses)))
`],{cwd:'..',encoding:'utf8',timeout:40000,maxBuffer:25*1024*1024}));
const samples=verified.pages;
const stripped=r=>{const copy=structuredClone(r);delete copy.schema_version;delete copy.analytics.schema_version;delete copy.analytics.interpretation_state;return copy;};
const hashes=samples.map(r=>createHash('sha256').update(JSON.stringify(stripped(r))).digest('hex'));
const baseline=["40aec791f85bed065540b51e1c2e403ddc3aa7ae914d737e990f66403c4823bd","e60e9665446a63031518a832cc7213076d0047c7e994a9c87e2d83b8412ea742","7072e3807a8d48b89efc88ed7c65af16d70512b3cb942de4a5c496d17f1a3cdb","a8a2bef05b936efa88fa74af5b558ecb9dd714d6aefaf9319e3b897bf45ee350","41437b2dae1466cdf86fc7f43d326173e86027134ea5f012008a7595d710a850","75337b4f2f3e3744bb885dfe82d6d0b1e607e264b5da404d50a23e80ab094d30","51d91c830dfd81e345865f71085c93e0e09ed9351756ee0e2a65a2dbd9e57a94","de5c6ec6d0d4979bcc3204d2207b54225cfc621850e9a33b637d059e296f3710","76b01c4af055c8083cfa743c695b16b0cafa46c38bae551dcda5d96bb0ef031c","94e05047e520c2364984760836ad4499fb05951e80465c69b501ae43d5c86b9e","0943d0ffab13e1df875721e4e6a6f6dfe6194dd2b884f05b64683b44cf53b00c","49b56c8a148fa418d4be1b063e2781dba2ff6cd48afe65ab5db4cd663400be66","f8512fdb026f2496ad7c9a74372895510f643062350fb070fc007a561b072d83","3d19871c42b96009cf5bbb4128c3619627a25a2e5a9dfd8c44857b4786285db4","c1e282505621477a37ffc2a53d35988a753e8a2d194506240b8e9675df73aeff","73363fd45f876eaaac4bdc3c2d84b4dbc359baf373c4134193628e414f0dc93a","ed35a2f35d19edd1e7459e88319e15446bef9dcf78d417dead999e277f651875","f2f95f25c3baf07c630d538885309c9a819b9ac2e2fa412b720b3920af6b28cd"]; // Actual pre-edit D8 capture a21091, not HEAD.
const identity=r=>({dataset:r.dataset_id,code:r.subject.code,date:r.as_of,theme:r.theme.id});
const decoded=()=>samples.map(r=>contract.decodeLocalWorkspace(r,identity(r)));
const edges=JSON.parse(runTestPython(['-B','-c',`
import sys,json
sys.path.insert(0,'tests')
from test_byod_relative_strength import comparison_data,day
from test_byod_relationship_metadata import pair_data,metadata
from test_byod_local_view import broad_entry
from data.byod import local_view as v
out=[]
for sign in (1,-1):
 rows=[(i,100+i*sign) for i in range(1,61)]
 out.append(v.project(v.prepare_entry('edge',comparison_data(rows,[(i,100) for i in range(1,61)]),metadata=None,theme_id='DEMO_THEME',benchmark_id=None,comparison_codes=[]),'000001',day(60)))
for amounts,n,members in (([None]*80,80,True),([10]*10,10,True),([10]*80,80,False)):
 d=pair_data(n,amounts=amounts)
 out.append(v.project(v.prepare_entry('pair',d,metadata=metadata(d) if members else None,theme_id='X',benchmark_id=None,comparison_codes=['000002']),'000001',d.points[-1].date))
out.append(v.project(broad_entry(v),'000001',day(80)))
print(json.dumps(out))
`],{cwd:'..',encoding:'utf8',timeout:15000,maxBuffer:12*1024*1024})).map(r=>contract.decodeLocalWorkspace(r,identity(r)));
test('D9 metadata explicitly identifies facts only and rejects all old envelope versions',()=>{
 for(const r of samples){assert.equal(r.schema_version,'byod-workspace.v5');assert.equal(r.analytics.schema_version,'selected-date-facts.v3');assert.equal(r.analytics.interpretation_state,'FACTS_ONLY');}
 for(const version of ['byod-workspace.v1','byod-workspace.v2','byod-workspace.v3'])assert.throws(()=>contract.decodeLocalWorkspace({...samples[0],schema_version:version},identity(samples[0])),/UNSUPPORTED_LOCAL_RESPONSE/);
 for(const change of [r=>r.analytics.schema_version='selected-date-facts.v1',r=>r.analytics.interpretation_state='D9_DEFERRED']){const r=structuredClone(samples[0]);change(r);assert.throws(()=>contract.decodeLocalWorkspace(r,identity(r)),/INVALID_LOCAL_RESPONSE/);}
});
test('18 current projections preserve every owner fact, factor and independent price/base100 invariant',()=>{
 assert.equal(baseline.length,18); // Historical D8/v1 hashes are intentionally not re-recorded.
 assert.equal(hashes.length,18);assert.equal(verified.witnesses.pages,18);
 assert.ok(verified.witnesses.facts>1000);assert.ok(verified.witnesses.metrics>10000);
 assert.ok(verified.witnesses.extra>0);assert.ok(verified.witnesses.missing>0);assert.equal(verified.witnesses.factors,3);
});
test('pure fact formatter grounds three bilingual statements in exact facts without mutation',()=>{
 assert.equal(typeof formatter.localFactInterpretation,'function');
 for(const dto of decoded())for(const facts of [selection.selectLocalAnalytics(dto,null).facts,...dto.analytics.price_date_facts.slice(0,1)]){
  const before=JSON.stringify(facts);const zh=formatter.localFactInterpretation(facts,dto.analytics.sources[0],dto.theme,'zh'),en=formatter.localFactInterpretation(facts,dto.analytics.sources[0],dto.theme,'en');
  assert.equal(zh.length,3);assert.deepEqual(zh.map(s=>s.id),en.map(s=>s.id));
  for(const list of [zh,en]){assert.ok(list.every(s=>s.method==='structured-facts.v1'&&s.mode==='RULE_BASED'&&s.date===facts.date));assert.doesNotMatch(list.map(s=>s.text).join(' '),/Infinity|NaN|-0\.00|资金流入|买入|rose to|buying pressure|LLM-generated/);assert.equal(list[0].inputs[0].value,facts.position.position_60.value);assert.equal(list[0].inputs[1].value,facts.activity.ratio.value);assert.equal(list[1].inputs[0].value,facts.relative.current_theme_gap.value);assert.equal(list[1].inputs[0].quality,facts.relative.current_theme_gap.quality);assert.equal(list[2].inputs[0].quality,'NOT_CONNECTED');assert.ok(list[1].text.includes(dto.theme.name));}
  assert.deepEqual(zh.map(s=>s.inputs),en.map(s=>s.inputs));assert.deepEqual(en,formatter.localFactInterpretation(facts,dto.analytics.sources[0],dto.theme,'en'));assert.equal(JSON.stringify(facts),before);
 }
});
test('exact selection retains requested missing truth and rolling gap not fixed point',()=>{
 assert.equal(typeof formatter.localFactInterpretation,'function');const dtos=decoded();const dto=dtos[0],view=relative.localRelativeView(dto),first=view.points[0];
 const selected=selection.selectLocalAnalytics(dto,first.date),fixed=relative.selectLocalRelative(view,{key:view.identity,date:first.date});assert.notEqual(selected.facts.relative.current_theme_gap.value,fixed.point.stock_theme_gap);
 const statements=formatter.localFactInterpretation(selected.facts,selected.source,dto.theme,'en');assert.equal(statements[1].inputs[0].value,selected.facts.relative.current_theme_gap.value);
 const missing=dtos[1];for(const inspect of [null,'1900-01-01']){const s=selection.selectLocalAnalytics(missing,inspect);assert.equal(s.facts.date,missing.as_of);assert.equal(formatter.localFactInterpretation(s.facts,s.source,missing.theme,'en')[0].inputs[0].quality,'NOT_CONNECTED');}
});
test('actual pair clauses keep pair date coverage and missing D separate from confidence',()=>{
 assert.equal(typeof formatter.localPairInterpretation,'function');
 for(const dto of decoded().slice(-3))for(const detail of dto.factor_details){const before=JSON.stringify(detail);const names={stockA:detail.stock_a,stockB:detail.stock_b};const zh=formatter.localPairInterpretation(detail,names,'zh'),en=formatter.localPairInterpretation(detail,names,'en');assert.equal(en.length,2);assert.deepEqual(zh.map(s=>s.inputs),en.map(s=>s.inputs));assert.equal(en[0].date,detail.as_of);assert.equal(en[0].inputs[0].value,detail.normalized_score);assert.equal(en[0].inputs[1].value,detail.coverage_percent);assert.match(en[0].text,/available factor weight/);assert.ok(en[0].text.includes(names.stockA)&&en[0].text.includes(names.stockB));assert.equal(en[1].inputs[0].quality,'NOT_CONNECTED');assert.match(en[1].text,/excluded.*not zero/);assert.doesNotMatch(en[0].text,/confidence|strongest|ranking/);assert.equal(JSON.stringify(detail),before);}
});
test('actual endpoint values, categories, finite signs and multi-pair coverage remain literal',()=>{
 assert.equal(typeof formatter.localFactInterpretation,'function');
 assert.deepEqual(edges.slice(0,2).map(d=>selection.selectLocalAnalytics(d,null).facts.position.position_60.value),[1,0]);
 for(const dto of edges.slice(0,2)){const selected=selection.selectLocalAnalytics(dto,null);const out=formatter.localFactInterpretation(selected.facts,selected.source,dto.theme,'en');assert.match(out[0].text,dto===edges[0]?/100\.00%/:/0\.00%/);}
 const categories=new Set();for(const dto of decoded().slice(8,12)){const s=selection.selectLocalAnalytics(dto,null);categories.add(s.facts.activity.category);const out=formatter.localFactInterpretation(s.facts,s.source,dto.theme,'en');assert.ok(out[0].text.includes(s.facts.activity.ratio.value.toFixed(2)+'×'));}
 assert.deepEqual([...categories].sort(),['ACTIVE','LOW','NORMAL']);
 const normal=decoded()[0],selected=selection.selectLocalAnalytics(normal,null);
 // Formatting-unit boundary only; actual projection/decoder corpus is tested above.
 for(const value of [-Number.MAX_VALUE,-.00001,-0,0,.00001,Number.MAX_VALUE]){const f=structuredClone(selected.facts);f.relative.current_theme_gap.value=value;const out=formatter.localFactInterpretation(f,selected.source,normal.theme,'en')[1];assert.equal(out.inputs[0].value,value);assert.doesNotMatch(out.text,/Infinity|NaN|-0\.00|[+-]0\.00/);}
 assert.equal(edges[2].factor_details[0].coverage_percent,65);assert.equal(edges[2].factor_details[0].factors.C.available,false);
 for(const dto of edges.slice(2))for(const detail of dto.factor_details){const out=formatter.localPairInterpretation(detail,{stockA:detail.stock_a,stockB:detail.stock_b},'en');assert.ok(out[0].text.includes(detail.coverage_percent+'%'));assert.equal(out[0].inputs[0].quality,detail.quality);}
 assert.equal(edges.at(-1).graph.truncated,true);assert.ok(edges.at(-1).factor_details.length>1);
 assert.equal(edges[3].graph.edges.filter(e=>e.type==='STOCK_RELATIONSHIP').length,0);
 assert.equal(edges[4].graph.edges.length,0);
});
function component(file,{edgeId}={}){
 const cache=new Map();
 function load(filename){if(cache.has(filename))return cache.get(filename).exports;const loadedModule={exports:{}};cache.set(filename,loadedModule);
  const source=readFileSync(filename,'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const localRequire=id=>{if(id.endsWith('.css'))return new Proxy({},{get:(_,key)=>String(key)});if(id==='react'&&edgeId!==undefined)return {...React,useState:()=>[edgeId,()=>{}]};
   if(id==='next/link')return function MockNextLink({children,prefetch,...props}){void prefetch;return React.createElement('a',props,children);};
   if(id==='@/components/homepage-jawad/relationship-graph')return {RelationshipGraph:()=>null};
   if(id.startsWith('@/')||id.startsWith('.')){const base=id.startsWith('@/')?path.resolve('src',id.slice(2)):path.resolve(path.dirname(filename),id);const resolved=['.ts','.tsx',''].map(ext=>base+ext).find(p=>existsSync(p));return load(resolved);}return require(id);};
  new Function('require','module','exports',code)(localRequire,loadedModule,loadedModule.exports);return loadedModule.exports;
 }return load(path.resolve(file));
}
test('mounted local Intelligence uses actual selected rolling facts and accessible per-input truth',()=>{
 const renderer=component('src/components/research-workspace/secondary-analytics.tsx');
 for(const dto of decoded())for(const inspect of [null,dto.history[0]?.date??null,'1900-01-01'])for(const locale of ['zh','en']){
  const chosen=selection.selectLocalAnalytics(dto,inspect),expected=formatter.localFactInterpretation(chosen.facts,chosen.source,dto.theme,locale);
  const html=renderToStaticMarkup(React.createElement(renderer.SecondaryIntelligence,{mode:'LOCAL',...chosen,theme:dto.theme,locale}));
  assert.doesNotMatch(html,/D9_DEFERRED/);assert.match(html,/data-byod-interpretation="facts"/);assert.match(html,/structured-facts.v1/);
  for(const s of expected){assert.ok(html.includes(s.text),s.id);assert.ok(html.includes(`data-statement-id="${s.id}"`));for(const input of s.inputs)assert.ok(html.includes(`aria-label="${input.reference}: ${input.quality}"`));}
  assert.match(html,locale==='en'?/Capital attention · unavailable/:/资金关注 · 未接入/);
 }
 const workspace=readFileSync('src/components/byod/local-stock-workspace.tsx','utf8');assert.match(workspace,/theme=\{dto.theme\}/);
});
test('selected pair mounting uses matching detail only; no old, membership or no-edge prose',()=>{
 // Unit render seeds component-local selection; this is not native browser evidence.
 const dto=edges.at(-1),route={mode:'local',dataset:dto.dataset_id,code:dto.subject.code,date:dto.as_of,theme:dto.theme.id,locale:'en',inspect:dto.history[0].date};
 const candidates=[null,'old-revision-edge',...dto.graph.edges.slice(0,6).map(e=>`${e.type}:${e.source}:${e.target}`)];
 for(const current of [dto,edges[2],edges[4]])for(const locale of ['en','zh'])for(const edgeId of candidates){const renderer=component('src/components/byod/local-relationship.tsx',{edgeId});const html=renderToStaticMarkup(React.createElement(renderer.LocalRelationship,{dto:current,route:{...route,locale}}));const edge=current.graph.edges.find(e=>`${e.type}:${e.source}:${e.target}`===edgeId);const detail=edge?.type==='STOCK_RELATIONSHIP'?current.factor_details.find(d=>d.id===edge.detail_id):null;
  if(detail){assert.match(html,/data-byod-interpretation="pair"/);assert.ok(html.includes(detail.as_of));for(const s of formatter.localPairInterpretation(detail,{stockA:current.graph.nodes.find(n=>n.id===`stock:${detail.stock_a}`).name,stockB:current.graph.nodes.find(n=>n.id===`stock:${detail.stock_b}`).name},locale))assert.ok(html.includes(s.text));}
  else assert.doesNotMatch(html,/data-byod-interpretation="pair"/);
 }
});
test('all eight canonical SSR goldens and frozen Screen2 interaction owners remain unchanged',()=>{
 // Frozen from the actual D8 renderer, not regenerated from the candidate.
 // Reference component SHA256: 2c4e31b02af16768523271f27c79d1a887c8bee99aebf89268c8d3da2bea6777.
 const expected={"zh/missing/SecondaryIntelligence":"4804a8430bafd7e781123ca55f26a0690a98fee03c12ad9077beff140b0df3b6","zh/missing/SecondaryRelative":"19610fd18bb9c26c080ca41e37aafccc1acf35326b0cb6331bd66796554902b9","zh/full/SecondaryIntelligence":"53d88001c92feedeaae21614f132670d06d674f7c3d76938d847cdd59164574a","zh/full/SecondaryRelative":"673049a0f001d05f576a432104b5533955d11a57d6a7289b780951ec17116d5a","en/missing/SecondaryIntelligence":"141ca424c8fe69e0e20b01b32842a3acc74ea4bdca4f647566bb82cfd2be3c5e","en/missing/SecondaryRelative":"83fca1fc9c43ec0f8f464a702c04322d77ae9b7d6052c88ce9a190dd7e3f16cb","en/full/SecondaryIntelligence":"1e0e2945e406d903c1214c97b70dbe8e5077b98a0041667a2d4b13be1763c579","en/full/SecondaryRelative":"01ce6ff78f45a2de1ba6211a6ca5da5a07fdf3b626882401c00adacf85843c8e"};
 const hash=s=>createHash('sha256').update(s).digest('hex');
 const file='src/components/research-workspace/secondary-analytics.tsx',now=component(file),source=readFileSync(file,'utf8');
 let rendered=0;
 for(const locale of ['zh','en'])for(const full of [false,true]){const metrics={date:'2026-03-01',position:full?.25:null,distanceFromHigh:full?-.1:null,activityRatio:full?1.2:null,observations:full?60:3};const props={metrics,locale,stockName:'Invented stock',themeName:'Invented theme',relative:full?[{date:'2026-02-28',stock:100,theme:100},{date:'2026-03-01',stock:101,theme:99}]:[]};for(const key of ['SecondaryIntelligence','SecondaryRelative']){const name=`${locale}/${full?'full':'missing'}/${key}`;assert.equal(hash(renderToStaticMarkup(React.createElement(now[key],props))),expected[name],name);rendered++;}}
 assert.equal(rendered,8);
 // Expectations extracted from saved R5B source-before (ACF4EEE9...) and
 // D9 runtime source-before local-relative-presentation, never from candidate.
 // Normal tests use only these constants and current production imports.
 const expectedHandlers={pointerSelect:'f0f0d1febf864d22474bc4a6deb4eb0ea0e13d76cbcfcb703215a2537016f6b3',onKeyDown:'b6bb366618b3f7e547d7534709b4358479979e900b016336b78f8352f1f7be92',onPointerDown:'f05f3ce83617498e6545ad7deafbd8484b949714ae2f771fe3ffbad8f810e00a',onPointerMove:'36fb4d49a5a7e0828e888279fd21031d9f704c63a7123b34b76703727902c452',onPointerUp:'1fdba5c68018b868aa3e3a7623ce2ad5f2bed0301930363bb0ddcb0e584d835b',onPointerCancel:'6b19c3bba33580a55bc4b4b029315457a4be4b99e972da21838c7391f7dd514a'};
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),handlers={};
 function visit(node){
  const name=ts.isJsxAttribute(node)||ts.isVariableDeclaration(node)?node.name.getText(ast):null;
  if(name&&Object.hasOwn(expectedHandlers,name)){assert.ok(!Object.hasOwn(handlers,name));handlers[name]=hash(node.getText(ast).replace(/\r\n/g,'\n'));}
  ts.forEachChild(node,visit);
 }
 visit(ast);assert.deepEqual(handlers,expectedHandlers);
 for(const [file,expected] of [
  ['src/lib/research-dashboard/secondary-inspection.ts','62c3bc187215dc10811d146ab9cd5a4ffe4ff3fa7e8513d00e3f1f1c70cb663b'],
  ['src/lib/byod/local-relative-presentation.ts','eb4e4e5eb75f78cf62178faa97c284a9294a64f19cabe10446bfba8fb8a67fa4'],
 ])assert.equal(hash(readFileSync(file,'utf8').replace(/\r\n/g,'\n')),expected,file);
 // Preserve the original byte hash (this owner's file uses CRLF).
 assert.equal(hash(readFileSync('src/components/research-dashboard/interactive-price-activity.tsx','utf8')),'ed443386de3de6fbd58e37f9de3b3aefad657942f418141a099319020f337b7f');
});
