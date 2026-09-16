import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';

const available = existsSync('.test-build/graph-v4/lib/research-dashboard/relationship-force.js');
const api = available ? (await import('../.test-build/graph-v4/lib/research-dashboard/relationship-force.js')).default : {};
const data = available ? (await import('../.test-build/graph-v4/lib/research-dashboard/relationship-demo.js')).default : {};

test('V4 exposes real force authority and typed prototype network', () => {
  assert.equal(typeof api.createRelationshipForce, 'function', 'persistent d3-force authority missing');
  assert.equal(data.RELATIONSHIP_DEMO.initialCenterId, 'unitree');
  assert.equal(data.RELATIONSHIP_DEMO.capability, 'PROTOTYPE');
  assert.equal(data.RELATIONSHIP_DEMO.nodes.length, 11);
  for (const node of data.RELATIONSHIP_DEMO.nodes) {
    assert.equal(node.metadata.status, 'PROTOTYPE');
    assert.ok(node.tags.length);
    assert.ok(['THEME','SUPPLY_CHAIN','TECHNOLOGY','MARKET','COMPANY'].includes(node.category));
    assert.equal(node.code, undefined);
  }
});

function create(width = 650, height = 460) {
  assert.equal(typeof api.createRelationshipForce, 'function');
  return api.createRelationshipForce(data.RELATIONSHIP_DEMO, {width, height});
}
function positions(engine) { return engine.nodes.map(n => ({id:n.id,x:n.x,y:n.y,vx:n.vx,vy:n.vy})); }

test('short wide current-style topology keeps visible cards inside during recenter and Back',()=>{
  // Synthetic star-plus-membership topology, no market records or identifiers.
  const nodes=Array.from({length:10},(_,i)=>({id:`n${i}`,type:i===9?'industry':'stock',label:{zh:`样例${i}`,en:`Fixture ${i}`},prototype:true,capability:'PROTOTYPE'}));
  const pairs=[...[1,2,3,4,5,6,7,8,9].map(i=>[0,i]),...[7,8,2,3,5,1,4,6].map(i=>[i,9])];
  const provenance={status:'PROTOTYPE',label:{zh:'合成测试',en:'Synthetic test'}};
  const presentation={nodes,edges:pairs.map(([a,b],i)=>({id:`e${i}`,source:`n${a}`,target:`n${b}`,relationship:'industry-membership',provenance})),initialCenterId:'n0',prototype:true,capability:'PROTOTYPE',provenance};
  const e=api.createRelationshipForce(presentation,{width:696,height:250});e.settle();
  try{
    for(const action of ['n1','back','n2','n0','n5','n0','back','n1','back','n2','back','n3','back','n4']){
      if(action==='back')e.back();else e.recenter(action);
      for(let t=0;t<60;t++){
        for(const n of e.drawableNodes){
          assert.ok(n.x-n.width/2>=0&&n.y-n.height/2>=0&&n.x+n.width/2<=696&&n.y+n.height/2<=250,`${action} frame ${t} drawable ${n.id} outside`);
          for(const m of e.drawableNodes)if(m!==n)assert.ok(Math.abs(n.x-m.x)>=(n.width+m.width)/2||Math.abs(n.y-m.y)>=(n.height+m.height)/2,'drawable collision');
        }e.tick();
      }
    }
  }finally{e.dispose();}
});

test('V4 live desktop force ticks keep moving button rectangles apart', () => {
  const e=create();e.settle();
  for(const id of ['humanoid','reducer','sensing','zhongda']) {
    e.recenter(id);
    for(let frame=0;frame<60;frame++) {
      e.tick();
      for(const a of e.visibleNodes) for(const b of e.visibleNodes) if(a!==b)
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=(a.height+b.height)/2, `${id} tick ${frame}: ${a.id}/${b.id}`);
    }
  }
  e.dispose();
});

for (const [width,height] of [[306,250],[330,280]]) test(`V4 mobile entries and Back never expose overlapping nodes ${width}`,()=>{
  const e=create(width,height);e.settle();
  for(const action of ['humanoid','reducer','back','back']) {
    if(action==='back')e.back();else e.recenter(action);
    for(let frame=0;frame<60;frame++) {
      for(const a of e.visibleNodes) for(const b of e.visibleNodes) if(a!==b)
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=(a.height+b.height)/2, `${action} frame ${frame}: ${a.id}/${b.id}`);
      e.tick();
    }
    assert.equal(e.visibleNodes.length,4,'all four connected mobile nodes must actually appear');
  }
  e.dispose();
});

test('V4 Back always retains a visible center along real mobile exploration',()=>{
  const e=create(306,250);e.settle();
  for(const id of ['sensing','orbbec','unitree']) {
    assert.ok(e.visibleNodes.some(n=>n.id===id));e.recenter(id);e.settle();
  }
  for(let i=0;i<3;i++){
    const target=e.history.at(-1);
    assert.ok(e.visibleNodes.some(n=>n.id===target),'previous center remains in connected mobile context');
    e.back();
    assert.ok(e.visibleNodes.some(n=>n.id===e.centerId),'Back center must be visible immediately');
    e.settle();
  }
  e.dispose();
});

test('V4 outgoing mobile fades remain collision participants through rapid clicks and Back',()=>{
  const e=create(306,250);e.settle();
  assert.ok(Array.isArray(e.drawableNodes),'drawable collision lifecycle missing');
  for(const action of ['humanoid','reducer','back','back','sensing','orbbec','unitree','back']) {
    if(action==='back')e.back();else e.recenter(action);
    for(let frame=0;frame<45;frame++) {
      for(const a of e.drawableNodes) for(const b of e.drawableNodes) if(a!==b)
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=(a.height+b.height)/2, `${action} drawable frame ${frame}: ${a.id}/${b.id}`);
      e.tick();
    }
  }
  e.dispose();
});

test('V4 deep visible mobile path never crowds outgoing fades against viewport bounds',()=>{
  const e=create(306,250);e.settle();
  for(const id of ['humanoid','applications','fii']) {
    assert.ok(e.visibleNodes.some(n=>n.id===id));e.recenter(id);
    for(let t=0;t<60;t++) {
      e.tick();
      for(const a of e.drawableNodes) for(const b of e.drawableNodes) if(a!==b)
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=(a.height+b.height)/2, `${id} tick ${t}: ${a.id}/${b.id}`);
    }
  }
  e.dispose();
});

test('V4 systematically preserves drawable collision and bounds on visible mobile paths and Back',(testContext)=>{
  const failures=[];
  let transitions=0,frames=0;
  for(const [width,height] of [[306,250],[330,280],[270,250]]) {
    const queue=[[]];
    while(queue.length){
      const path=queue.shift(),e=create(width,height);e.settle();
      for(const id of path){assert.ok(e.visibleNodes.some(n=>n.id===id));e.recenter(id);e.tick(60);}
      if(path.length<3) for(const n of e.visibleNodes) if(n.id!==e.centerId) queue.push([...path,n.id]);
      const destinations=e.visibleNodes.filter(n=>n.id!==e.centerId).map(n=>n.id);
      for(const id of destinations) {
        e.recenter(id);
        for(const action of ['forward','back']) {
          transitions++;
          if(action==='back')e.back();
          for(let tick=0;tick<60;tick++) {
            frames++;
            const shown=e.drawableNodes;
            for(let i=0;i<shown.length;i++) {
              const a=shown[i];
              if(a.x-a.width/2<0||a.y-a.height/2<0||a.x+a.width/2>width||a.y+a.height/2>height)
                failures.push(`${width} ${[...path,id]} ${action} ${tick} bounds ${a.id}, excess=${Math.max(a.width/2-a.x,a.height/2-a.y,a.x+a.width/2-width,a.y+a.height/2-height).toFixed(3)}px, visible=${e.visibleNodes.includes(a)}`);
              for(let j=i+1;j<shown.length;j++){
                const b=shown[j];
                if(Math.abs(a.x-b.x)<(a.width+b.width)/2 && Math.abs(a.y-b.y)<(a.height+b.height)/2)
                  failures.push(`${width} ${[...path,id]} ${action} ${tick} overlap ${a.id}/${b.id}`);
              }
            }
            e.tick();
          }
        }
      }
      e.dispose();
    }
  }
  testContext.diagnostic(`${transitions} forward/Back transitions; ${frames} drawable frames; ${failures.length} bounds/collision failures`);
  assert.equal(failures.length,0,failures.slice(0,5).join('\n'));
});

test('V4 edge identities persist for SVG fades and visible links never target hidden entrants',()=>{
  const e=create(306,250);e.settle();
  assert.equal(e.allEdges?.length,data.RELATIONSHIP_DEMO.edges.length);
  const edges=e.allEdges;
  e.recenter('humanoid');
  for(let t=0;t<60;t++) {
    assert.equal(e.allEdges,edges);
    const ids=new Set(e.visibleNodes.map(n=>n.id));
    for(const edge of e.visibleEdges) assert.ok(ids.has(edge.source)&&ids.has(edge.target));
    for(const edge of e.allEdges) {assert.equal(typeof edge.source,'string');assert.equal(typeof edge.target,'string');}
    e.tick();
  }
  e.dispose();
});

test('V4 recenter retains simulation, every node identity and instant coordinates; neighborhood moves', () => {
  const e = create(); e.settle();
  const refs = e.nodes.slice(), simulation = e.simulation, before = positions(e);
  e.recenter('humanoid');
  assert.equal(e.simulation, simulation);
  assert.deepEqual(positions(e), before);
  assert.ok(e.nodes.every((n,i) => n === refs[i]));
  e.tick(48);
  assert.ok(e.nodes.filter((n,i) => Math.hypot(n.x-before[i].x,n.y-before[i].y)>4).length >= 5);
  const selected = e.nodes.find(n=>n.id==='humanoid');
  assert.ok(Math.hypot(selected.x-325,selected.y-230)<45);
  e.dispose();
});

for (const [width,height] of [[650,460],[780,530],[330,280],[306,250],[620,240],[270,250]]) {
  test(`V4 bounded collision-safe solved network ${width}x${height}`, () => {
    const e=create(width,height); e.settle();
    for (const n of e.visibleNodes) {
      assert.ok(n.x-n.width/2>=7 && n.x+n.width/2<=width-7, `horizontal ${n.id}`);
      assert.ok(n.y-n.height/2>=7 && n.y+n.height/2<=height-7, `vertical ${n.id}`);
      for (const other of e.visibleNodes) if(n!==other) {
        assert.ok(Math.abs(n.x-other.x)>=(n.width+other.width)/2+4 || Math.abs(n.y-other.y)>=(n.height+other.height)/2+4, `collision ${n.id}/${other.id}`);
      }
    }
    assert.ok(e.visibleNodes.length >= 4);
    if(width<400) assert.ok(e.visibleNodes.length<=4);
    e.dispose();
  });
}

test('V4 rapid centers, multi-step Back and resizing retain current state and identity', () => {
  const e=create(); const refs=e.nodes.slice(); e.settle();
  for(const id of ['humanoid','reducer','zhongda','unitree']) e.recenter(id);
  assert.equal(e.centerId,'unitree'); assert.equal(e.history.length,4);
  e.back(); assert.equal(e.centerId,'zhongda');
  const before=positions(e); e.resize({width:620,height:440});
  assert.deepEqual(positions(e),before);
  assert.equal(e.history.length,3); assert.ok(e.nodes.every((n,i)=>n===refs[i]));
  e.back(); assert.equal(e.centerId,'reducer'); e.back(); assert.equal(e.centerId,'humanoid'); e.back();
  assert.equal(e.centerId,'unitree'); assert.equal(e.history.length,0); e.dispose();
});

test('V4 hidden and reduced-motion lifecycle cannot drift; disposal is terminal', () => {
  const e=create(); e.settle(); e.setActivity({visible:false,reducedMotion:false});
  const before=positions(e); e.advance(500); assert.deepEqual(positions(e),before);
  e.setActivity({visible:true,reducedMotion:true}); e.recenter('humanoid'); e.settle();
  const reduced=positions(e); e.advance(1000); assert.deepEqual(positions(e),reduced);
  e.dispose(); e.setActivity({visible:true,reducedMotion:false}); e.advance(1500); assert.deepEqual(positions(e),reduced);
});

test('V4 responsive membership is connected and exploration reaches every demo node', () => {
  const e=create(306,250); const reachable=new Set();
  function visit() {
    reachable.add(e.centerId); e.settle();
    const ids=new Set(e.visibleNodes.map(n=>n.id));
    for(const n of e.visibleNodes) assert.ok(n.id===e.centerId || e.visibleEdges.some(l=>(l.source===n.id && ids.has(l.target)) || (l.target===n.id && ids.has(l.source))));
    for(const id of ids) if(!reachable.has(id)) {
      assert.ok(e.visibleNodes.some(n=>n.id===id),'traversal only uses mounted clickable nodes');
      e.recenter(id);visit();e.back();e.settle();
    }
  }
  visit();
  assert.equal(reachable.size,11); e.dispose();
});
