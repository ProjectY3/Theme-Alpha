import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';

const path='src/lib/research-dashboard/homepage-document-entry.ts';
const source=existsSync(path)?readFileSync(path,'utf8'):'';
const script=source.match(/String\.raw`([\s\S]*?)`;/)?.[1]??'';
function browser(hash='',pathname='/') {
  const location={pathname,search:'?theme=AI&date=2026-08-10&lang=en',hash};
  const calls=[];const listeners={};const tasks=new Map();let taskId=0;
  location.reload=()=>calls.push({reload:true,restoration:history.scrollRestoration});
  const history={state:{existing:'retained'},scrollRestoration:'auto',replaceState(state,_,url){this.state=state;calls.push({state,url});location.hash=url.includes('#')?url.slice(url.indexOf('#')):'';}};
  const window={location,history,scrollTo:(x,y)=>calls.push({x,y}),addEventListener:(name,fn)=>listeners[name]=fn,
    setTimeout(fn,delay){assert.equal(delay,0);tasks.set(++taskId,fn);return taskId;},clearTimeout(id){tasks.delete(id);}};
  const context=vm.createContext({window,location,history});
  return {window,calls,listeners,tasks,flush(){const pending=[...tasks.values()];tasks.clear();pending.forEach(fn=>fn());},run:()=>vm.runInContext(script,context)};
}
test('Delta A resets only known stale root document fragments before the app reads them',()=>{
  for(const hash of ['#research-subjects','#signals','#research-network','#theme-strength','#market-context']){
    const b=browser(hash);b.run();
    assert.equal(b.window.location.hash,'');
    assert.equal(b.calls[0].url,'/?theme=AI&date=2026-08-10&lang=en');
    assert.equal(b.calls[0].state.existing,'retained');
    assert.equal(b.calls[1].reload,true);
    assert.equal(b.calls.length,2);
  }
});
test('Delta A is once per document and leaves later Rail navigation intact',()=>{
  const b=browser();b.run();assert.ok(b.calls.some(c=>c.y===0));
  assert.equal(b.window.history.scrollRestoration,'manual');
  b.window.location.hash='#research-subjects';const count=b.calls.length;b.run();
  assert.equal(b.calls.length,count);assert.equal(b.window.location.hash,'#research-subjects');
  assert.ok(b.listeners.pageshow);
  b.listeners.pageshow();b.flush();assert.equal(b.window.history.scrollRestoration,'auto');
  assert.equal(b.window.history.state.__taEntryRestoration,undefined);
});
test('Delta A owns restoration at root document exit, not in-session or other routes',()=>{
  const b=browser();b.run();b.listeners.pageshow();b.flush();
  assert.equal(b.window.history.scrollRestoration,'auto');
  assert.equal(typeof b.listeners.beforeunload,'function');
  b.listeners.beforeunload();
  assert.equal(b.window.history.scrollRestoration,'manual');
  assert.equal(b.window.history.state.__taEntryRestoration,'auto');
  assert.equal(b.calls.some(c=>c.reload),false);
  b.listeners.pageshow();b.flush();assert.equal(b.window.history.scrollRestoration,'auto');
  for(const [path,hash] of [['/stocks/000001',''],['/','#unknown']]){
    const other=browser();other.run();other.listeners.pageshow();other.flush();other.window.location.pathname=path;other.window.location.hash=hash;
    const count=other.calls.length;other.listeners.beforeunload();
    assert.equal(other.calls.length,count);assert.equal(other.window.history.scrollRestoration,'auto');
  }
});
test('Delta A marks the persisted entry manual before reload and consumes only its restoration marker',()=>{
  const b=browser('#research-subjects');b.run();
  assert.equal(b.calls.at(-1).restoration,'manual');
  assert.equal(b.calls[0].state.__taEntryRestoration,'auto');
  const root=browser();root.window.history.state=b.calls[0].state;root.window.history.scrollRestoration='manual';root.run();
  assert.equal(root.calls[0].state.__taEntryRestoration,undefined);
  assert.equal(root.calls[0].state.existing,'retained');
  assert.equal(root.window.history.state.__taEntryRestoration,undefined);
  root.listeners.pageshow();root.flush();assert.equal(root.window.history.scrollRestoration,'auto');
  assert.equal(root.calls.some(c=>c.reload),false);
  const manual=browser('#signals');manual.window.history.scrollRestoration='manual';manual.run();
  const manualRoot=browser();manualRoot.window.history.state=manual.calls[0].state;manualRoot.window.history.scrollRestoration='manual';manualRoot.run();
  manualRoot.listeners.pageshow();manualRoot.flush();assert.equal(manualRoot.window.history.scrollRestoration,'manual');
  assert.equal(manualRoot.calls[0].state.__taEntryRestoration,undefined);
  assert.equal(manualRoot.calls.some(c=>c.reload),false);
});
test('Delta A preserves unknown fragments and non-Homepage documents',()=>{
  for(const [hash,path] of [['#unknown','/'],['#evidence-summary','/'],['#configured-research-search','/'],['#research-subjects','/stocks/000001']]){
    const b=browser(hash,path);b.run();assert.equal(b.window.location.hash,hash);assert.equal(b.calls.length,0);
  }
});
test('root entry keeps manual through pageshow and hands back mode in one next task without scrolling',()=>{
  const b=browser();b.run();const count=b.calls.length;b.listeners.pageshow();
  assert.equal(b.window.history.scrollRestoration,'manual');assert.equal(b.tasks.size,1);
  b.flush();assert.equal(b.window.history.scrollRestoration,'auto');assert.equal(b.tasks.size,0);
  assert.equal(b.calls.length,count);
});
test('root restoration task is canceled on exit and cannot write into a different entry',()=>{
  for(const event of ['beforeunload','pagehide']){
    const b=browser();b.run();b.listeners.pageshow();assert.equal(b.tasks.size,1);
    b.listeners[event]();assert.equal(b.tasks.size,0);b.flush();assert.equal(b.window.history.scrollRestoration,'manual');
    if(event==='beforeunload')assert.equal(b.window.history.state.__taEntryRestoration,'auto');
  }
  for(const [path,hash] of [['/stocks/000001',''],['/','#unknown'],['/','#research-subjects']]){
    const b=browser();b.run();b.listeners.pageshow();b.window.location.pathname=path;b.window.location.hash=hash;
    const count=b.calls.length;b.flush();assert.equal(b.calls.length,count);assert.equal(b.window.history.scrollRestoration,'manual');
  }
});
test('Delta B uses a continuous viewport field and distinct floating primary modules',()=>{
  const css=readFileSync('src/components/research-workspace/workspace.module.css','utf8');
  for(const selector of ['gridField','sparseField'])assert.match(css,new RegExp('\\.'+selector+'\\s*\\{[^}]*position:\\s*fixed'));
  assert.match(css,/\.primaryChart\s*\{[^}]*border-radius:\s*var\(--ta-radius-product\)[^}]*box-shadow:\s*var\(--ta-shadow-spatial\)/);
  assert.match(css,/\.opening\s*\{[^}]*gap:\s*clamp/);
});
test('Delta B new evidence glass modules honor reduced transparency',()=>{
  const css=readFileSync('src/components/research-workspace/workspace.module.css','utf8');
  const fallback=css.slice(css.indexOf('@media (prefers-reduced-transparency: reduce)'));
  for(const selector of ['evidencePrimaryGroup','evidenceSecondaryGroup'])assert.ok(fallback.includes('.'+selector));
});
