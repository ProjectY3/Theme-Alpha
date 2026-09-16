// SYNTHETIC provider fixtures only. Tests import compiled production modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const owner=name=>{
  const path=`../.test-build-provider/lib/byod/provider-${name}.js`;
  assert.ok(existsSync(new URL(path,import.meta.url)),`Missing production provider-${name}`);
  return require(path);
};
const synthetic=require('./fixtures/provider-synthetic.json');
const futureSynthetic=require('./fixtures/provider-future-synthetic.json');
function component(file,{page,edgeId,themeRegistry}={}){
 const cache=new Map();
 function load(filename){if(cache.has(filename))return cache.get(filename).exports;const loadedModule={exports:{}};cache.set(filename,loadedModule);
  const code=ts.transpileModule(readFileSync(filename,'utf8'),{fileName:filename,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const localRequire=id=>{if(id.endsWith('.css'))return new Proxy({},{get:(_,key)=>String(key)});
   if(id==='server-only')return {};
   if(id==='react'&&edgeId!==undefined&&filename.endsWith('local-relationship.tsx'))return {...React,useState:()=>[edgeId,()=>{}]};
   if(id==='next/navigation')return {useRouter:()=>({push(){}}),usePathname:()=> '/',useSearchParams:()=>new URLSearchParams()};
   if(id==='next/dynamic')return ()=>()=>null;
   if(id==='@/components/research-evidence/stock-evidence-client')return {StockEvidenceClient:function StockEvidenceClient(){return null;}};
   if(id==='@/components/byod/local-stock-workspace')return {LocalStockWorkspace:function LocalStockWorkspace(){return null;}};
   if(id==='@/lib/byod/provider-request'&&page!==undefined)return {useProviderPage:()=>({key:'test',data:page})};
   if(id==='@/lib/byod/theme-view-client'&&themeRegistry!==undefined)return {useThemeRegistry:()=>({date:null,data:themeRegistry})};
   if(id.endsWith('/interactive-price-activity'))return {InteractivePriceActivity:props=>React.createElement('div',{'data-real-price-date':props.selectedDate,'data-real-price-values':JSON.stringify(props.view.points)})};
   if(id==='./jawad-stage-controller')return {JawadStageController:({children})=>children};
   if(id==='./jawad-hero-entrance')return {JawadHeroEntrance:({children})=>children};
   if(id==='./lazy-relationship-graph')return {LazyRelationshipGraph:props=>React.createElement('div',{'data-real-graph':JSON.stringify(props.presentation)})};
   if(id==='next/link')return function MockNextLink({children,prefetch,scroll,...props}){void prefetch;void scroll;return React.createElement('a',props,children);};
   if(id==='@/components/homepage-jawad/relationship-graph')return {RelationshipGraph:props=>React.createElement('div',{'data-real-graph':JSON.stringify(props.presentation)})};
   if(id.startsWith('@/')||id.startsWith('.')){const base=id.startsWith('@/')?path.resolve('src',id.slice(2)):path.resolve(path.dirname(filename),id);return load(['.ts','.tsx',''].map(ext=>base+ext).find(p=>existsSync(p)));}return require(id);};
  new Function('require','module','exports',code+'\n//# sourceURL='+filename.replaceAll('\\','/'))(localRequire,loadedModule,loadedModule.exports);return loadedModule.exports;
 }return load(path.resolve(file));
}

test('production Secondary renderer binds explicit provider facts and actual market without local attestation',()=>{
 const renderer=component('src/components/research-workspace/secondary-analytics.tsx'),dto=synthetic.stock;
 for(const locale of ['zh','en']){
  const facts=dto.facts_by_date[dto.as_of];
  const html=renderToStaticMarkup(React.createElement(renderer.SecondaryIntelligence,{mode:'PROVIDER',dto,facts,requestedDate:dto.as_of,locale}));
  assert.match(html,/data-provider-intelligence/);assert.match(html,/NOT_CONNECTED/);
  assert.doesNotMatch(html,/locally declared|本地声明|including selected date|（含所选日）/);
  assert.match(html,locale==='en'?/excluding (?:the )?selected (?:date|row)/:/不含所选日|排除当日/);
  const plot=renderToStaticMarkup(React.createElement(renderer.SecondaryRelative,{mode:'PROVIDER',dto,locale}));
  assert.match(plot,/Invented market/);assert.match(plot,/data-inspection-benchmark/);
  assert.doesNotMatch(plot,/normalized supplied research-theme|所提供研究主题序列/);
 }
});

test('mounted stock binding separates stale from update failure and never borrows invalid requested facts',()=>{
 const route={mode:'provider',code:'000001',date:null,theme:null,locale:'en',inspect:null};
 for(const failed of [false,true]){
  const dto=structuredClone(synthetic.stock);dto.freshness={stale:true,update_failed:failed};
  const renderer=component('src/components/byod/provider-stock-workspace.tsx',{page:dto});
  const html=renderToStaticMarkup(React.createElement(renderer.ProviderStockWorkspace,{route}));
  assert.match(html,/data-provider-workspace/);assert.match(html,/data-provider-graph/);assert.match(html,/data-relative-inspection/);
  if(failed)assert.match(html,/update failed/);else assert.doesNotMatch(html,/update failed/);
 }
});

test('future request preserves old actual chart and missing requested dock; valid pin is exact and invalid pin leaves URL context',()=>{
 assert.ok(owner('contract').parseProviderPage(futureSynthetic));
 const route={mode:'provider',code:'000001',date:'2026-08-10',theme:null,locale:'en',inspect:null};
 const renderer=component('src/components/byod/provider-stock-workspace.tsx',{page:futureSynthetic});
 for(const inspect of [null,'2026-01-02','1900-01-01']){
  const html=renderToStaticMarkup(React.createElement(renderer.ProviderStockWorkspace,{route:{...route,inspect}}));
  assert.match(html,/2026-08-10/);assert.match(html,/2026-01-03/);
  if(inspect==='2026-01-02')assert.match(html,/data-provider-facts-date="2026-01-02"/);
  else assert.match(html,/No selected-date facts; adjacent dates are not substituted/);
  if(inspect==='1900-01-01')assert.match(html,/Inspection date has no record/);
 }
});

test('T4 actual workspace invalid inspection keeps chart fallback but never lends latest metrics',()=>{
 for(const locale of ['zh','en']){
  const dto=structuredClone(synthetic.stock),route={mode:'provider',code:dto.subject.code,date:null,theme:'AI',locale,inspect:'1900-01-01'};
  const renderer=component('src/components/byod/provider-stock-workspace.tsx',{page:dto});
  const html=renderToStaticMarkup(React.createElement(renderer.ProviderStockWorkspace,{route}));
  assert.match(html,new RegExp(`data-real-price-date="${dto.history.at(-1).date}"`));
  assert.match(html,locale==='zh'?/检查日期无对应记录/:/Inspection date has no record/);
  const metricArea=html.split('data-provider-intelligence')[1]?.split('data-relative-inspection')[0]??'';
  assert.match(metricArea,/1900-01-01/);assert.match(metricArea,/NOT_CONNECTED/);
  assert.doesNotMatch(metricArea,/data-provider-facts-date|data-stock-summary|data-metric-state/);
 }
});

test('T4 actual workspace valid historical pin uses exact facts and stays missing when that entry is absent',()=>{
 for(const locale of ['zh','en'])for(const missing of [false,true]){
  const dto=structuredClone(synthetic.stock),selected=dto.history[0].date;
  if(missing)delete dto.facts_by_date[selected];
  const renderer=component('src/components/byod/provider-stock-workspace.tsx',{page:dto});
  const html=renderToStaticMarkup(React.createElement(renderer.ProviderStockWorkspace,{route:{mode:'provider',code:dto.subject.code,date:null,theme:'AI',locale,inspect:selected}}));
  assert.match(html,new RegExp(`data-real-price-date="${selected}"`));
  const metricArea=html.split('data-provider-intelligence')[1]?.split('data-relative-inspection')[0]??'';
  if(missing){assert.doesNotMatch(metricArea,/data-provider-facts-date|data-stock-summary/);assert.match(metricArea,/NOT_CONNECTED/);}
  else assert.match(metricArea,new RegExp(`data-provider-facts-date="${selected}"`));
 }
});

test('contract checks homepage factor dates and request-scoped fact windows, not independent capture timestamps',()=>{
 const parse=owner('contract').parseProviderPage;
 for(const original of [synthetic.stock,synthetic.home])for(const mutate of [x=>x.factor_details[0].as_of='2027-01-01',x=>x.factor_details[0].factors.B.end_date='2027-01-01']){
  const copy=structuredClone(original);mutate(copy);assert.equal(parse(copy),null);
 }
 assert.ok(parse(synthetic.home));
});

test('client requests same-origin only and rejects valid wrong-subject or wrong-date responses',async()=>{
 const {fetchProviderPage}=owner('client'),route={mode:'provider',code:'000001',date:null,theme:null,locale:'en',inspect:null};let urls=[];
 const fetcher=async(url,options)=>{urls.push(url);assert.equal(options.redirect,'error');return Response.json(synthetic.stock);};
 assert.ok(await fetchProviderPage(route,new AbortController().signal,fetcher));
 assert.equal(await fetchProviderPage({...route,code:'000002'},new AbortController().signal,fetcher),null);
 assert.equal(await fetchProviderPage({...route,date:'2026-01-03'},new AbortController().signal,fetcher),null);
 assert.ok(urls.every(u=>u.startsWith('/api/data-v1/stocks/')));
});

test('gateway rejects writes, disabled config, unsafe backend URL, oversized stream and private malformed response',async()=>{
 const {providerGateway}=owner('gateway'),request=()=>new Request('http://site.invalid/api/data-v1/homepage');let calls=0;
 const fetcher=async()=>{calls++;return Response.json(synthetic.home);};
 for(const config of [{enabled:'0',backendUrl:'http://127.0.0.1:8225'},{enabled:'1',backendUrl:'http://user:secret@127.0.0.1:8225'},{enabled:'1',backendUrl:'http://127.0.0.1:8225/private'}])assert.equal((await providerGateway(request(),config,fetcher)).status,503);
 assert.equal((await providerGateway(new Request('http://site.invalid/api/data-v1/homepage',{method:'POST',body:'x'}),{enabled:'1',backendUrl:'http://127.0.0.1:8225'},fetcher)).status,405);assert.equal(calls,0);
 const cfg={enabled:'1',backendUrl:'http://127.0.0.1:8225'};
 assert.equal((await providerGateway(request(),cfg,async()=>new Response('x'.repeat(2*1024*1024+1)))).status,502);
 assert.equal((await providerGateway(request(),cfg,async()=>Response.json({...synthetic.home,receipt_hash:'private'}))).status,502);
});

test('production server routes use server opt-in, preserve explicit separately guarded BYOD and never fall through on provider errors',async()=>{
 const before=process.env.THEME_ALPHA_PROVIDER_ENABLED;
 try{
  process.env.THEME_ALPHA_PROVIDER_ENABLED='1';
  const home=component('src/app/page.tsx').default,stock=component('src/app/stocks/[code]/page.tsx').default;
  const valid=await stock({params:Promise.resolve({code:'000001'}),searchParams:Promise.resolve({lang:'en'})});
  assert.equal(valid.type.name,'ProviderStockWorkspace');assert.equal(valid.props.route.mode,'provider');
  const invalid=await stock({params:Promise.resolve({code:'000001'}),searchParams:Promise.resolve({date:'bad',lang:'en'})});
  assert.equal(invalid.type.name,'ProviderStockWorkspace');assert.equal(invalid.props.route.mode,'unavailable');assert.equal(invalid.props.route.locale,'en');
  const byod=await stock({params:Promise.resolve({code:'000001'}),searchParams:Promise.resolve({data:'byod'})});
  assert.equal(byod.type.name,'LocalStockWorkspace');assert.equal(byod.props.route.mode,'unavailable');
  assert.equal((await home({searchParams:Promise.resolve({lang:'en'})})).type.name,'ProviderHomepage');
 }finally{if(before===undefined)delete process.env.THEME_ALPHA_PROVIDER_ENABLED;else process.env.THEME_ALPHA_PROVIDER_ENABLED=before;}
});
test('Next gateway handlers explicitly reject automatic HEAD and OPTIONS as well as writes',async()=>{
 const before=process.env.THEME_ALPHA_PROVIDER_ENABLED;process.env.THEME_ALPHA_PROVIDER_ENABLED='1';
 try{const route=component('src/app/api/data-v1/[...path]/route.ts');for(const method of ['HEAD','OPTIONS','POST','PUT','PATCH','DELETE']){
  assert.equal(typeof route[method],'function');const response=await route[method](new Request('http://site.invalid/api/data-v1/homepage',{method}));assert.equal(response.status,405);
 }}finally{if(before===undefined)delete process.env.THEME_ALPHA_PROVIDER_ENABLED;else process.env.THEME_ALPHA_PROVIDER_ENABLED=before;}
});

test('mounted homepage retains three existing stages, real subject links and explicit graph without a research-theme fiction',()=>{
 const route={mode:'provider',code:null,date:null,theme:null,locale:'en',inspect:null};
 // Stage 2/3 retain independent registry metadata; C2 Stage 1 uses published stocks.
 const themeRegistry={version:'theme-registry-view.v1',generation:synthetic.home.generation_id,asOf:synthetic.home.as_of,entries:['AI','semiconductor','medical','robotics'].map(id=>({id,name:`Synthetic ${id}`,configuredCount:synthetic.home.stocks.length,codes:synthetic.home.stocks.map(s=>s.code),scope:'CURRENT_CONFIGURATION'}))};
 const renderer=component('src/components/byod/provider-homepage.tsx',{page:synthetic.home,themeRegistry});
 const html=renderToStaticMarkup(React.createElement(renderer.ProviderHomepage,{route}));
 for(const stage of ['overview','happening','explore'])assert.ok(html.includes(`data-workspace-stage="${stage}"`));
 assert.match(html,/Invented 000001/);assert.match(html,/stocks\/000001\?lang=en/);
 assert.match(html,/id="theme-context-heading">Synthetic AI<\/h2>/);assert.match(html,/data-real-graph/);assert.match(html,/industry-membership/);
 assert.doesNotMatch(html,/ai-opportunity|AI Opportunity|date=2026-01-03/);
 assert.match(html,/id="market-signal-context"[^>]*aria-busy="true"/);assert.match(html,/Loading published context…/);
 assert.doesNotMatch(html,/Research-theme index not connected|data-theme-context-section=|data-context-event=|No published context exists|Theme context is temporarily unavailable/);
 const pending=component('src/components/byod/provider-homepage.tsx',{page:synthetic.home});
 const loading=renderToStaticMarkup(React.createElement(pending.ProviderHomepage,{route}));
 assert.match(loading,/stocks\/000001\?lang=en/);assert.match(loading,/Loading published context/);
});

test('mounted relationship uses requested-date industry provenance without invented effective interval or factor score',()=>{
 const dto=synthetic.stock,edge=dto.graph.edges.find(e=>e.type==='INDUSTRY_MEMBERSHIP');
 const renderer=component('src/components/byod/local-relationship.tsx',{edgeId:`${edge.type}:${edge.source}:${edge.target}`});
 const html=renderToStaticMarkup(React.createElement(renderer.ProviderRelationship,{dto,route:{mode:'provider',code:'000001',date:null,theme:null,locale:'en',inspect:null}}));
 assert.match(html,/Requested date/);assert.match(html,/Source updated/);assert.match(html,/Fetched/);
 assert.doesNotMatch(html,/Effective interval|data-provider-factor-details/);
});

test('strict distinct public provider DTO accepts SYNTHETIC fixtures and rejects typed or semantic tampering',()=>{
  const {parseProviderPage}=owner('contract');
  assert.equal(parseProviderPage(synthetic.stock)?.schema_version,'provider-workspace.v1');
  assert.equal(parseProviderPage(synthetic.home)?.schema_version,'provider-homepage.v1');
  const changes=[x=>x.secret='private',x=>x.subject.code='999999',x=>x.snapshot.close=-1,x=>x.history[0].volume=-1,x=>x.rights.display_enabled=false,x=>x.sources[0].receipt_hash='private',x=>x.metrics.returns[0].value=Infinity,x=>x.relative_plot.points[0].date='2026-12-31',x=>x.sources[0].id='source-0',x=>x.facts_by_date[x.as_of].activity.ratio.source_ids=['missing'],x=>x.history=Array(121).fill(x.history[0])];
  for(const mutate of changes){const copy=structuredClone(synthetic.stock);mutate(copy);assert.equal(parseProviderPage(copy),null);}
});

test('provider presenters preserve actual market fixed-base values, separate rolling date facts and typed industry',()=>{
  const p=owner('presentation');const dto=synthetic.stock;
  const view=p.providerRelativeView(dto);
  assert.equal(view.comparator.name,'Invented market');assert.equal(view.theme,null);
  assert.deepEqual(view.points,dto.relative_plot.points);
  assert.equal(p.providerSelectedFacts(dto,'1900-01-01'),null);
  assert.deepEqual(p.providerSelectedFacts(dto,dto.as_of),dto.facts_by_date[dto.as_of]);
  const graph=p.providerGraphPresentation(dto);
  assert.ok(graph.nodes.some(n=>n.type==='industry'));
  const membership=graph.edges.find(e=>e.relationship==='industry-membership');
  assert.ok(membership);assert.equal(membership.value,undefined);
});

test('relative identity includes source, comparator and latest versus explicit context; supplied current daily return is retained',()=>{
 const p=owner('presentation'),dto=synthetic.stock,base=p.providerRelativeView(dto).identity;
 for(const mutate of [x=>x.requested_as_of=x.as_of,x=>x.relative_plot.comparator.id='000004',x=>x.sources[0].source_id='different',x=>x.relative_plot.date_basis_version='STOCK_ONLY_V1']){
  const copy=structuredClone(dto);mutate(copy);assert.notEqual(p.providerRelativeView(copy).identity,base);
 }
 const view=p.providerPriceView(dto);assert.equal(view.points.at(-1).changePct,dto.metrics.returns[0].value*100);assert.equal(view.points[0].changePct,null);
});

test('provider date facts and plot context reject future facts without rejecting a truthful future request',()=>{
 const {parseProviderPage}=owner('contract');
 for(const mutate of [x=>x.facts_by_date[x.as_of].observation_date='2027-01-01',x=>x.facts_by_date[x.as_of].relative.current_benchmark_gap.end_date='2027-01-01',x=>x.relative_plot.requested_date='2027-01-01']){
  const copy=structuredClone(synthetic.stock);mutate(copy);assert.equal(parseProviderPage(copy),null);
 }
});
test('financial display units distinguish rolling percentage points from fixed-base index points',()=>{
 const {providerFactValue}=owner('presentation');const fact=synthetic.stock.metrics.returns[0];
 assert.equal(providerFactValue({...fact,value:.02,available:true,unit:'FRACTION_CHANGE_DIFFERENCE'},'en'),'2.00 pp');
 assert.equal(providerFactValue({...fact,value:.02,available:true,unit:'INDEX_POINTS'},'en'),'0.02 index points');
 assert.equal(providerFactValue({...fact,value:.02,available:true,unit:'FRACTION'},'zh'),'2.00%');
});
test('current daily return slot and per-series adjustment provenance cannot be relabeled',()=>{
 const parse=owner('contract').parseProviderPage;
 for(const mutate of [x=>x.metrics.returns[0].name='return_20',x=>x.metrics.returns[0].unit='INDEX_POINTS',x=>x.sources[0].adjustment='RAW']){
  const copy=structuredClone(synthetic.stock);mutate(copy);assert.equal(parse(copy),null);
 }
});

test('server-enabled canonical routes preserve latest versus explicit history and reject malformed context',()=>{
  const r=owner('route');
  const latest=r.resolveProviderRoute('000001',{},'1');
  assert.equal(latest.mode,'provider');assert.equal(latest.date,null);assert.equal(latest.locale,'zh');
  assert.equal(r.resolveProviderRoute(null,{},undefined).mode,'default');
  for(const query of [{date:'bad'},{date:['2026-01-01','2026-01-02']},{origin:'https://evil.invalid'},{lang:['en','zh']}]){
    assert.equal(r.resolveProviderRoute('000001',query,'1').mode,'unavailable');
  }
  assert.equal(r.resolveProviderRoute('999',{},'1').mode,'unavailable');
  const route=r.resolveProviderRoute('000001',{date:'2026-01-02',theme:'AI',lang:'en',inspect:'2026-01-01'},'1');
  const href=r.providerSubjectUrl(route,'000002');
  assert.match(href,/date=2026-01-02/);assert.match(href,/theme=AI/);assert.match(href,/lang=en/);assert.match(href,/inspect=2026-01-01/);
  assert.ok(!r.providerSubjectUrl(latest,'000002').includes('date='));
  assert.equal(r.providerIdentity(route),r.providerIdentity({...route,inspect:null,locale:'zh'}));
});

test('gateway is fixed same-origin read only; arbitrary path/query/credentials cannot reach backend',async()=>{
  const g=owner('gateway');let calls=[];
  const fetcher=async(url,options)=>{calls.push({url:String(url),options});return new Response('{"error":"PROVIDER_DATA_UNAVAILABLE"}',{status:503});};
  const config={enabled:'1',backendUrl:'http://127.0.0.1:8225'};
  for(const target of ['/api/data-v1/http://evil.invalid','/api/data-v1/homepage?url=https://evil.invalid','/api/data-v1/stocks/000001?as_of=bad','/api/data-v1/homepage?as_of=2026-01-01&as_of=2026-01-02']){
    assert.ok((await g.providerGateway(new Request('http://site.invalid'+target),config,fetcher)).status>=400);
  }
  assert.equal(calls.length,0);
  const response=await g.providerGateway(new Request('http://site.invalid/api/data-v1/stocks/000001?as_of=2026-01-02',{headers:{authorization:'private',cookie:'private'}}),config,fetcher);
  assert.equal(response.status,503);assert.equal(calls.length,1);
  assert.equal(calls[0].url,'http://127.0.0.1:8225/api/provider/stocks/000001?as_of=2026-01-02');
  assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.credentials,'omit');
  assert.equal(new Headers(calls[0].options.headers).get('authorization'),null);
  assert.equal(new Headers(calls[0].options.headers).get('cookie'),null);
});

test('request owner rejects stale overlapping completion and disposal',async()=>{
  const {createProviderRequestOwner}=owner('client');let releases=[];
  const request=createProviderRequestOwner(()=>new Promise(resolve=>releases.push(resolve)));
  const first=request.run(),second=request.run();releases[1]('new');releases[0]('old');
  assert.deepEqual(await second,{current:true,value:'new'});assert.equal((await first).current,false);
  const third=request.run();request.dispose();releases[2]('disposed');assert.equal((await third).current,false);
});

test('gateway binds the validated schema, subject and explicit versus latest date to the request',async()=>{
  const {providerGateway}=owner('gateway');const config={enabled:'1',backendUrl:'http://127.0.0.1:8225'};
  for(const [path,payload] of [['homepage',synthetic.stock],['stocks/000002',synthetic.stock],['stocks/000001?as_of=2026-01-03',synthetic.stock]]){
    const response=await providerGateway(new Request('http://site.invalid/api/data-v1/'+path),config,async()=>Response.json(payload));
    assert.equal(response.status,502,path);
  }
  assert.equal((await providerGateway(new Request('http://site.invalid/api/data-v1/stocks/000001'),config,async()=>Response.json(synthetic.stock))).status,200);
});

test('shared graph labels expose industry without calling it theme or supply-chain',()=>{
  const p=owner('presentation');
  assert.equal(p.providerIndustryLabel('zh'),'行业');
  assert.equal(p.providerIndustryLabel('en'),'Industry');
});
