import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const owner='src/lib/byod/provider-graph-history.ts';
function load(path=owner){
  assert.ok(existsSync(path),`missing production graph history owner: ${path}`);
  const loaded={exports:{}};
  const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{module:loaded,exports:loaded.exports,URL,URLSearchParams,Map,Set,require:id=>load(resolve(dirname(path),id)+'.ts')},{filename:path});
  return loaded.exports;
}
const route={mode:'provider',code:null,date:null,theme:'AI',locale:'zh',inspect:null};
const stock={...route,code:'688047'};
const href='/stocks/688047?theme=AI&lang=zh';
const allowed=new Map([['stock:688047',href]]);
function browser(){
  const listeners=new Map();let serial=0,index=0;
  const entries=[{key:'entry-0',url:'http://local.test/?lang=zh&theme=AI',state:{__NA:true,tree:{opaque:1},other:'retained'}}];
  const b={location:{href:entries[0].url},history:{get state(){return entries[index].state;},replaceState(state,_title,url){entries[index]={...entries[index],state,url:url?new URL(url,b.location.href).href:b.location.href};b.location.href=entries[index].url;},go(delta){index+=delta;assert.ok(index>=0&&index<entries.length);b.location.href=entries[index].url;b.emit('popstate');}},
    navigation:{get currentEntry(){return {key:entries[index].key,index};},entries:()=>entries.map((e,index)=>({key:e.key,index,url:e.url}))},
    crypto:{randomUUID:()=>`token-${++serial}`},addEventListener:(name,fn)=>{const set=listeners.get(name)??new Set();set.add(fn);listeners.set(name,set);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn),
    emit(name){for(const fn of listeners.get(name)??[])fn();},
    push(url,state={__NA:true,tree:{opaque:2},other:'target'}){entries.splice(index+1);entries.push({key:`entry-${++serial}`,url:new URL(url,b.location.href).href,state});index++;b.location.href=entries[index].url;},
    entries,get index(){return index;}};
  return b;
}
function setup(){const b=browser(),api=load(),h=api.createProviderGraphHistory(b);return {b,h,api};}
function open({b,h}){const token=h.begin(route,href,'stock:688047',allowed);assert.ok(token);b.push(href);assert.ok(h.arrive(stock));return token;}

test('Stage1 reading return records the issued native source offset without gaining graph focus',()=>{
 const x=setup();x.b.scrollY=320;
 assert.ok(x.h.begin(route,href,'stock:688047',allowed,'stage1'));x.b.push(href);x.h.arrive(stock);
 x.b.history.go(-1);
 assert.equal(typeof x.h.restoreStage1,'function','reading restore must use the real history authority');
 const restored=x.h.restoreStage1(route,allowed);
 assert.equal(restored.scrollY,320);assert.equal(restored.href,href);
 assert.equal(x.h.restore(route,allowed),null);
 x.b.history.go(1);assert.ok(x.h.arrive(stock));assert.equal(x.h.returnToOrigin(stock),true);
 assert.equal(x.h.restoreStage1(route,allowed).scrollY,320);
});

test('Stage1 reading offset rejects stale destinations, changed markers, fresh documents and Stage3',()=>{
 const x=setup();x.b.scrollY=300;x.h.begin(route,href,'stock:688047',allowed,'stage1');x.b.push(href);x.h.arrive(stock);x.b.history.go(-1);
 assert.equal(typeof x.h.restoreStage1,'function');
 assert.equal(x.h.restoreStage1(route,new Map([['stock:688047','/stocks/002049?theme=AI&lang=zh']])),null);
 assert.equal(x.api.createProviderGraphHistory(x.b).restoreStage1(route,allowed),null);
 const key=x.api.PROVIDER_GRAPH_HISTORY_KEY;x.b.history.replaceState({...x.b.history.state,[key]:{...x.b.history.state[key],readingScroll:999}},'');
 assert.equal(x.h.restoreStage1(route,allowed),null);
 const stage3=setup();open(stage3);stage3.b.history.go(-1);assert.equal(stage3.h.restoreStage1(route,allowed),null);
});
test('explicit open binds source and detail entries without overwriting Next fields',()=>{
  const x=setup();open(x);assert.equal(x.b.entries[0].state.other,'retained');assert.equal(x.b.history.state.other,'target');
  assert.equal(x.b.entries[0].state.tree.opaque,1);assert.equal(x.b.history.state.tree.opaque,2);
  assert.equal(x.h.returnToOrigin(stock),true);assert.equal(x.b.index,0);
  const restored=x.h.restore(route,allowed);assert.equal(restored.centerId,'stock:688047');assert.equal(restored.focusId,'stock:688047');
});
test('query order is canonical; latest remains unset; historical language and theme match exactly',()=>{
  for(const date of [null,'2026-09-09'])for(const locale of ['zh','en']){
    const {b,h}=setup(),r={...route,date,locale,theme:'主题 A'};
    const query=new URLSearchParams({lang:locale,theme:r.theme});if(date)query.set('date',date);
    b.history.replaceState(b.history.state,'','/?'+query+'#research-subjects');
    const target='/stocks/688047?'+query,allowed=new Map([['n',target]]);
    assert.ok(h.begin(r,target,'n',allowed));b.push(target);assert.ok(h.arrive({...r,code:'688047'}));
    assert.equal(h.returnToOrigin({...r,code:'688047'}),true);assert.equal(h.restore(r,allowed).centerId,'n');
    assert.equal(new URL(b.location.href).searchParams.get('date'),date);
  }
});
test('Forward reuses the bound entry, not a pending handoff; repeated Back remains owned',()=>{
  const x=setup();open(x);x.b.history.go(-1);assert.ok(x.h.restore(route,allowed));x.b.history.go(1);
  assert.ok(x.h.arrive(stock));assert.equal(x.h.returnToOrigin(stock),true);assert.equal(x.b.entries.length,2);
});
test('reload and new document cannot restore old source or detail markers',()=>{
  const x=setup();open(x);const fresh=x.api.createProviderGraphHistory(x.b);
  assert.equal(fresh.arrive(stock),null);assert.equal(fresh.returnToOrigin(stock),false);
  x.b.history.go(-1);assert.equal(fresh.restore(route,allowed),null);
});
test('clean new Home does not restore previous source record; graph-local Back is unrelated',()=>{
  const x=setup();open(x);x.b.push('/?lang=zh&theme=AI');assert.equal(x.h.restore(route,allowed),null);
  assert.equal(x.h.returnToOrigin(route),false);
});
test('cancelled or settled failed navigation cannot arm a later matching detail visit',()=>{
  for(const method of ['cancel','settled']){
    const x=setup(),token=x.h.begin(route,href,'stock:688047',allowed);x.h[method](token);
    x.b.push(href);assert.equal(x.h.arrive(stock),null);assert.equal(x.h.returnToOrigin(stock),false);
  }
});
test('superseding pointer/key, pop and pagehide clear an unconsumed intent',()=>{
  for(const event of ['pointerdown','keydown','popstate','pagehide']){
    const x=setup();x.h.begin(route,href,'stock:688047',allowed);x.b.emit(event);x.b.push(href);
    assert.equal(x.h.arrive(stock),null);
  }
});
test('mismatched route consumes no origin and cannot later reuse the pending intent',()=>{
  for(const change of [{locale:'en'},{theme:'other'},{date:'2026-09-09'},{code:'002049'}]){
    const x=setup();x.h.begin(route,href,'stock:688047',allowed);x.b.push(href);
    assert.equal(x.h.arrive({...stock,...change}),null);assert.equal(x.h.arrive(stock),null);
  }
});
test('an explicit retry replaces only the matching token; old settlement cannot cancel a newer intent',()=>{
  const x=setup(),old=x.h.begin(route,href,'stock:688047',allowed),next=x.h.begin(route,href,'stock:688047',allowed);
  assert.notEqual(old,next);x.h.settled(old);x.b.push(href);assert.ok(x.h.arrive(stock));
});
test('untrusted marker changes and foreign/oversized/unsupported targets fail closed',()=>{
  for(const bad of ['https://foreign.test/stocks/688047?theme=AI&lang=zh','/stocks/688047?lang=en&theme=AI','/'+ 'x'.repeat(3000)]){
    const x=setup();assert.equal(x.h.begin(route,bad,'stock:688047',allowed),null);
  }
  const x=setup();assert.equal(x.h.begin(route,href,'semantic',allowed),null);open(x);
  const key=x.api.PROVIDER_GRAPH_HISTORY_KEY;const original=x.b.history.state[key];
  for(const patch of [{version:2},{token:'forged'},{centerId:'wrong'},{source:'https://foreign.test/'}]){
    x.b.history.replaceState({...x.b.history.state,[key]:{...original,...patch}},'');assert.equal(x.h.returnToOrigin(stock),false);
  }
});
test('removed supported node degrades to graph default instead of restoring a different stock',()=>{
  const x=setup();open(x);x.b.history.go(-1);assert.equal(x.h.restore(route,new Map()),null);
});
test('history write failure is a safe no-origin fallback',()=>{
  const x=setup();x.b.history.replaceState=()=>{throw Error('denied');};
  assert.equal(x.h.begin(route,href,'stock:688047',allowed),null);x.b.push(href);assert.equal(x.h.arrive(stock),null);
});
test('owned same-subject inspection chain returns to original entry and never mutates original date',()=>{
  const x=setup();open(x);const inspected={...stock,inspect:'2026-09-08'},next=href+'&inspect=2026-09-08';
  assert.ok(x.h.continueDetail(stock,next));x.b.push(next);assert.ok(x.h.arrive(inspected));
  assert.equal(x.h.returnToOrigin(inspected),true);assert.equal(x.b.index,0);assert.equal(x.h.restore(route,allowed).centerId,'stock:688047');
  assert.equal(new URL(x.b.location.href).searchParams.has('inspect'),false);
});
test('modified Return click keeps the native legal Home fallback',()=>{
  const {isPlainGraphReturn}=load();
  assert.equal(isPlainGraphReturn({button:0,defaultPrevented:false}),true);
  for(const patch of [{button:1},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{defaultPrevented:true}])assert.equal(isPlainGraphReturn({button:0,...patch}),false);
});
test('copying a valid marker into an unowned same-URL entry never authorizes a return jump',()=>{
  const x=setup();open(x);x.b.push(href,{...x.b.history.state});
  assert.equal(x.h.arrive(stock),null);assert.equal(x.h.returnToOrigin(stock),false);
  x.b.history.go(-1);assert.equal(x.h.returnToOrigin(stock),true);
});
test('entry identity unavailable degrades only origin enhancement, never native Back',()=>{
  const x=setup();delete x.b.navigation;
  assert.equal(x.h.begin(route,href,'stock:688047',allowed),null);x.b.push(href);
  assert.equal(x.h.returnToOrigin(stock),false);x.b.history.go(-1);assert.equal(x.b.index,0);
});
test('intervening unowned entries reject a pending bind rather than assuming predecessor depth',()=>{
  const x=setup();x.h.begin(route,href,'stock:688047',allowed);x.b.push('/?lang=en');x.b.push(href);
  assert.equal(x.h.arrive(stock),null);assert.equal(x.h.returnToOrigin(stock),false);
});
test('inspection Back/Forward retains actual chain depth and rejects replaced source identity',()=>{
  const x=setup();open(x);const inspected={...stock,inspect:'2026-09-08'},next=href+'&inspect=2026-09-08';
  x.h.continueDetail(stock,next);x.b.push(next);x.h.arrive(inspected);
  x.b.history.go(-1);assert.ok(x.h.arrive(stock));x.b.history.go(1);assert.ok(x.h.arrive(inspected));
  assert.equal(x.h.returnToOrigin(inspected),true);assert.equal(x.b.index,0);
  x.b.history.replaceState(x.b.history.state,'','/?lang=en');x.b.history.go(2);
  assert.equal(x.h.returnToOrigin(inspected),false);
});
test('actual owners bind capture, readiness restore, transition cancellation and existing Return without a controller rewrite',()=>{
  const read=p=>readFileSync('src/components/'+p,'utf8');
  const home=read('byod/provider-homepage.tsx'),detail=read('byod/provider-stock-workspace.tsx'),graph=read('homepage-jawad/relationship-graph.tsx');
  assert.match(home,/getProviderGraphHistory/);assert.match(home,/\.begin\(/);assert.match(home,/\.settled\(/);assert.match(home,/useTransition/);
  assert.match(detail,/\.arrive\(/);assert.match(detail,/\.returnToOrigin\(/);assert.match(detail,/isPlainGraphReturn/);
  assert.match(graph,/restoreContext/);assert.match(graph,/preventScroll: true/);
  for(const p of ['homepage-jawad/jawad-homepage.tsx','homepage-jawad/lazy-relationship-graph.tsx'])assert.match(read(p),/restoreContext/);
});

test('Stage1 return never restores graph focus even when its stock is a graph member',()=>{
 const x=setup();assert.ok(x.h.begin(route,href,'stock:688047',allowed,'stage1'));x.b.push(href);assert.ok(x.h.arrive(stock));
 assert.equal(x.h.returnToOrigin(stock),true);assert.equal(x.h.restore(route,allowed),null);
 assert.equal(new URL(x.b.location.href).hash,'#research-network');
 x.b.history.go(1);assert.ok(x.h.arrive(stock));assert.equal(x.h.returnToOrigin(stock),true);assert.equal(x.h.restore(route,allowed),null);
});
test('visible Stage1 click replaces stale Stage3 hash without adding history, preserving native entry and Next fields',()=>{
 const x=setup();open(x);x.b.history.go(-1);
 x.b.history.replaceState(x.b.history.state,'','/?theme=AI&lang=zh#research-subjects');
 const sourceKey=x.b.navigation.currentEntry.key,count=x.b.entries.length;
 assert.ok(x.h.begin(route,href,'stock:688047',allowed,'stage1'));
 assert.equal(new URL(x.b.location.href).hash,'#research-network');assert.equal(x.b.navigation.currentEntry.key,sourceKey);
 assert.equal(x.b.entries.length,count);assert.equal(x.b.history.state.tree.opaque,1);
 x.b.push(href);x.h.arrive(stock);x.b.history.go(-1);assert.equal(x.h.restore(route,allowed),null);
 assert.equal(new URL(x.b.location.href).hash,'#research-network');
});
test('Stage1 same-stock inspection remains owned; switched stock, reload, tampering and wrong entries do not',()=>{
 const x=setup();x.h.begin(route,href,'stock:688047',allowed,'stage1');x.b.push(href);x.h.arrive(stock);
 assert.equal(x.h.continueDetail(stock,'/stocks/002049?theme=AI&lang=zh'),null);
 const next=href+'&inspect=2026-09-08',inspected={...stock,inspect:'2026-09-08'};
 assert.ok(x.h.continueDetail(stock,next));x.b.push(next);assert.ok(x.h.arrive(inspected));
 assert.equal(x.h.returnToOrigin(inspected),true);assert.equal(x.b.index,0);assert.equal(x.h.restore(route,allowed),null);
 x.b.history.go(2);const key=x.api.PROVIDER_GRAPH_HISTORY_KEY,original=x.b.history.state;
 x.b.history.replaceState({...original,[key]:{...original[key],origin:'stage3'}},'');assert.equal(x.h.returnToOrigin(inspected),false);
 x.b.history.replaceState(original,'');const fresh=x.api.createProviderGraphHistory(x.b);assert.equal(fresh.returnToOrigin(inspected),false);
 x.b.push(next,original);assert.equal(x.h.returnToOrigin(inspected),false);
});
test('invalid Stage origin cannot grant navigation authority',()=>{
 const x=setup();assert.equal(x.h.begin(route,href,'stock:688047',allowed,'forged'),null);
});
