import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
const helper=existsSync('.test-build-byod/lib/byod/local-presentation.js')?require('../.test-build-byod/lib/byod/local-presentation.js'):{};
test('chart-only resolution distinguishes valid missing research date and invalid inspect',()=>{
 assert.equal(typeof helper.resolveLocalInspection,'function');
 const rows=[{date:'2026-01-01'},{date:'2026-01-03'}];
 assert.deepEqual(helper.resolveLocalInspection(rows,'2026-01-02',null),{date:'2026-01-03',invalidInspect:false,pinned:false});
 assert.deepEqual(helper.resolveLocalInspection(rows,'2026-01-03','2026-01-02'),{date:'2026-01-03',invalidInspect:true,pinned:false});
 assert.deepEqual(helper.resolveLocalInspection(rows,'2026-01-03','2026-01-01'),{date:'2026-01-01',invalidInspect:false,pinned:true});
});

test('existing disclosure projects bilingual labels, supplied values and distinct null/zero',()=>{
 assert.equal(typeof helper.localFactorDisclosure,'function');
 const detail={contributions:[{name:'B',budget:30,raw:0,normalized:0}],factors:{B:{value:0,correlation:0,method_version:'supplied-method',sample_count:40,target_count:60,start_date:'2026-01-01',end_date:'2026-02-10',quality:'PARTIAL',reasons:[]}}};
 const zh=helper.localFactorDisclosure(detail,'zh')[0],en=helper.localFactorDisclosure(detail,'en')[0];
 assert.match(zh.name,/价格/);assert.match(en.name,/Price/);assert.match(zh.value,/因子值: 0/);assert.match(en.normalized,/Normalized contribution: 0/);assert.match(en.correlation,/Raw r: 0/);assert.match(en.method,/supplied-method/);
 detail.factors.B.value=null;detail.factors.B.correlation=null;detail.contributions[0].normalized=null;
 assert.match(helper.localFactorDisclosure(detail,'en')[0].value,/NOT_CONNECTED/);
});

test('explicit isolated subject survives pure projection, state, render truth and native force only',async()=>{
 const graph=require('../.test-build-byod/lib/research-dashboard/relationship-graph.js');
 const node={id:'stock:000001',label:{zh:'虚构',en:'Invented'},type:'stock',capability:'NOT_CONNECTED',prototype:false};
 const p={nodes:[node],edges:[],initialCenterId:node.id,prototype:false,capability:'NOT_CONNECTED',provenance:{status:'NOT_CONNECTED',label:{zh:'未接入',en:'Not connected'}},preserveIsolatedSubject:true};
 assert.equal(graph.projectRelationshipGraph(p,node.id).nodes.length,1);
 for(const changed of [{preserveIsolatedSubject:false},{initialCenterId:'other'},{nodes:[node,{...node,id:'other'}]},{nodes:[{...node,type:'theme'}]},{edges:[{source:node.id,target:'other'}]}])assert.equal(graph.projectRelationshipGraph({...p,...changed},node.id).nodes.length,0);
 assert.equal(graph.createRelationshipGraphState(p).centerId,node.id);
 const model=graph.buildRelationshipGraphRenderModel(p,node.id,'en');assert.equal(model.nodes[0].effectiveCapability,'NOT_CONNECTED');assert.equal(model.edges.length,0);
 const force=(await import('../.test-build/graph-v4/lib/research-dashboard/relationship-force.js')).default.createRelationshipForce(p,{width:330,height:360});
 assert.equal(force.visibleNodes.length,1);force.settle();assert.ok(Number.isFinite(force.nodes[0].x));assert.equal(force.recenter(node.id),false);assert.equal(force.back(),false);assert.equal(force.centerId,node.id);assert.equal(force.history.length,0);force.dispose();
});
