import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const fixture=require('./fixtures/provider-synthetic.json');
const base={mode:'provider',code:null,date:null,theme:'AI',locale:'zh',inspect:null};
function load(file,overrides={}){
 const cache=new Map();
 function module(path){if(cache.has(path))return cache.get(path).exports;const m={exports:{}};cache.set(path,m);
  const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const local=id=>{if(id in overrides)return overrides[id];if(id.endsWith('.css'))return new Proxy({},{get:(_,k)=>String(k)});
   if(id==='next/link')return function NativeLink({children,onNavigate,...props}){void onNavigate;return React.createElement('a',props,children);};
   if(id.startsWith('@/')||id.startsWith('.')){const p=id.startsWith('@/')?resolve('src',id.slice(2)):resolve(dirname(path),id);return module(['.ts','.tsx',''].map(x=>p+x).find(existsSync));}return require(id);};
  new Function('require','module','exports',js)(local,m,m.exports);return m.exports;
 }return module(resolve(file));
}
function sample(){const dto=structuredClone(fixture.home);dto.stocks=Array.from({length:8},(_,i)=>({...structuredClone(dto.stocks[0]),code:String(i+1).padStart(6,'0'),name:`Synthetic ${i+1}`}));return dto;}
function renderHome(dto,theme='AI',locale='zh'){
 let bound;
 const registry={version:'theme-registry-view.v1',generation:dto.generation_id,asOf:dto.as_of,entries:[{id:'AI',name:'Synthetic theme',codes:['000001'],configuredCount:1,scope:'CURRENT_CONFIGURATION'}]};
 const renderer=load('src/components/byod/provider-homepage.tsx',{
  'next/navigation':{useRouter:()=>({push(){}})},
  '@/lib/byod/provider-request':{useProviderPage:()=>({data:dto})},
  '@/lib/theme-context/client':{useThemeContext:()=>({kind:'loading'})},
  '@/lib/byod/theme-view-client':{useThemeRegistry:()=>({data:registry})},
  '@/components/research-dashboard/research-system-client':{useHomepageFocus(){}},
  '@/lib/byod/provider-graph-history':{getProviderGraphHistory:()=>null},
  '@/lib/byod/provider-presentation':{providerGraphPresentation:()=>({nodes:[],edges:[]})},
  '@/components/homepage-jawad/jawad-homepage':{JawadHomepage:({provider})=>{bound=provider;return React.createElement(React.Fragment,null,provider.search,provider.pulse);}},
 });
 const html=renderToStaticMarkup(React.createElement(renderer.ProviderHomepage,{route:{...base,theme,locale}}));return {html,bound};
}
test('actual Homepage Stage1 uses global published order regardless of selected or missing Theme',()=>{
 const dto=sample();
 for(const theme of ['AI','medical','unknown']){
  const {html,bound}=renderHome(dto,theme);
  assert.equal(bound.pulse.type.name,'OpportunityPulseView','pulse must own the direct pointer-enabled child, without identity wrapper');
  const links=[...html.matchAll(/href="([^\"]*\/stocks\/\d{6}[^\"]*)"/g)].map(x=>x[1].replaceAll('&amp;','&'));
  assert.deepEqual(links,dto.stocks.slice(0,5).map(s=>`/stocks/${s.code}?theme=${theme}&lang=zh`));
  assert.doesNotMatch(html,/当前配置成员|已配置研究对象与主题|Synthetic theme/);
 }
});
test('global presentation retains same-date available predicates and original order without mutation',()=>{
 const dto=sample();dto.stocks[1].available=false;dto.stocks[2].observation_date='2026-01-02';dto.stocks[3].return_1.available=false;dto.stocks[4].return_1.value=null;
 const before=JSON.stringify(dto),{providerHomeView}=load('src/lib/byod/provider-home-presentation.ts');
 const view=providerHomeView(dto,{...base,theme:'other',date:'2026-01-03',locale:'en'});
 assert.deepEqual(view.items.map(s=>s.code),['000001','000006','000007','000008']);
 assert.equal(view.items[0].changePct,dto.stocks[0].return_1.value*100);
 assert.equal(view.items[0].href,'/stocks/000001?date=2026-01-03&theme=other&lang=en');
 assert.equal(view.catalog.subjects.length,8);assert.equal(JSON.stringify(dto),before);
});
test('published-catalog search scope and bilingual Pulse heading are honest',()=>{
 for(const locale of ['zh','en']){
  const {html}=renderHome(sample(),'AI',locale);
  assert.match(html,locale==='zh'?/搜索已发布股票/:/Search published stocks/);
  assert.match(html,locale==='zh'?/当前值得关注/:/Worth Watching Now/);
  assert.doesNotMatch(html,/全市场|全市场实时|all.market|Current configured membership|Configured research subjects/i);
 }
});
test('Pulse navigation enhancement uses native Link onNavigate, not duplicate click targets',()=>{
 const source=readFileSync('src/components/homepage-jawad/opportunity-pulse.tsx','utf8');
 assert.match(source,/Link href=\{item\.href\}/);assert.match(source,/onNavigate=/);
 assert.doesNotMatch(source,/onClick=|window\.location|role="link"/);
 const home=readFileSync('src/components/byod/provider-homepage.tsx','utf8');
 assert.match(home,/'stage1'/);
});

test('short Stage1 reading preserves only measured overflow, not every intermediate stage scroll',()=>{
 const api=load('src/components/homepage-jawad/jawad-stage-progress.ts');
 const ranges={start:0,focusEntry:1000,focusTail:1200,evidenceEntry:2000};
 for(const y of [160,300,320]) assert.equal(api.resolveJawadReadingSnap(y,ranges,320),y,'readable Stage1 offset must survive scrollEnd');
 assert.equal(api.resolveJawadReadingSnap(321,ranges,320),0,'outside actual content reading remains the existing snap');
 assert.equal(api.resolveJawadReadingSnap(750,ranges,900),1000,'later stage cannot inherit Stage1 protection');
 assert.equal(api.resolveJawadReadingSnap(300,ranges),0,'no measured overflow retains old behavior');
 assert.equal(api.resolveJawadReadingSnap(1300,ranges,320),1200,'Stage2 reading reversal is unchanged');
 assert.equal(api.resolveJawadReadingSnap(2050,ranges,320),2050,'Stage3 tail is unchanged');
});

test('Stage1 reading tail requires short viewport and actual finite content overflow',()=>{
 const api=load('src/components/homepage-jawad/jawad-stage-progress.ts');
 assert.equal(typeof api.resolveJawadStageOneReadingTail,'function');
 const input={shortViewport:true,start:0,contentBottom:738,viewportHeight:450,bottomInset:32};
 assert.equal(api.resolveJawadStageOneReadingTail(input),320);
 assert.equal(api.resolveJawadStageOneReadingTail({...input,shortViewport:false}),0);
 assert.equal(api.resolveJawadStageOneReadingTail({...input,contentBottom:400}),0);
 assert.equal(api.resolveJawadStageOneReadingTail({...input,contentBottom:NaN}),0);
 assert.equal(api.resolveJawadStageOneReadingTail({...input,viewportHeight:0}),0);
});

test('actual ScrollTrigger snapTo also preserves the measured first-stage reading range',()=>{
 const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
 const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let callback;function visit(n){if(ts.isPropertyAssignment(n)&&n.name.getText(tree)==='snapTo')callback=n.initializer.getText(tree);ts.forEachChild(n,visit);}visit(tree);
 assert.ok(callback);
 const api=load('src/components/homepage-jawad/jawad-stage-progress.ts');
 const run=new Function('api',ts.transpileModule(`
  const {resolveJawadReadingSnap}=api;
  const readingRanges={start:0,focusEntry:1000,focusTail:1200,evidenceEntry:2000};
  const measureStageOneReadingTail=()=>320;
  const snapTo=${callback};return [snapTo(0.15),snapTo(0.16),snapTo(0.375)];
 `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
 assert.deepEqual(run(api),[0.15,0.16,0.5]);
});

test('real controller scrollEnd callback passes measured Stage1 reading ownership to existing snap',()=>{
 const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
 const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let callback;
 function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='settleMobileManualStage')callback=n.initializer.getText(tree);ts.forEachChild(n,visit);}visit(tree);
 assert.ok(callback,'use the actual production callback, not a parallel model');
 const api=load('src/components/homepage-jawad/jawad-stage-progress.ts');
 const run=new Function('api',ts.transpileModule(`
   const {resolveJawadReadingSnap,resolveJawadReadingProgress,resolveJawadStageMotion,resolveJawadStageOneReadingTail}=api;
   let y=300;const moved=[];
   const readingRanges={start:0,focusEntry:1000,focusTail:1200,evidenceEntry:2000};
   const window={innerHeight:450,matchMedia:()=>({matches:true})};
   const heroCopy={offsetHeight:738},documentTop=()=>0;
   const measureStageOneReadingTail=()=>resolveJawadStageOneReadingTail({shortViewport:window.matchMedia().matches,start:readingRanges.start,contentBottom:documentTop(heroCopy)+heroCopy.offsetHeight,viewportHeight:window.innerHeight,bottomInset:32});
   const killJawadActiveSnapTween=()=>{},settleStageAtTarget=()=>{};
   const timeline={progress(){},scrollTrigger:{scroll(v){if(v!==undefined){y=v;moved.push(v);}return y;},update(){},getTween(){}}};
   const settleMobileManualStage=${callback};settleMobileManualStage();
   return {y,moved};
 `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
 assert.deepEqual(run(api),{y:300,moved:[]});
});

test('actual Homepage focus owner restores trusted Stage1 only after settlement and suppresses generic refocus',()=>{
 const saved=new Map(['window','document','requestAnimationFrame','cancelAnimationFrame'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const pending=[],slots=[],frames=new Map(),listeners=new Map(),calls=[];let cursor=0,serial=0;
 const href='http://localhost/?theme=AI&lang=zh#research-network';
 const root={dataset:{},offsetTop:0,offsetParent:null};
 const rail={dataset:{activeStage:'0'}};
 const hero={offsetTop:0,offsetHeight:738,offsetParent:null};
 const focus={offsetTop:1000,offsetParent:null};
 const link={getAttribute:()=>'/stocks/000001?theme=AI&lang=zh',getBoundingClientRect:()=>({top:500-window.scrollY,bottom:544-window.scrollY}),focus(){calls.push('link-focus');}};
 const window={location:new URL(href),innerHeight:450,scrollY:0,matchMedia:()=>({matches:true}),scrollTo({top}){this.scrollY=top;calls.push(['scroll',top]);},addEventListener(n,f){const s=listeners.get(n)??new Set();s.add(f);listeners.set(n,s);},removeEventListener(n,f){listeners.get(n)?.delete(f);}};
 const document={activeElement:{tagName:'BODY'},getElementById(){return {focus(){calls.push('generic-focus');}};},querySelector(s){if(s==='[data-active-stage]')return rail;if(s==='[data-jawad-stage-controller]')return root;if(s==='[data-jawad-hero-copy]')return hero;if(s==='[data-workspace-stage="happening"]')return focus;return null;},querySelectorAll:()=>[link]};
 let context={key:'issued-entry',scrollY:320,href:link.getAttribute()};
 try {
  Object.assign(globalThis,{window,document,requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id)});
  const api=load('src/components/research-dashboard/research-system-client.tsx',{
   react:{useRef:v=>{const i=cursor++;return slots[i]??(slots[i]={current:v});},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((x,j)=>x!==old.deps[j]))pending.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()};});}},
   'next/navigation':{usePathname:()=>window.location.pathname,useSearchParams:()=>window.location.searchParams},
   '@/lib/research-dashboard/use-homepage-request':{},'./homepage-v2':{},
  });
  const render=()=>{cursor=0;api.useHomepageFocus({theme:'AI',locale:'zh',state:{kind:'data',canRetry:false},retry(){},getStage1Return:()=>context});while(pending.length)pending.shift()();for(const [id,fn]of [...frames]){frames.delete(id);fn();}};
  render();assert.deepEqual(calls,[],'trusted return must wait for current stage settlement, not generic hash focus');
  root.dataset.jawadSettledHref=href;
  const event={detail:'#research-network',preventDefault(){this.defaultPrevented=true;}};
  for(const fn of listeners.get('theme-alpha:homepage-stage-settled')??[])fn(event);
  assert.equal(window.scrollY,320);assert.equal(event.defaultPrevented,true,'trusted claim releases retained anchor ownership');
  assert.deepEqual(calls,[['scroll',320],'link-focus']);
  render();assert.deepEqual(calls,[['scroll',320],'link-focus'],'request rerender must not overwrite restored focus');
  window.innerHeight=844;
  for(const fn of listeners.get('resize')??[])fn({type:'resize'});
  assert.equal(window.scrollY,0,'trusted reading position clamps to the newly fitting viewport');
  window.innerHeight=450;
  for(const fn of listeners.get('resize')??[])fn({type:'resize'});
  assert.equal(window.scrollY,320,'same live source can use its measured short-screen reading range');
  for(const fn of listeners.get('wheel')??[])fn({isTrusted:true,type:'wheel'});
  window.scrollY=160;
  for(const fn of listeners.get('theme-alpha:homepage-stage-settled')??[])fn(event);
  assert.equal(window.scrollY,160,'manual reading cancels restoration authority for this visit');
  const afterManual=calls.length;render();assert.equal(calls.length,afterManual,'request completion cannot re-focus generic hash after manual takeover');
  context=null;
 }finally{for(const [k,d]of saved){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});
