import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const route=existsSync('.test-build-byod/lib/byod/local-route.js')?require('../.test-build-byod/lib/byod/local-route.js'):{};
const client=existsSync('.test-build-byod/lib/byod/local-client.js')?require('../.test-build-byod/lib/byod/local-client.js'):{};
const flags={enabled:'1',origin:'http://127.0.0.1:8218'};
const query={data:'byod',dataset:'byod-demo',date:'2026-05-20',theme:'X',lang:'zh'};
test('explicit local mode rejects invalid opt-in/query/origin without canonical fallback',()=>{
 assert.equal(typeof route.resolveLocalRoute,'function');
 assert.equal(route.resolveLocalRoute('000001',{},flags).mode,'default');
 assert.equal(route.resolveLocalRoute('000001',query,flags).mode,'local');
 for(const q of [{...query,data:['byod','byod']},{...query,dataset:['x','x']},{...query,date:'2026-02-30'},{...query,theme:''},{...query,data:'other'}])assert.equal(route.resolveLocalRoute('000001',q,flags).mode,'unavailable');
 for(const f of [{},{enabled:'0',origin:flags.origin},{enabled:'1',origin:'http://example.com:8218'},{enabled:'1',origin:'http://localhost:8218/path'}])assert.equal(route.resolveLocalRoute('000001',query,f).mode,'unavailable');
});
test('URL and request identities preserve local context while inspect/locale do not refetch',()=>{
 assert.equal(typeof route.resolveLocalRoute,'function');
 const a=route.resolveLocalRoute('000001',query,flags),b=route.resolveLocalRoute('000001',{...query,lang:'en',inspect:'2026-01-02'},flags);
 assert.equal(route.financialIdentity(a),route.financialIdentity(b));
 const url=route.localSubjectUrl(a,'000002',{locale:'en',inspect:'2026-01-02'});
 assert.match(url,/data=byod/);assert.match(url,/dataset=byod-demo/);assert.match(url,/inspect=2026-01-02/);
 assert.doesNotMatch(route.localSubjectUrl(b,'000001',{inspect:null}),/inspect=/);
});
test('request owner aborts and rejects stale completion even when abort is ignored',async()=>{
 assert.equal(typeof client.createLocalRequestOwner,'function');
 const pending=[];const owner=client.createLocalRequestOwner((signal)=>new Promise(resolve=>pending.push({signal,resolve})));
 const first=owner.run(),second=owner.run();assert.equal(pending[0].signal.aborted,true);
 pending[1].resolve('new');assert.deepEqual(await second,{current:true,value:'new'});
 pending[0].resolve('old');assert.deepEqual(await first,{current:false});owner.dispose();
});
test('route component dispatches before mounting canonical stock subtree',()=>{
 const source=readFileSync('src/app/stocks/[code]/page.tsx','utf8');
 assert.match(source,/resolveLocalRoute/);assert.ok(source.indexOf('LocalStockWorkspace')>=0);
 assert.match(source,/THEME_ALPHA_BYOD_ENABLED/);assert.doesNotMatch(source,/NEXT_PUBLIC.*BYOD/);
});

test('effect-key wiring recovers wrong-theme rejection on corrected navigation while locale/inspect reuse',async()=>{
 let key=null,owner=null,result=null;const calls=[];
 async function render(queryValue){
  const request=route.resolveLocalRoute('000001',queryValue,flags),next=route.financialIdentity(request);
  if(next===key)return;key=next;owner?.dispose();
  owner=client.createLocalRequestOwner(async()=>{calls.push(request.theme);if(request.theme!=='X')throw Error('INVALID_LOCAL_RESPONSE');return 'valid';});
  try{const loaded=await owner.run();if(loaded.current)result=loaded.value;}catch{result='unavailable';}
 }
 await render({...query,theme:'WRONG'});assert.equal(result,'unavailable');
 await render(query);assert.equal(result,'valid');
 await render({...query,lang:'en',inspect:'2026-01-02'});assert.deepEqual(calls,['WRONG','X']);
 const component=readFileSync('src/components/byod/local-stock-workspace.tsx','utf8');
 assert.match(component,/identity=financialIdentity\(route\)/);assert.match(component,/\},\[identity\]\)/);
});
