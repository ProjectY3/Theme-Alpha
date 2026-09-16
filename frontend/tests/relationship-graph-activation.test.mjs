import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const path='src/components/homepage-jawad/relationship-graph-activation.ts';
function load(path){
  assert.ok(existsSync(path),`missing production activation owner: ${path}`);
  const output=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const loaded={exports:{}};
  vm.runInNewContext(output,{module:loaded,exports:loaded.exports,URLSearchParams,require:id=>load(resolve(dirname(path),id)+'.ts')},{filename:path});
  return loaded.exports;
}
function harness(enabled=true){
  const events=[];
  const owner=load(path).createGraphActivation(id=>events.push(['focus',id]),enabled?id=>events.push(['open',id]):undefined);
  return {owner,events};
}
const click=(o,id,type='mouse')=>{o.pointer(type);o.click(id,true,1);};

function productionExpressions(file, predicate) {
  const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const found=[];
  function visit(node){if(predicate(node))found.push(node);ts.forEachChild(node,visit);}
  visit(source);return found.map(node=>node.getText(source));
}
function evaluateExpression(expression,context){
  const code=ts.transpileModule(`const value=(${expression});`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return vm.runInNewContext(`(()=>{${code};return value;})()`,context);
}
test('production graph-local pointer and keyboard focus cannot create a page-stage landing',()=>{
  const graph='src/components/homepage-jawad/relationship-graph.tsx';
  const attributes=name=>productionExpressions(graph,node=>ts.isJsxAttribute(node)&&node.name.getText()===name)
    .map(text=>text.slice(text.indexOf('{')+1,-1));
  const controller='src/components/homepage-jawad/jawad-stage-controller.tsx';
  const handlers=productionExpressions(controller,node=>ts.isVariableDeclaration(node)&&node.name.getText()==='handleAnnouncedAnchor')
    .map(text=>text.slice(text.indexOf('=')+1));
  assert.equal(handlers.length,2,'both reduced and normal motion navigation owners remain');
  const progress=load('src/components/homepage-jawad/jawad-stage-progress.ts');
  for(const mode of ['pointer','keyboard'])for(const embedding of [undefined,'secondary']){
    const landings=[],events=[];let hovered='other',focused=null;
    const stageHandler=evaluateExpression(handlers.at(-1),{resolveJawadAnchorTarget:progress.resolveJawadAnchorTarget,beginAnchorLanding:target=>landings.push(target)});
    const context={embedding,HOMEPAGE_LINK_FOCUS_EVENT:'theme-alpha:homepage-link-focus',
      CustomEvent:class {constructor(type,options){this.type=type;this.detail=options.detail;}},
      window:{dispatchEvent(event){events.push(event.type);stageHandler(event);}},
      n:{id:'stock:688047'},setHoveredNodeId:value=>{hovered=value;},setFocusedNodeId:value=>{focused=value;},
    };
    // Execute actual JSX capture then target focus callbacks, not a copied policy.
    for(const expression of attributes('onFocusCapture'))evaluateExpression(expression,context)({type:'focus',input:mode});
    for(const expression of attributes('onFocus'))evaluateExpression(expression,context)({type:'focus',input:mode});
    assert.deepEqual(landings,[],`${mode} graph focus must not navigate the page stage`);
    assert.deepEqual(events,[]);
    assert.equal(hovered,null);assert.equal(focused,'stock:688047');
    // A real announced page-navigation intent still reaches the existing owner.
    stageHandler({detail:'research-subjects'});
    assert.deepEqual(landings,[2]);
  }
});
test('desktop focus is immediate and repeated clicks are idempotent; double click opens once',()=>{
  const {owner:o,events:e}=harness();click(o,'a');assert.deepEqual(e,[['focus','a']]);
  click(o,'a');assert.equal(e.filter(x=>x[0]==='open').length,0);
  o.doubleClick('a',true);o.doubleClick('a',true);assert.equal(e.filter(x=>x[0]==='open').length,1);
});

test('native second click on vacated geometry still opens the original eligible stock without delaying inspection',()=>{
  const {owner:o,events:e}=harness();
  const origin={x:876,y:340};o.pointer('mouse');o.click('stock:a',true,1,origin,true);
  assert.deepEqual(e,[['focus','stock:a']],'single click remains synchronous');
  assert.equal(typeof o.backgroundClick,'function','missing moved-node gesture continuation');
  assert.equal(typeof o.backgroundPointer,'function','native background mousedown blurs the former node before dblclick');
  o.backgroundPointer('mouse',origin);o.leave(true);
  o.backgroundClick(2);
  o.backgroundDoubleClick(origin,2,true,id=>id==='stock:a');
  assert.deepEqual(e,[['focus','stock:a'],['open','stock:a']]);
  o.backgroundDoubleClick(origin,2,true,()=>true);
  assert.equal(e.filter(x=>x[0]==='open').length,1);
});

test('moved-node continuation rejects unrelated position, blank first click, invalid identity, synthetic events and stale modality/focus',()=>{
  for(const invalidate of ['position','blank','ineligible','untrusted','detail','leave','reset','touch','keyboard','other-node']){
    const {owner:o,events:e}=harness();const origin={x:876,y:340};
    o.pointer('mouse');o.click('a',true,1,origin,true);
    assert.equal(typeof o.backgroundClick,'function');
    if(invalidate==='blank')o.backgroundClick(1);
    if(invalidate==='leave')o.leave();
    if(invalidate==='reset')o.reset();
    if(invalidate==='touch')o.pointer('touch');
    if(invalidate==='keyboard')o.key('a',true,' ',false);
    if(invalidate==='other-node')o.click('b',true,2,origin);
    o.backgroundDoubleClick(invalidate==='position'?{x:900,y:340}:origin,invalidate==='detail'?1:2,invalidate!=='untrusted',()=>invalidate!=='ineligible');
    assert.equal(e.some(x=>x[0]==='open'),false,invalidate);
  }
});

test('viewport continuation delegates only background native double clicks with current visible route eligibility',()=>{
  const graph=readFileSync('src/components/homepage-jawad/relationship-graph.tsx','utf8');
  assert.match(graph,/backgroundDoubleClick/,'viewport must own the native background continuation');
  assert.match(graph,/event\.isTrusted/);
  assert.match(graph,/frame\.visibleIds\.has\(id\).*navigation\?\.destinations\.has\(id\)/);
  assert.doesNotMatch(readFileSync(path,'utf8'),/setTimeout|setInterval/,'no delayed single-click timer');
});

test('actual JSX pointerdown → node blur → background click2/dblclick preserves only the native moved-node gesture',()=>{
  const file='src/components/homepage-jawad/relationship-graph.tsx';
  const handlers=marker=>Object.fromEntries(productionExpressions(file,node=>ts.isJsxAttribute(node)
    && node.name.getText().startsWith('on') && node.parent.properties.some(a=>a.name?.getText()===marker))
    .map(text=>[text.slice(0,text.indexOf('=')),text.slice(text.indexOf('{')+1,-1)]));
  const nodeHandlers=handlers('data-node-id'),viewportHandlers=handlers('data-relationship-viewport');
  const backgroundFunction=productionExpressions(file,n=>ts.isFunctionDeclaration(n)&&n.name?.text==='isGestureBackground')[0];
  assert.ok(backgroundFunction,'actual background target guard required');
  class Element {
    constructor(kind){this.kind=kind;}
    closest(selector){return selector==='[data-node-id]'?(this.kind==='node'?this:null):this.kind==='background'?null:this;}
  }
  for(const mode of ['normal','reduced'])for(const second of ['background','control','leave','ineligible']){
    const {owner:o,events:e}=harness();let focused='a';
    const context={Element,isGestureBackground:evaluateExpression(backgroundFunction,{Element}),activation:{current:o},
      n:{id:'a'},eligible:true,navigation:{destinations:new Map([['a','/stocks/000001']])},
      frame:{visibleIds:new Set(second==='ineligible'?[]:['a'])},setFocusedNodeId:v=>{focused=v;},activate(){throw Error('optional-navigation branch');}};
    const run=(h,name,event)=>evaluateExpression(h[name],context)(event);
    const event={target:new Element('node'),pointerType:'mouse',clientX:876,clientY:340,detail:1,isTrusted:true};
    run(nodeHandlers,'onPointerDown',event);run(nodeHandlers,'onClick',event);
    assert.deepEqual(e,[['focus','a']],`${mode}: immediate single inspection retained`);
    const background={...event,target:new Element(second==='control'?'control':'background'),detail:2};
    run(viewportHandlers,'onPointerDown',background);run(nodeHandlers,'onBlur',{});
    assert.equal(focused,null);
    if(second==='leave')run(viewportHandlers,'onPointerLeave',{});
    run(viewportHandlers,'onClick',background);run(viewportHandlers,'onDoubleClick',background);
    assert.equal(e.filter(x=>x[0]==='open').length,second==='background'?1:0,`${mode}/${second}`);
  }
});

test('actual JSX same-point replacement node cannot steal the first native double-click identity',()=>{
  const file='src/components/homepage-jawad/relationship-graph.tsx';
  const handlers=Object.fromEntries(productionExpressions(file,node=>ts.isJsxAttribute(node)
    && node.name.getText().startsWith('on') && node.parent.properties.some(a=>a.name?.getText()==='data-node-id'))
    .map(text=>[text.slice(0,text.indexOf('=')),text.slice(text.indexOf('{')+1,-1)]));
  for(const scenario of ['replacement','moved-pointer','revoked','untrusted','invalid-first','reset','real-leave','touch']){
    const {owner:o,events:e}=harness();
    const context={activation:{current:o},n:{id:'a'},eligible:true,visible:true,navigation:{destinations:new Map([['a','/stocks/000001'],['b','/stocks/000002']])},frame:{visibleIds:new Set(['a','b'])},setFocusedNodeId(){},activate(){throw Error('unexpected branch');}};
    const run=(name,event)=>evaluateExpression(handlers[name],context)(event);
    const first={pointerType:'mouse',clientX:277,clientY:364,detail:1,isTrusted:true};
    if(scenario==='invalid-first')context.eligible=false;
    run('onPointerDown',first);run('onClick',first);assert.deepEqual(e,[['focus','a']]);
    context.n={id:'b'};context.eligible=true;
    const second={...first,clientX:scenario==='moved-pointer'?350:277,detail:2,isTrusted:scenario!=='untrusted'};
    if(scenario==='reset')o.reset();
    if(scenario==='real-leave')o.leave();
    if(scenario==='touch')second.pointerType='touch';
    run('onPointerDown',second);run('onBlur',{});run('onClick',second);
    if(scenario==='revoked')context.frame.visibleIds.delete('a');
    run('onDoubleClick',second);
    assert.deepEqual(e.filter(x=>x[0]==='open'),scenario==='replacement'?[['open','a']]:[],scenario);
    if(scenario==='replacement')assert.equal(e.some(x=>x[0]==='focus'&&x[1]==='b'),false,'native click2 is not a new single-click inspection');
  }
});

test('native continuation has a finite four-pixel boundary and cannot invent an initial eligible identity',()=>{
  for(const [dx,initialEligible,expected]of [[4,true,1],[4.001,true,0],[Number.NaN,true,0],[0,false,0]]){
    const {owner:o,events:e}=harness();const point={x:100,y:100};
    o.pointer('mouse',point);o.click('a',initialEligible,1,point,true);
    const next={x:100+dx,y:100};o.pointer('mouse',next);o.leave(true);o.click('b',true,2,next,true);
    o.doubleClick('b',true,{...next,detail:2,trusted:true,eligible:()=>true});
    assert.equal(e.filter(x=>x[0]==='open').length,expected);
    assert.ok(e.filter(x=>x[0]==='open').every(x=>x[1]==='a'));
  }
});

test('actual activation lifecycle retains pending/destination guards and clears sequence on owner replacement',()=>{
  const effects=productionExpressions('src/components/homepage-jawad/relationship-graph.tsx',node=>ts.isArrowFunction(node)&&node.body.getText().includes('activation.current = createGraphActivation'));
  assert.equal(effects.length,1);
  for(const pending of [false,true])for(const supported of [false,true]){
    const events=[],activation={current:null};const navigation={pending,destinations:new Map(supported?[['a','/stocks/000001']]:[]),open:(href,id)=>events.push([href,id])};
    const setup=evaluateExpression(effects[0],{activation,navigation,activate(){},createGraphActivation:load(path).createGraphActivation});
    const cleanup=setup();const o=activation.current,p={x:1,y:2};
    o.pointer('mouse',p);o.click('a',true,1,p,true);o.pointer('mouse',p);o.leave(true);o.click('b',true,2,p,true);
    o.doubleClick('b',true,{...p,detail:2,trusted:true,eligible:()=>true});
    assert.equal(events.length,!pending&&supported?1:0);
    cleanup();assert.equal(activation.current,null);
    const nextCleanup=setup();activation.current.doubleClick('a',true,{...p,detail:2,trusted:true,eligible:()=>true});
    assert.equal(events.length,!pending&&supported?1:0,'fresh owner cannot inherit an earlier sequence');nextCleanup();
  }
});
test('touch initial center is not armed, second same tap opens; compatibility double click cannot duplicate',()=>{
  const {owner:o,events:e}=harness();click(o,'initial','touch');assert.equal(e.length,1);
  click(o,'initial','touch');o.doubleClick('initial',true);
  assert.deepEqual(e,[['focus','initial'],['focus','initial'],['open','initial']]);
});

test('actual viewport preserves touch arm across normal contact-end leave before the next click',()=>{
  const graph='src/components/homepage-jawad/relationship-graph.tsx';
  const expression=productionExpressions(graph,node=>ts.isJsxAttribute(node)&&node.name.getText()==='onPointerLeave')[0];
  const {owner:o,events:e}=harness();
  const leave=evaluateExpression(expression.slice(expression.indexOf('{')+1,-1),{activation:{current:o}});
  // Actual Chrome order: pointerdown, pointerup, pointerout/leave, then click.
  for(let i=0;i<2;i++){o.pointer('touch');leave({pointerType:'touch',buttons:0,relatedTarget:{window:true},nativeEvent:{relatedTarget:null}});o.click('a',true,1);}
  assert.deepEqual(e.filter(x=>x[0]==='open'),[['open','a']]);
});

test('actual viewport cancels stale arm for mouse exit, active touch exit and pointer cancel',()=>{
  const graph='src/components/homepage-jawad/relationship-graph.tsx';
  const attr=name=>productionExpressions(graph,node=>ts.isJsxAttribute(node)&&node.name.getText()===name)
    .map(text=>text.slice(text.indexOf('{')+1,-1));
  for(const [attribute,event]of [['onPointerLeave',{pointerType:'mouse',buttons:0,relatedTarget:null}],['onPointerLeave',{pointerType:'touch',buttons:1,relatedTarget:null}],['onPointerLeave',{pointerType:'touch',buttons:0,relatedTarget:{},nativeEvent:{relatedTarget:{}}}],['onPointerCancel',{pointerType:'touch'}]]){
    const {owner:o,events:e}=harness();click(o,'a','touch');
    const callbacks=attr(attribute);assert.equal(callbacks.length,1,attribute);
    evaluateExpression(callbacks[0],{activation:{current:o}})(event);
    click(o,'a','touch');assert.deepEqual(e.filter(x=>x[0]==='open'),[],attribute);
  }
});
test('different touch node and explicit reset require a fresh first activation',()=>{
  const {owner:o,events:e}=harness();click(o,'a','touch');click(o,'b','touch');assert.equal(e.length,2);
  o.reset();click(o,'b','touch');assert.equal(e.length,3);click(o,'b','touch');assert.equal(e.at(-1)[0],'open');
});
test('keyboard first Enter/Space inspect; subsequent Enter opens; repeats and synthesized clicks do not duplicate',()=>{
  for(const first of ['Enter',' ']){
    const {owner:o,events:e}=harness();assert.equal(o.key('a',true,first,false),true);
    o.click('a',true,0);o.key('a',true,'Enter',true);assert.deepEqual(e,[['focus','a']]);
    o.key('a',true,'Enter',false);o.click('a',true,0);o.key('a',true,'Enter',true);
    assert.deepEqual(e,[['focus','a'],['focus','a'],['open','a']]);
    assert.equal(o.key('a',true,'Tab',false),false);
  }
});
test('focus/hover cannot arm; pointer modality changes do not inherit keyboard arm',()=>{
  const {owner:o,events:e}=harness();o.key('a',true,'Enter',false);click(o,'a','touch');assert.equal(e.length,2);
  o.reset();o.doubleClick('a',false);assert.equal(e.some(x=>x[0]==='open'),false);
});
test('semantic nodes never navigate; absent optional owner preserves inspection',()=>{
  for(const enabled of [true,false]){
    const {owner:o,events:e}=harness(enabled);
    o.pointer('touch');o.click('semantic',false,1);o.pointer('touch');o.click('semantic',false,1);
    o.doubleClick('semantic',false);o.key('semantic',false,'Enter',false);o.key('semantic',false,'Enter',false);
    assert.equal(e.some(x=>x[0]==='open'),false);
    if(!enabled){click(o,'a','touch');click(o,'a','touch');o.doubleClick('a',true);assert.equal(e.some(x=>x[0]==='open'),false);}
  }
});
test('route allowlist requires DTO STOCK, supported catalog code and valid canonical identity',()=>{
  const {buildGraphStockDestinations}=load(path);
  const dto={stocks:[{code:'000001',available:true},{code:'000002',available:true},{code:'000003',available:false}],graph:{nodes:[
    {id:'opaque-a',type:'STOCK',entity_id:'000001'},{id:'opaque-b',type:'STOCK',entity_id:'000002'},
    {id:'stock:999999',type:'STOCK',entity_id:'999999'},{id:'theme',type:'INDUSTRY',entity_id:'000001'},
    {id:'bad',type:'STOCK',entity_id:'../000001'},{id:'prototype',type:'company',entity_id:'000001'},
    {id:'unavailable',type:'STOCK',entity_id:'000003'},
  ]}};
  for(const locale of ['zh','en'])for(const date of [null,'2026-09-09']){
    const route={mode:'provider',code:null,date,theme:'主题 A',locale,inspect:'2026-09-08'};
    const map=buildGraphStockDestinations(dto,route);
    assert.deepEqual([...map.keys()],['opaque-a','opaque-b']);
    for(const [id,code] of [['opaque-a','000001'],['opaque-b','000002']]){
      const url=new URL(map.get(id),'http://local.invalid');assert.equal(url.pathname,`/stocks/${code}`);
      assert.equal(url.searchParams.get('lang'),locale);assert.equal(url.searchParams.get('theme'),'主题 A');
      assert.equal(url.searchParams.get('date'),date);assert.equal(url.searchParams.has('inspect'),false);
    }
  }
});
test('leaving the node clears stale tap/key arm without opening on later native focus',()=>{
  const {owner:o,events:e}=harness();click(o,'a','touch');
  assert.equal(typeof o.leave,'function');o.leave();click(o,'a','touch');
  assert.equal(e.some(x=>x[0]==='open'),false);
});
test('actual component delegates events and reset to tested owner; optional navigation wires through lazy Homepage only',()=>{
  const read=p=>readFileSync('src/components/'+p,'utf8');
  const graph=read('homepage-jawad/relationship-graph.tsx');
  assert.match(graph,/createGraphActivation/);assert.match(graph,/onDoubleClick=/);assert.match(graph,/onKeyDown=/);assert.match(graph,/onPointerDown=/);
  assert.match(graph,/\.reset\(\)/);
  for(const file of ['homepage-jawad/jawad-homepage.tsx','homepage-jawad/lazy-relationship-graph.tsx'])assert.match(read(file),/navigation/);
  const home=read('byod/provider-homepage.tsx');assert.match(home,/buildGraphStockDestinations/);assert.match(home,/router\.push/);
  assert.doesNotMatch(read('byod/local-relationship.tsx'),/navigation=/);
});

test('real navigation pending pauses frame production, then ordinary motion resumes with lifecycle cleanup',()=>{
  const expressions=productionExpressions('src/components/homepage-jawad/relationship-graph.tsx',node=>ts.isArrowFunction(node)&&node.body.getText().includes('function draw(time: number)'));
  assert.equal(expressions.length,1);
  for(const pending of [true,false]){
    const scheduled=[],cancelled=[],activity=[];
    const effect=evaluateExpression(expressions[0],{
      reducedRef:{current:false},reducedMotion:false,navigation:{pending},
      engineRef:{current:{advance:()=>true,setActivity:x=>activity.push(x),settle(){}}},viewportRef:{current:{}},
      snapshot:()=>({}),setFrame(){},requestAnimationFrame:fn=>{scheduled.push(fn);return scheduled.length;},cancelAnimationFrame:id=>cancelled.push(id),
      document:{hidden:false,addEventListener(){},removeEventListener(){}},
      IntersectionObserver:class{constructor(fn){this.fn=fn;}observe(){this.fn([{isIntersecting:true}]);}disconnect(){}},
    });
    const cleanup=effect();
    assert.equal(scheduled.length>0,!pending,'pending navigation must not compete with continuous React frame updates');
    assert.equal(activity.at(-1).visible,!pending);
    cleanup();assert.ok(cancelled.length>0);
  }
  const graph=readFileSync('src/components/homepage-jawad/relationship-graph.tsx','utf8');
  assert.match(graph,/\[presentation, reducedMotion, navigation\?\.pending\]/,'failure/cancel/Back resume via pending lifecycle');
  const home=readFileSync('src/components/byod/provider-homepage.tsx','utf8');
  assert.match(home,/pending:isNavigating/,'use actual router transition, not a timer or permanent animation disable');
});
