import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

function harness(initial='/?theme=AI&lang=zh#theme-strength') {
  let cursor=0, serial=0; const slots=[], pending=[], frames=new Map(), listeners=new Map(), calls=[];
  const location={get href(){return url.href;},get hash(){return url.hash;}};
  let url=new URL(initial,'http://localhost');
  const document={activeElement:{tagName:'BODY',id:''},getElementById:id=>element(id)};
  const elements=new Map();
  function element(id){if(!elements.has(id))elements.set(id,{id,tagName:id==='theme-view-selector'?'BUTTON':'SECTION',closest(){return id==='theme-view-selector'?this:null;},focus(){document.activeElement=this;calls.push(['focus',id]);},scrollIntoView(){calls.push(['scroll',id]);}});return elements.get(id);}
  const window={location,matchMedia:()=>({matches:false}),scrollBy:()=>calls.push(['scrollBy']),addEventListener:(n,f)=>{const s=listeners.get(n)??new Set();s.add(f);listeners.set(n,s);},removeEventListener:(n,f)=>listeners.get(n)?.delete(f)};
  const react={useRef:value=>{const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((d,j)=>d!==old.deps[j]))pending.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()};});}};
  const cache=new Map();
  function load(file){if(cache.has(file))return cache.get(file).exports;const m={exports:{}};cache.set(file,m);
    const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    vm.runInNewContext(code,{exports:m.exports,module:m,URL,URLSearchParams,Map,Set,Object,queueMicrotask,window,document,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),require:id=>{if(id==='react')return react;if(id==='react/jsx-runtime')return {};if(id==='next/navigation')return {usePathname:()=>url.pathname,useSearchParams:()=>url.searchParams};if(id.endsWith('use-homepage-request')||id==='./homepage-v2')return {};const base=id.startsWith('@/')?resolve('src',id.slice(2)):resolve(dirname(file),id);return load(['.ts','.tsx'].map(ext=>base+ext).find(existsSync));}},{filename:file});return m.exports;}
  const api=load(resolve('src/components/research-dashboard/research-system-client.tsx'));
  function render(kind='data'){cursor=0;const retry=api.useHomepageFocus({theme:url.searchParams.get('theme'),locale:'zh',state:{kind,canRetry:true},retry(){}});while(pending.length)pending.shift()();flush();return retry;}
  function flush(){while(frames.size){const entries=[...frames];frames.clear();for(const [,fn]of entries)fn();}}
  function emit(type,detail){for(const fn of listeners.get(type)??[])fn({type,detail});flush();}
  function rail(hash){load(resolve('src/components/homepage-jawad/jawad-stage-progress.ts')).applyJawadRailNavigationIntent({currentHash:url.hash,targetHref:hash,preventDefault(){},announce(){for(const fn of listeners.get('theme-alpha:homepage-link-focus')??[])fn({type:'theme-alpha:homepage-link-focus',detail:hash.slice(1)});},pushHistory(){url=new URL(hash,url);}});flush();}
  return {render,emit,rail,calls,document,select(){document.activeElement=element('theme-view-selector');calls.length=0;},navigate(href){url=new URL(href,url);},flush};
}

test('actual focus owner preserves shared trigger across Theme-only query and subsequent request states',()=>{
  const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.render('loading');h.render('data');
  assert.equal(h.document.activeElement.id,'theme-view-selector');assert.deepEqual(h.calls,[]);
});
test('initial deep link retains legitimate section focus',()=>{const h=harness();h.render();assert.equal(h.document.activeElement.id,'theme-strength');});
test('actual hash navigation and popstate still own focus',()=>{for(const type of ['hashchange','popstate']){const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#research-subjects');h.emit(type);assert.notEqual(h.document.activeElement.id,'theme-view-selector');}});
test('same-hash Back/Forward must not be mistaken for Theme control intent',()=>{const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.emit('popstate');assert.equal(h.document.activeElement.id,'theme-strength');});
test('non-Theme query change does not acquire selector preservation',()=>{const h=harness();h.render();h.select();h.navigate('/?theme=AI&lang=en#theme-strength');h.render();assert.equal(h.document.activeElement.id,'theme-strength');});
test('retry after a preserved local selection regains existing request focus',()=>{const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');const retry=h.render();retry();h.render('loading');h.render('data');assert.equal(h.document.activeElement.id,'theme-strength');});
test('deliberate announced rail focus is not suppressed by local Theme ownership',()=>{const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.render();h.emit('theme-alpha:homepage-link-focus','theme-strength');assert.equal(h.document.activeElement.id,'theme-strength');});
test('Search intent and settled landing retain the native Search focus route',()=>{const h=harness();h.render();h.select();const href='http://localhost/?theme=AI&lang=zh#configured-research-search';h.emit('theme-alpha:homepage-search-focus-intent',{href,currentUrl:'http://localhost/?theme=AI&lang=zh#theme-strength'});h.navigate(href);h.render();h.emit('theme-alpha:homepage-stage-settled','configured-research-search');assert.equal(h.document.activeElement.id,'configured-research-search-input');});
test('leaving the selector never lets later loading/data refocus or scroll the stage',()=>{const h=harness();h.render();h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.render();h.document.activeElement={id:'other',tagName:'BUTTON'};h.calls.length=0;h.render('loading');h.render('data');assert.equal(h.document.activeElement.id,'other');assert.deepEqual(h.calls,[]);});

test('commit intent survives menu exit before async route commit without stealing focus',()=>{const h=harness();h.render();h.select();h.emit('theme-alpha:select-commit','theme-view-selector');h.document.activeElement={id:'next',tagName:'BUTTON'};h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.calls.length=0;h.render('loading');h.render('data');assert.equal(h.document.activeElement.id,'next');assert.deepEqual(h.calls,[]);});
test('actual rail announce-before-push from no-hash Home then Theme change preserves selector',()=>{const h=harness('/?theme=AI&lang=zh');h.render();h.rail('#theme-strength');assert.equal(h.document.activeElement.id,'theme-strength');h.select();h.navigate('/?theme=semiconductor&lang=zh#theme-strength');h.render('loading');h.render('data');assert.equal(h.document.activeElement.id,'theme-view-selector');assert.deepEqual(h.calls,[]);});
