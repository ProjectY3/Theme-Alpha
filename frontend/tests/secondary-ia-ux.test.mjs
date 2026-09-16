import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
async function load(path) {
  if (!existsSync(path)) return {};
  const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const analytics=await load('src/lib/research-dashboard/secondary-analytics.ts');
const demo=await load('src/lib/research-dashboard/secondary-relationship-demo.ts');
function points(n=60){return Array.from({length:n},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:100+i,high:102+i,low:98+i,close:101+i,amount:100+i,volume:50,turnover:1,changePct:1,sourceRefs:['price']}));}
test('Secondary metrics use exactly60 observations and arithmetic20 amount mean including selected date',()=>{
 assert.equal(typeof analytics.projectSecondaryAnalytics,'function');
 const p=points();const a=analytics.projectSecondaryAnalytics(p,p.at(-1).date);
 assert.equal(a.position,62/63);assert.equal(a.distanceFromHigh,160/161-1);
 assert.equal(a.activityMean,149.5);assert.equal(a.activityRatio,159/149.5);
 assert.equal(a.stock[0].value,100);assert.equal(a.stock.at(-1).value,160/101*100);
});
test('Secondary never upgrades partial windows or includes future inspection rows',()=>{
 const p=points();const a=analytics.projectSecondaryAnalytics(p,p[57].date);
 assert.equal(a.observations,58);assert.equal(a.position,null);assert.equal(a.stock.at(-1).date,p[57].date);
 const short=analytics.projectSecondaryAnalytics(p,p[18].date);assert.equal(short.activityRatio,null);
 assert.equal(analytics.projectSecondaryAnalytics([...p,p[0]],p.at(-1).date).observations,0);
 assert.equal(analytics.projectSecondaryAnalytics(p.map((v,i)=>i===59?{...v,amount:null}:v),p.at(-1).date).activityRatio,null);
});
test('Secondary Prototype factors keep a fixed explained denominator and missing news is not a measured zero',()=>{
 assert.equal(typeof demo.createSecondaryRelationshipDemo,'function');
 const g=demo.createSecondaryRelationshipDemo({code:'002049',name:'紫光国微'},'AI');
 assert.equal(g.presentation.initialCenterId,'subject-002049');
 assert.ok(g.presentation.nodes.every(n=>n.prototype&&n.capability==='PROTOTYPE'));
 for(const e of g.presentation.edges){
  assert.equal(e.provenance.status,'PROTOTYPE');const f=g.factors[e.id];
  assert.equal(f.denominator,1);assert.equal(f.news,null);
  assert.ok(Math.abs(e.value.amount-f.theme*.35-f.chain*.15-f.price*.3-f.activity*.2)<1e-12);
 }
});
test('Relative research index uses exact shared dates and rejects invalid stock values without filling gaps',()=>{
 const stock=[{date:'2026-01-01',value:100},{date:'2026-01-02',value:120},{date:'2026-01-03',value:150}];
 const theme=[{date:'2026-01-01',value:1000},{date:'2026-01-03',value:1100},{date:'2026-01-04',value:900}];
 assert.deepEqual(analytics.projectSecondaryRelative(stock,theme,'2026-01-03'),[{date:'2026-01-01',stock:100,theme:100},{date:'2026-01-03',stock:150,theme:110.00000000000001}]);
 assert.deepEqual(analytics.projectSecondaryRelative([{date:'2026-01-01',value:0}],theme,'2026-01-03'),[]);
});
test('Secondary IA composes three distinct screens and shared graph without a second force engine',()=>{
 const source=readFileSync('src/components/research-dashboard/stock-research-dashboard.tsx','utf8');
 assert.match(source,/SecondaryIntelligence/);assert.match(source,/SecondaryRelative/);assert.match(source,/SecondaryRelationship/);
 const graph=existsSync('src/components/research-workspace/secondary-relationship.tsx')?readFileSync('src/components/research-workspace/secondary-relationship.tsx','utf8'):'';
 assert.match(graph,/RelationshipGraph/);assert.doesNotMatch(graph,/forceSimulation|requestAnimationFrame/);
});
test('Secondary document entry is stock-only and holds manual through pageshow without a reset loop',()=>{
 const path='src/lib/research-dashboard/secondary-document-entry.ts';
 const source=existsSync(path)?readFileSync(path,'utf8'):'';const script=source.match(/String.raw`([\s\S]*?)`;/)?.[1]??'';
 for(const pathname of ['/','/stocks/002049','/themes/AI/ranking']){
  const listeners={},tasks=[];const location={pathname,search:'?date=2026-08-10&theme=AI&lang=en',hash:''};
  const history={scrollRestoration:'auto',state:{next:'retained'},replaceState(state){this.state=state;}};
  const calls=[];const window={location,history,scrollTo:(...args)=>calls.push(args),addEventListener:(name,fn)=>listeners[name]=fn,setTimeout:fn=>(tasks.push(fn),tasks.length),clearTimeout:()=>{}};
  const context=vm.createContext({window,location,history});vm.runInContext(script,context);
  if(pathname==='/stocks/002049'){
   assert.equal(history.scrollRestoration,'manual');listeners.pageshow();assert.equal(history.scrollRestoration,'manual');assert.equal(tasks.length,1);
   tasks[0]();assert.equal(history.scrollRestoration,'auto');const count=calls.length;vm.runInContext(script,context);assert.equal(calls.length,count);
  }else{assert.equal(history.scrollRestoration,'auto');assert.equal(calls.length,0);}
 }
});
test('Secondary flat ranges and sparse activity remain unavailable rather than invented midpoint or zero',()=>{
 const p=points().map(p=>({...p,open:100,high:100,low:100,close:100,amount:0}));
 const result=analytics.projectSecondaryAnalytics(p,p.at(-1).date);assert.equal(result.position,null);assert.equal(result.activityRatio,null);
});
