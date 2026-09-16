import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';

test('actual RM landing waits for owned loading content, settles once ready, and respects manual cancellation',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),callbacks=new Map();
  function visit(n){if(ts.isVariableDeclaration(n)&&['reconcileAnchorLanding','releaseReducedAnchor'].includes(n.name.getText(tree))&&!callbacks.has(n.name.getText(tree)))callbacks.set(n.name.getText(tree),n.initializer.getText(tree));ts.forEachChild(n,visit);}visit(tree);
  for(const cancelled of [false,true]){
    const run=new Function('cancelled',ts.transpileModule(`
      let pendingAnchorTarget=2,reducedAnchorTarget=2,reducedRefreshFrame=null,ready=false,settled=0;
      const positions=[],queued=[];
      const isReducedContentPending=()=>!ready;
      const reducedMotionTrigger={start:0,end:1000,scroll(value){if(value!==undefined)positions.push(value);return 1000;},update(){}};
      const applyReducedMotionStage=()=>{},resolveAnchorScrollTarget=()=>ready?1600:1000;
      const announceStageSettled=()=>{settled++;return false;},queueMicrotask=fn=>queued.push(fn),cancelAnimationFrame=()=>{};
      const reconcileAnchorLanding=${callbacks.get('reconcileAnchorLanding')};
      const releaseReducedAnchor=${callbacks.get('releaseReducedAnchor')};
      reconcileAnchorLanding();while(queued.length)queued.shift()();
      const waiting={pending:pendingAnchorTarget,settled};
      if(cancelled)releaseReducedAnchor({isTrusted:true,type:'wheel'});
      ready=true;reconcileAnchorLanding();while(queued.length)queued.shift()();
      reconcileAnchorLanding();while(queued.length)queued.shift()();
      return {waiting,pending:pendingAnchorTarget,settled,positions};
    `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
    const result=run(cancelled);
    assert.deepEqual(result.waiting,{pending:2,settled:0});
    assert.equal(result.pending,null);assert.equal(result.settled,cancelled?0:1);
    assert.equal(result.positions.filter(x=>x===1600).length,cancelled?0:1);
  }
});

test('actual reduced readiness distinguishes loading, lazy pending, valid empty graph and terminal errors',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let expression;
  function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='isReducedContentPending')expression=n.initializer.getText(tree);ts.forEachChild(n,visit);}visit(tree);
  assert.ok(expression);
  for(const [state,activated,alert,expected]of [['loading',null,false,true],['data','false',false,true],['data','true',false,false],['data','false',true,false],['error',null,false,false],['data',null,false,false]]){
    const zone=activated===null?null:{dataset:{relationshipGraphActivated:activated},querySelector:()=>alert?{}:null};
    const root={closest:()=>({dataset:{requestState:state}})},evidencePlane={querySelector:()=>zone};
    const run=new Function('root','evidencePlane',`return (${ts.transpileModule(expression,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText.trim().replace(/;$/,'')})();`);
    assert.equal(run(root,evidencePlane),expected,`${state}/${activated}/${alert}`);
  }
});

test('actual reduced ready observer is narrow, handles error-only attributes, and cannot revive cancelled intent',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let expression;
  function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='reducedContentObserver')expression=n.initializer.getText(tree);ts.forEachChild(n,visit);}visit(tree);
  assert.ok(expression);
  const run=new Function(ts.transpileModule(`
    let pendingAnchorTarget=2,ready=false,scheduled=0,callback,zone=null;
    const homepage={},evidencePlane={querySelector:()=>zone},root={closest:()=>homepage},observations=[];
    const scheduleReducedRefresh=()=>scheduled++,isReducedContentPending=()=>!ready;
    class MutationObserver {observe(target,options){observations.push(options);}disconnect(){this.disconnected=true;}constructor(fn){callback=fn;}}
    const observer=${expression};
    callback();const loading=scheduled;
    ready=true;callback();const errorOnly=scheduled;
    pendingAnchorTarget=null;zone={};callback();const cancelled=scheduled;
    observer.disconnect();return {loading,errorOnly,cancelled,observations,disconnected:observer.disconnected};
  `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  const result=run();assert.equal(result.loading,0);assert.equal(result.errorOnly,1);assert.equal(result.cancelled,1);assert.equal(result.disconnected,true);
  assert.deepEqual(result.observations,[{attributes:true,attributeFilter:['data-request-state']},{childList:true},{attributes:true,attributeFilter:['data-relationship-graph-activated'],childList:true}]);
  const reduced=source.slice(source.indexOf('if (reduceMotion)'),source.indexOf('const timelineStage'));
  assert.match(reduced,/reducedContentObserver\.disconnect\(\)/);
  assert.doesNotMatch(source.slice(source.indexOf('const timelineStage')),/new MutationObserver/);
});

test('low-height explicit Stage3 lands on measured content rather than the outer stage boundary',async()=>{
  const code=ts.transpileModule(readFileSync('src/components/homepage-jawad/jawad-stage-progress.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const api=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  assert.equal(typeof api.resolveJawadContentLanding,'function','explicit landing needs measured content geometry');
  const resolve=api.resolveJawadContentLanding;
  const input={stage:2,lowHeightReflow:true,rangeTarget:1000,contentDocumentTop:1320,scrollMargin:80,maxScroll:1500};
  assert.equal(resolve(input),1240);
  assert.equal(resolve({...input,contentDocumentTop:1440}),1360,'layout changes must be measured, not a fixed correction');
  assert.equal(resolve({...input,maxScroll:1100}),1100);
  assert.equal(resolve({...input,contentDocumentTop:null}),1000,'lazy content keeps the range fallback until mounted');
  assert.equal(resolve({...input,lowHeightReflow:false}),1000);
  assert.equal(resolve({...input,stage:1}),1000,'Stage2 range and Sphere timing are unchanged');
});

test('both motion paths use measured explicit landing and reduced mode observes lazy layout completion',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  assert.match(source,/const resolveAnchorScrollTarget/);
  const reduced=source.slice(source.indexOf('if (reduceMotion)'),source.indexOf('const timelineStage'));
  assert.match(reduced,/resolveAnchorScrollTarget\(/);
  assert.match(reduced,/observeReadingLayout\(/);
  assert.match(source,/const observeReadingLayout[\s\S]*new ResizeObserver/);
  assert.match(reduced,/\.disconnect\(\)/);
  const normal=source.slice(source.indexOf('const settleAnchorAtCurrentRange'),source.indexOf('const sampleAnchorStability'));
  assert.match(normal,/resolveAnchorScrollTarget\(/);
});

test('normal Back retains a one-shot pending content landing after the range has already settled',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  assert.match(source,/let pendingContentLanding = false/);
  assert.match(source,/if \(pendingContentLanding && evidencePlane\.querySelector/);
  assert.match(source,/beginAnchorLanding\(2\)/);
});

test('trusted reduced manual input cancels pending anchor work instead of reviving it on refresh',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const release=source.slice(source.indexOf('const releaseReducedAnchor'),source.indexOf('root.addEventListener("wheel", releaseReducedAnchor'));
  assert.match(release,/pendingAnchorTarget = null/);
  assert.match(release,/cancelAnimationFrame\(reducedRefreshFrame\)/);
  const finish=source.slice(source.indexOf('const finishReducedRefresh'),source.indexOf('ScrollTrigger.addEventListener("refreshInit", beginReducedRefresh)'));
  assert.doesNotMatch(finish,/reducedAnchorTarget \?\? reducedActiveStage/,'passive refresh must not create a new anchor after manual takeover');
});

test('actual reduced cancellation callbacks cannot enqueue a stale landing after trusted input',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),callbacks=new Map();
  function visit(node){if(ts.isVariableDeclaration(node)&&['releaseReducedAnchor','finishReducedRefresh'].includes(node.name.getText(tree)))callbacks.set(node.name.getText(tree),node.initializer.getText(tree));ts.forEachChild(node,visit);}visit(tree);
  assert.equal(callbacks.size,2);
  const run=new Function(ts.transpileModule(`
    let reducedAnchorTarget=2,pendingAnchorTarget=2,reducedActiveStage=2,reducedRefreshFrame=42,reducedRefreshing=true,reducedDisposed=false;
    const canceled=[],queued=[];let landed=0;
    const cancelAnimationFrame=id=>canceled.push(id),queueMicrotask=fn=>queued.push(fn),reconcileAnchorLanding=()=>landed++;
    const releaseReducedAnchor=${callbacks.get('releaseReducedAnchor')};
    const finishReducedRefresh=${callbacks.get('finishReducedRefresh')};
    releaseReducedAnchor({isTrusted:false});
    if(reducedAnchorTarget!==2)throw Error('untrusted input must not cancel');
    releaseReducedAnchor({isTrusted:true});finishReducedRefresh();queued.forEach(fn=>fn());
    return {reducedAnchorTarget,pendingAnchorTarget,reducedRefreshFrame,canceled,landed};
  `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  assert.deepEqual(run(),{reducedAnchorTarget:null,pendingAnchorTarget:null,reducedRefreshFrame:null,canceled:[42],landed:0});
});

const ownerPath='src/components/homepage-jawad/jawad-stage-foreground.ts';
async function load(){
  assert.ok(existsSync(ownerPath),'expected one synchronous stage foreground owner');
  const code=ts.transpileModule(readFileSync(ownerPath,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
function planes(){
  const document={activeElement:null};
  return [0,1,2].map(()=>{
    const attributes=new Map();
    const element={ownerDocument:document,inert:false,style:{visibility:'',pointerEvents:'',transform:'translateX(2px)',opacity:'0.8'},getAttribute:n=>attributes.get(n)??null,setAttribute:(n,v)=>attributes.set(n,v),removeAttribute:n=>attributes.delete(n),contains:e=>e===element||e?.parent===element};
    return element;
  });
}
test('one active foreground is visible, interactive and exposed to assistive technology synchronously',async()=>{
  const {createJawadStageForegroundOwner}=await load(),elements=planes(),owner=createJawadStageForegroundOwner(elements);
  for(const active of [0,1,2,1,0]){
    owner.apply(active);
    elements.forEach((element,index)=>{
      assert.equal(element.inert,index!==active);
      assert.equal(element.style.visibility,index===active?'visible':'hidden');
      assert.equal(element.style.pointerEvents,index===active?'auto':'none');
      assert.equal(element.getAttribute('aria-hidden'),index===active?'false':'true');
    });
  }
});
test('ownership never rewrites continuous visual transform, opacity or layout',async()=>{
  const {createJawadStageForegroundOwner}=await load(),elements=planes(),owner=createJawadStageForegroundOwner(elements);
  owner.apply(1);
  for(const element of elements){assert.equal(element.style.transform,'translateX(2px)');assert.equal(element.style.opacity,'0.8');}
});
test('focus leaves an inactive foreground before it is aria-hidden, but external rail focus is retained',async()=>{
  const {createJawadStageForegroundOwner}=await load(),elements=planes(),owner=createJawadStageForegroundOwner(elements),doc=elements[0].ownerDocument;
  let blurred=0;
  doc.activeElement={parent:elements[0],blur(){assert.notEqual(elements[0].getAttribute('aria-hidden'),'true');blurred++;doc.activeElement=null;}};
  owner.apply(1);assert.equal(blurred,1);
  const rail={blur(){throw new Error('do not steal rail focus');}};doc.activeElement=rail;
  owner.apply(2);assert.equal(doc.activeElement,rail);
});
test('cleanup restores original visibility, pointer, inert and ARIA attributes',async()=>{
  const {createJawadStageForegroundOwner}=await load(),elements=planes();
  elements[1].style.visibility='collapse';elements[1].style.pointerEvents='inherit';elements[1].inert=true;elements[1].setAttribute('aria-hidden','false');
  const owner=createJawadStageForegroundOwner(elements);owner.apply(2);owner.restore();
  assert.equal(elements[0].getAttribute('aria-hidden'),null);assert.equal(elements[0].style.visibility,'');assert.equal(elements[0].style.pointerEvents,'');assert.equal(elements[0].inert,false);
  assert.equal(elements[1].getAttribute('aria-hidden'),'false');assert.equal(elements[1].style.visibility,'collapse');assert.equal(elements[1].style.pointerEvents,'inherit');assert.equal(elements[1].inert,true);
});
test('fresh owners and repeated same-stage publication require no animation callback',async()=>{
  const {createJawadStageForegroundOwner}=await load();
  for(let mount=0;mount<10;mount++){
    const elements=planes(),owner=createJawadStageForegroundOwner(elements);
    owner.apply(1);elements[0].style.visibility='visible';owner.apply(1);
    assert.equal(elements[0].style.visibility,'hidden');assert.equal(elements[1].inert,false);owner.restore();
  }
});
test('normal and reduced controller paths publish foreground ownership before the same rail truth',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  assert.match(source,/const publishActiveStage[\s\S]*?foregroundOwner\.apply\(activeStage\);\s*setJawadRailActiveStage\(activeStage\);/);
  assert.equal((source.match(/setJawadRailActiveStage\(/g)??[]).length,1,'every controller rail publication uses the same foreground owner');
  const reduced=source.slice(source.indexOf('if (reduceMotion)'),source.indexOf('const timelineStage'));
  assert.match(reduced,/publishActiveStage\(activeStage\)/);
  assert.match(source,/foregroundOwner\.restore\(\)/);
});
test('normal ownership commits after all timeline children, never before the hero autoAlpha child',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const config=source.slice(source.indexOf('const timeline = gsap.timeline('),source.indexOf('          timeline\n'));
  assert.match(config,/onUpdate:[\s\S]*publishActiveStage\(resolveJawadRailStageAuthority\(/,'timeline-level onUpdate is the last semantic commit after child tweens');
  const children=source.slice(source.indexOf('          timeline\n'),source.indexOf('let anchorSampleFrame'));
  assert.doesNotMatch(children,/onUpdate:/,'a child cannot publish before a later autoAlpha child rewrites visibility');
});

test('reduced motion reconciles its current stage after viewport and media rebuild, with cleanup',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const reduced=source.slice(source.indexOf('if (reduceMotion)'),source.indexOf('const timelineStage'));
  assert.match(reduced,/let reducedActiveStage/);
  assert.match(reduced,/pendingAnchorTarget = reducedAnchorTarget \?\? reducedActiveStage/);
  assert.match(reduced,/reducedAnchorTarget = null/,'manual navigation relinquishes remembered anchor');
  assert.match(reduced,/window\.addEventListener\("resize", handleReducedResize\)/);
  assert.match(reduced,/window\.removeEventListener\("resize", handleReducedResize\)/);
  assert.match(reduced,/cancelAnimationFrame\(reducedRefreshFrame\)/);
  assert.match(reduced,/!reducedRefreshing/,'refresh transient scroll is not manual intent');
  assert.match(reduced,/ScrollTrigger\.addEventListener\("refreshInit", beginReducedRefresh\)/);
  assert.match(reduced,/ScrollTrigger\.removeEventListener\("refresh", finishReducedRefresh\)/);
});

function controllerProperties(name){
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found=[];
  function visit(n){if(ts.isPropertyAssignment(n)&&n.name.getText(tree)===name)found.push(n.initializer.getText(tree));ts.forEachChild(n,visit);}visit(tree);
  return found;
}

test('I3 both actual refresh callbacks restore expanded Stage3 owner without a scroll or user input',async()=>{
  const refreshes=controllerProperties('onRefresh');
  assert.equal(refreshes.length,2,'Normal and Reduced must commit restored physical scroll after GSAP refresh');
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-progress.ts','utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const api=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const {createJawadStageForegroundOwner}=await load();
  for(const callback of refreshes){
    for(const [width,evidenceEntry] of [[720,1613],[719,1613],[720,1613],[769,2100],[390,1900],[720,1613]]){
      const r=api.createJawadReadingRanges({start:0,focusEntry:881,focusBottom:1537.48,evidenceEntry,viewportHeight:450,bottomInset:32});
      const elements=planes(),owner=createJawadStageForegroundOwner(elements);owner.apply(0);
      let active=0,pose=null;const scroll=2644;
      const publishActiveStage=stage=>{active=stage;owner.apply(stage);};
      const renderStageProgress=p=>{pose=api.resolveJawadStageMotion(p);};
      const applyReducedMotionStage=p=>{renderStageProgress(p);publishActiveStage(pose.activeStageProgress);};
      const fn=new Function('readingRanges','anchorOwnership','resolveJawadReadingProgress','resolveJawadAnchorOwnedProgress','resolveJawadStageMotion','renderStageProgress','publishActiveStage','applyReducedMotionStage','normalRefreshScroll',`return ${ts.transpileModule(callback,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText}`)(r,null,api.resolveJawadReadingProgress,api.resolveJawadAnchorOwnedProgress,api.resolveJawadStageMotion,renderStageProgress,publishActiveStage,applyReducedMotionStage,null);
      fn({scroll(...args){assert.equal(args.length,0,'refresh must not relocate expanded reading');return scroll;}});
      assert.equal(active,2,`width${width}`);assert.equal(pose.evidenceProgress,1);
      assert.equal(elements[2].inert,false);assert.equal(elements[2].style.visibility,'visible');
    }
  }
});

test('I3 actual media-rebuild anchor initializers do not reacquire a released hash at the reading tail',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found=new Map();
  function visit(n){if(ts.isVariableDeclaration(n)&&['pendingAnchorTarget','anchorOwnership'].includes(n.name.getText(tree)))found.set(n.name.getText(tree),n.initializer.getText(tree));ts.forEachChild(n,visit);}visit(tree);
  assert.equal(found.size,2);
  for(const [name,initializer] of found){
    const run=new Function('restoringMedia','window','performance','resolveJawadAnchorTarget','createJawadAnchorOwnership',`return ${initializer}`);
    const args=[{location:{hash:'#research-subjects'}},{now:()=>0},()=>2,target=>target===null?null:{target}];
    assert.equal(run(true,...args),null,`${name} must preserve manual tail on media rebuild`);
    assert.notEqual(run(false,...args),null,'first mount still accepts explicit deep link');
  }
});

test('I3 refresh guards use owned lifecycle flags with matching cleanup, not untyped global state',()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  assert.doesNotMatch(source,/ScrollTrigger\.isRefreshing/);
  assert.match(source,/if \(reducedRefreshing\) return/);
  assert.match(source,/if \(normalRefreshing\) return/);
  for(const [event,handler] of [['refreshInit','beginNormalRefresh'],['refresh','finishNormalRefresh']]){
    assert.ok(source.includes(`ScrollTrigger.addEventListener("${event}", ${handler})`));
    assert.ok(source.includes(`ScrollTrigger.removeEventListener("${event}", ${handler})`));
  }
});

test('I3 Normal actual refresh lifecycle restores scroll lost by matchMedia last-trigger teardown',async()=>{
  const source=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const tree=ts.createSourceFile('controller.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found=new Map();
  function visit(n){if(ts.isVariableDeclaration(n)&&['beginNormalRefresh','finishNormalRefresh'].includes(n.name.getText(tree)))found.set(n.name.getText(tree),n.initializer.getText(tree));ts.forEachChild(n,visit);}visit(tree);
  assert.equal(found.size,2);
  const normalRefresh=controllerProperties('onRefresh')[1];
  const progressSource=readFileSync('src/components/homepage-jawad/jawad-stage-progress.ts','utf8');
  const code=ts.transpileModule(progressSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const api=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const {createJawadStageForegroundOwner}=await load();
  for(const [before,maxScroll,expected] of [[2644,2915,2644],[2644,2644,2644],[2644,2450,2450],[0,2915,0]]){
    const elements=planes(),owner=createJawadStageForegroundOwner(elements);owner.apply(before===0?0:2);
    let blurred=0;
    const focused={parent:elements[2],blur(){blurred++;}};
    if(before) elements[0].ownerDocument.activeElement=focused;
    let pose=null,active=before===0?0:2;const publications=[];
    const run=new Function('api','renderStageProgress','publishActiveStage','before','maxScroll','releaseFocus',ts.transpileModule(`
      let normalRefreshing=false,normalRefreshScroll=null,physical=before;
      const writes=[],window={get scrollY(){return physical;},innerHeight:450};
      const document={documentElement:{scrollHeight:maxScroll+450}};
      const {resolveJawadReadingProgress,resolveJawadAnchorOwnedProgress,resolveJawadStageMotion}=api;
      const readingRanges=api.createJawadReadingRanges({start:0,focusEntry:881,focusBottom:1537.48,evidenceEntry:2100,viewportHeight:450,bottomInset:32});
      const anchorOwnership=null;
      const begin=${found.get('beginNormalRefresh')},finish=${found.get('finishNormalRefresh')},refresh=${normalRefresh};
      const instance={scroll(value){if(arguments.length){writes.push(value);physical=value;}return physical;}};
      // Installed GSAP matchMedia kills the last trigger (scroll.rec=0).
      // refreshInit still observes the real reading offset. _refreshAll then
      // sets the scroller to zero and has no recorded value to restore.
      begin();physical=0;refresh(instance);finish();
      const result={physical,writes:[...writes],normalRefreshing,normalRefreshScroll};
      // A later local refresh must not resurrect the previous saved position.
      releaseFocus();physical=100;refresh(instance);result.afterLocal=physical;
      return result;
    `,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
    const result=run(api,p=>{pose=api.resolveJawadStageMotion(p);},s=>{active=s;owner.apply(s);publications.push({active:s,evidence:pose.evidenceProgress,inert:elements[2].inert});},before,maxScroll,()=>{elements[0].ownerDocument.activeElement=null;});
    assert.equal(result.physical,expected,`physical scroll ${before} survives measurement zero, clamped to ${maxScroll}`);
    assert.deepEqual(result.writes,expected?[expected]:[],'one bounded restoration, not an anchor entrance');
    assert.equal(result.normalRefreshing,false);assert.equal(result.normalRefreshScroll,null);
    assert.equal(result.afterLocal,100,'no sticky saved-scroll ownership');
    assert.equal(blurred,0,'media refresh must not transiently blur the reader');
    assert.deepEqual(publications[0],before?{active:2,evidence:1,inert:false}:{active:0,evidence:0,inert:true},'full pose and semantic owner agree immediately after restoration');
    assert.ok(pose);assert.equal(active,0,'later local refresh follows its current physical position');
  }
});
