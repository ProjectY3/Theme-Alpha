import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync('src/components/homepage-jawad/jawad-stage-progress.ts','utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const api=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
function ranges(expanded=false){
  assert.equal(typeof api.createJawadReadingRanges,'function','the existing stage owner needs measured reading ranges');
  return api.createJawadReadingRanges({start:0,focusEntry:900,focusBottom:expanded?2600:1550,evidenceEntry:expanded?2900:1800,viewportHeight:900,bottomInset:32});
}
test('collapsed geometry keeps existing stage interpolation and entry positions',()=>{
  const r=ranges();
  assert.equal(api.resolveJawadReadingProgress(450,r),.5);
  assert.equal(api.resolveJawadReadingProgress(900,r),1);
  assert.equal(api.resolveJawadReadingProgress(1800,r),2);
});
test('expanded methodology retains Stage2 and its settled visual pose through the last line',()=>{
  const r=ranges(true);
  for(const y of [900,1100,1500,1732]){
    const progress=api.resolveJawadReadingProgress(y,r);
    assert.equal(progress,1);
    assert.equal(api.resolveJawadStageMotion(progress).activeStageProgress,1);
    assert.equal(api.resolveJawadStageMotion(progress).evidenceProgress,0);
  }
  assert.ok(api.resolveJawadReadingProgress(2200,r)>1);
});
test('stop/snap preserves mid-reading, final line and Stage3 source tail instead of returning to entry',()=>{
  const r=ranges(true);
  for(const y of [1100,1732,2900,3700])assert.equal(api.resolveJawadReadingSnap(y,r),y);
});
test('forward and reverse explicit anchors target entries rather than proportional range halves',()=>{
  const r=ranges(true);
  for(const stage of [2,1,0,1,2])assert.equal(api.resolveJawadReadingEntry(stage,r),[0,900,2900][stage]);
});
test('collapse near tail clamps once to the new reading range but does not move an in-range reader',()=>{
  const r=ranges();
  assert.equal(api.reconcileJawadReadingScroll(1,1700,r),900);
  assert.equal(api.reconcileJawadReadingScroll(1,900,r),900);
  assert.equal(api.reconcileJawadReadingScroll(2,2400,r),2400);
});
test('short viewport expanded content has a longer document reading plateau',()=>{
  ranges();
  const r=api.createJawadReadingRanges({start:0,focusEntry:666,focusBottom:1800,evidenceEntry:2000,viewportHeight:450,bottomInset:32});
  assert.equal(api.resolveJawadReadingProgress(1382,r),1);
  assert.equal(api.resolveJawadReadingSnap(1382,r),1382);
});
test('rail authority uses the same measured reading plateau as the visible foreground',()=>{
  const r=api.createJawadReadingRanges({start:0,focusEntry:900,focusBottom:5400,evidenceEntry:5600,viewportHeight:900,bottomInset:32});
  assert.equal(api.resolveJawadRailStageAuthority({ownedTarget:null,rawProgress:1.8,scrollPosition:4400,triggerStart:0,triggerEnd:5600,readingRanges:r}),1);
});
test('published methodology has no fixed reading viewport or sticky bottom workaround',()=>{
  const css=readFileSync('src/components/homepage-jawad/jawad-homepage.module.css','utf8');
  const reading=css.slice(css.indexOf('.happeningComposition.publishedContext'));
  assert.doesNotMatch(reading,/overflow-y:\s*auto|max-height:\s*(?:inherit|calc)|position:\s*sticky/);
});
test('manual reading keys and touch release queued normal and reduced anchor ownership',()=>{
  const controller=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  assert.match(controller,/root\.addEventListener\("keydown", handleManualAnchorInput/);
  assert.match(controller,/root\.addEventListener\("touchstart", handleManualAnchorInput/);
  assert.match(controller,/root\.addEventListener\("keydown", releaseReducedAnchor/);
  const normal=controller.slice(controller.indexOf('const handleManualAnchorInput'),controller.indexOf('root.addEventListener("pointerdown", handleManualAnchorInput'));
  assert.doesNotMatch(normal,/max-height: 30rem|anchorOwnership\?\.target !== 2/);
});
test('actual scrollEnd settles owner at its snap destination, including motion-threshold gaps',()=>{
  const controller=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const body=controller.split('const settleMobileManualStage = () => {')[1].split('const handleScrollEnd')[0];
  const r=ranges();
  for(const initial of [468,495,504,1368,1395,1404]){
    let scroll=initial;const owners=[];
    const timeline={scrollTrigger:{scroll(value){if(value!==undefined)scroll=value;return scroll;},getTween(){},update(){}},progress(){}};
    const execute=new Function('timeline','readingRanges','resolveJawadReadingProgress','resolveJawadReadingSnap','resolveJawadStageMotion','killJawadActiveSnapTween','settleStageAtTarget',`return ()=>{${body}`);
    execute(timeline,r,api.resolveJawadReadingProgress,api.resolveJawadReadingSnap,api.resolveJawadStageMotion,()=>{},stage=>owners.push(stage))();
    assert.equal(owners.at(-1),api.resolveJawadStageMotion(api.resolveJawadReadingProgress(scroll,r)).activeStageProgress,`owner must match final scroll ${scroll}, initial ${initial}`);
  }
});

test('I2 expanded 720x450 tail remains readable across ordinary wheel steps, not only first entry pixel',()=>{
  // Actual open-card receipt: entry881, plane bottom1537.48, last-line bottom1519.89.
  const r=api.createJawadReadingRanges({start:0,focusEntry:881,focusBottom:1537.484375,evidenceEntry:1800,viewportHeight:450,bottomInset:32});
  for(const scroll of [1120,1150,1201,1250,1300]){
    assert.equal(api.resolveJawadReadingProgress(scroll,r),1,`visible tail must retain full pose at ${scroll}`);
    assert.equal(api.resolveJawadReadingSnap(scroll,r),scroll,`stop input cannot return reader to881 from ${scroll}`);
  }
  assert.ok(r.focusTail>1537.484375-450+32,'first fully visible line is the start, not the end, of final-line reading');
});

test('I2 overshoot returning to Stage2 settles at nearest reading tail, while explicit reverse keeps entry',()=>{
  const r=ranges(true);
  for(const fraction of [.01,.15,.35,.49]){
    const scroll=r.focusTail+(r.evidenceEntry-r.focusTail)*fraction;
    const snapped=api.resolveJawadReadingSnap(scroll,r);
    assert.equal(snapped,r.focusTail,'manual overshoot must not erase expanded reading progress');
    assert.equal(api.resolveJawadReadingSnap(snapped,r),snapped,'settlement remains idempotent');
    assert.equal(api.resolveJawadStageMotion(api.resolveJawadReadingProgress(snapped,r)).activeStageProgress,1);
  }
  assert.equal(api.resolveJawadReadingEntry(1,r),900,'explicit rail navigation still starts at heading');
  assert.equal(api.resolveJawadReadingSnap(r.focusTail+(r.evidenceEntry-r.focusTail)*.75,r),r.evidenceEntry,'intentional onward transition still reaches Stage3');
});

test('I2 actual scrollEnd preserves visible final line and agrees with full Stage2 pose',()=>{
  const controller=readFileSync('src/components/homepage-jawad/jawad-stage-controller.tsx','utf8');
  const body=controller.split('const settleMobileManualStage = () => {')[1].split('const handleScrollEnd')[0];
  const r=api.createJawadReadingRanges({start:0,focusEntry:881,focusBottom:1537.484375,evidenceEntry:1800,viewportHeight:450,bottomInset:32});
  for(const initial of [1120,1150,1201,1250,1300,1350,1450]){
    let scroll=initial;
    let motion=api.resolveJawadStageMotion(api.resolveJawadReadingProgress(scroll,r));
    let owner=motion.activeStageProgress;
    const timeline={scrollTrigger:{scroll(v){if(v!==undefined)scroll=v;return scroll;},getTween(){},update(){}},progress(){}};
    const execute=new Function('timeline','readingRanges','resolveJawadReadingProgress','resolveJawadReadingSnap','resolveJawadStageMotion','killJawadActiveSnapTween','settleStageAtTarget',`return ()=>{${body}`);
    const settle=target=>{owner=target;motion=api.resolveJawadStageMotion(target);};
    const run=execute(timeline,r,api.resolveJawadReadingProgress,api.resolveJawadReadingSnap,api.resolveJawadStageMotion,()=>{},settle);
    run();run();
    assert.equal(scroll,Math.min(initial,r.focusTail));
    assert.equal(owner,1);assert.equal(motion.focusProgress,1);assert.equal(motion.evidenceProgress,0);
    const lastLineBottom=1519.890625-scroll;
    assert.ok(lastLineBottom>100&&lastLineBottom<450,'actual tail remains within usable viewport after settlement');
  }
});
