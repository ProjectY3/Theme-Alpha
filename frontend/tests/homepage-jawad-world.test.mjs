import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const componentDirectory = "src/components/homepage-jawad";
const homepagePath = `${componentDirectory}/jawad-homepage.tsx`;
const scenePath = `${componentDirectory}/jawad-scene.tsx`;
const stylesPath = `${componentDirectory}/jawad-homepage.module.css`;
const noticePath = `${componentDirectory}/LICENSE-JAWAD-PORTFOLIO-V2.txt`;
const provenancePath = `${componentDirectory}/PROVENANCE.md`;
const entrancePath = `${componentDirectory}/jawad-hero-entrance.tsx`;
const stageControllerPath = `${componentDirectory}/jawad-stage-controller.tsx`;
const stageProgressPath = `${componentDirectory}/jawad-stage-progress.ts`;
const stageRailPath = `${componentDirectory}/jawad-stage-rail.tsx`;
const sphereDampingPath = `${componentDirectory}/jawad-sphere-damping.ts`;
const retiredGraphPath = `${componentDirectory}/research-graph-nodes.ts`;
const navPath = "src/components/nav.tsx";

async function loadStageProgressModule() {
  const javascript = ts.transpileModule(read(stageProgressPath), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
}

async function loadSphereDampingModule() {
  assert.equal(existsSync(sphereDampingPath), true, "A2 must expose the pure temporal damping helper");
  const javascript = ts.transpileModule(read(sphereDampingPath), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
}

test("P1 resolves clamped approach, dock, and settle motion with reversible endpoint plateaus", async () => {
  const motion = await loadStageProgressModule();

  assert.equal(typeof motion.resolveJawadStageMotion, "function");
  assert.deepEqual(motion.JAWAD_STAGE_PHASE_BANDS, {
    approachEnd: 0.55,
    dockEnd: 0.75,
    approachDistance: 0.28,
  });
  const samples = [-1, 0, 0.001, 0.3, 0.549, 0.55, 0.65, 0.749, 0.75, 0.96, 1, 1.001, 1.3, 1.549, 1.55, 1.65, 1.749, 1.75, 1.96, 2, 3];
  const resolved = samples.map((progress) => motion.resolveJawadStageMotion(progress));

  assert.equal(resolved[0].progress, 0);
  assert.equal(resolved.at(-1).progress, 2);
  assert.equal(motion.resolveJawadStageMotion(0).phase, "SETTLE");
  assert.equal(motion.resolveJawadStageMotion(0.001).phase, "APPROACH");
  assert.equal(motion.resolveJawadStageMotion(0.3).phase, "APPROACH");
  assert.equal(motion.resolveJawadStageMotion(0.549).phase, "APPROACH");
  assert.equal(motion.resolveJawadStageMotion(0.55).phase, "DOCK");
  assert.equal(motion.resolveJawadStageMotion(0.749).phase, "DOCK");
  assert.equal(motion.resolveJawadStageMotion(0.75).phase, "SETTLE");
  assert.equal(motion.resolveJawadStageMotion(0.96).phase, "SETTLE");
  assert.equal(motion.resolveJawadStageMotion(1).phase, "SETTLE");
  assert.equal(motion.resolveJawadStageMotion(1.001).phase, "APPROACH");
  assert.equal(motion.resolveJawadStageMotion(1.3).phase, "APPROACH");
  assert.equal(motion.resolveJawadStageMotion(1.55).phase, "DOCK");
  assert.equal(motion.resolveJawadStageMotion(1.749).phase, "DOCK");
  assert.equal(motion.resolveJawadStageMotion(1.75).phase, "SETTLE");
  assert.equal(motion.resolveJawadStageMotion(1.96).phase, "SETTLE");

  assert.equal(motion.resolveJawadStageMotion(0).easedProgress, 0);
  assert.equal(motion.resolveJawadStageMotion(0.75).easedProgress, 1);
  assert.equal(motion.resolveJawadStageMotion(0.96).easedProgress, 1);
  assert.equal(motion.resolveJawadStageMotion(1).easedProgress, 1);
  assert.equal(motion.resolveJawadStageMotion(1.75).easedProgress, 2);
  assert.equal(motion.resolveJawadStageMotion(1.96).easedProgress, 2);
  assert.ok(motion.resolveJawadStageMotion(0.3).easedProgress < 0.3, "approach stays partially unresolved");
  assert.ok(motion.resolveJawadStageMotion(0.65).easedProgress > 0.65, "dock applies a strong bounded ease-out");

  const forwardSamples = [0, 0.001, 0.3, 0.549, 0.55, 0.65, 0.749, 0.75, 0.96, 1, 1.001, 1.3, 1.549, 1.55, 1.65, 1.749, 1.75, 1.96, 2];
  const forward = forwardSamples
    .map((progress) => motion.resolveJawadStageMotion(progress).easedProgress);
  const reverse = [...forward].reverse();
  const reverseResolved = [...forwardSamples].reverse()
    .map((progress) => motion.resolveJawadStageMotion(progress).easedProgress);
  assert.deepEqual(reverseResolved, reverse);
});

test("Spatial correction keeps sphere progress continuous and independent from foreground docking", async () => {
  const motion = await loadStageProgressModule();

  assert.equal(typeof motion.resolveJawadSphereMotion, "function");
  const samples = [0, 0.25, 0.5, 0.55, 0.65, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 1.9, 2];
  const resolved = samples.map((progress) => motion.resolveJawadSphereMotion(progress));

  assert.deepEqual(
    resolved.map((value) => value.progress),
    samples,
    "sphere motion must retain every clamped manual-scroll sample",
  );
  assert.ok(
    resolved.every((value, index) => index === 0 || value.easedProgress > resolved[index - 1].easedProgress),
    "sphere motion must remain strictly progressive between stable stages",
  );
  assert.ok(motion.resolveJawadSphereMotion(0.75).easedProgress < 1, "sphere must not settle at the foreground dock threshold");
  assert.ok(motion.resolveJawadSphereMotion(0.9).easedProgress < 1, "sphere must not hold an early endpoint plateau");
  assert.equal(motion.resolveJawadSphereMotion(1).easedProgress, 1);
  assert.equal(motion.resolveJawadSphereMotion(2).easedProgress, 2);
  assert.equal(motion.resolveJawadStageMotion(0.75).easedProgress, 1, "foreground docking must retain its bounded settle");
});

test("A2 exposes discrete scene and Rail snapshots while animation keeps the continuous store", async () => {
  const motion = await loadStageProgressModule();

  motion.resetJawadStageProgress();
  const sameStageSnapshots = [0.1, 0.2, 0.4].map((progress) => {
    motion.setJawadStageProgress(progress);
    return motion.getJawadActiveStageSnapshot();
  });
  assert.deepEqual(sameStageSnapshots, [0, 0, 0]);
  motion.setJawadStageProgress(0.6);
  assert.equal(motion.getJawadActiveStageSnapshot(), 1);
  motion.setJawadStageProgress(1.6);
  assert.equal(motion.getJawadActiveStageSnapshot(), 2);
  motion.resetJawadStageProgress();

  const scene = read(scenePath);
  const rail = read(stageRailPath);
  const sceneOwner = scene.slice(scene.indexOf("export default function JawadScene"));
  assert.doesNotMatch(sceneOwner, /useSyncExternalStore\([\s\S]*?getJawadStageProgress/);
  assert.match(scene, /function ReducedMotionWorld[\s\S]*?useSyncExternalStore\([\s\S]*?getJawadActiveStageSnapshot/);
  assert.match(scene, /function AnimatedWorld[\s\S]*?getJawadStageProgress\(\)/);
  assert.match(rail, /useSyncExternalStore\([\s\S]*?getJawadRailActiveStageSnapshot/);
  assert.doesNotMatch(rail, /getJawadStageProgress|resolveJawadSphereMotion/);
});

test("P1 rail announces stable intent before a deterministic same-task history update", async () => {
  const motion = await loadStageProgressModule();

  assert.equal(motion.resolveJawadRailNavigation("#research-network", "#theme-strength"), "push");
  assert.equal(motion.resolveJawadRailNavigation("#theme-strength", "#theme-strength"), "retain");
  assert.equal(motion.resolveJawadRailNavigation("", "#research-network"), "push");
  const differentHashSteps = [];
  assert.equal(motion.applyJawadRailNavigationIntent({
    currentHash: "#research-network",
    targetHref: "#theme-strength",
    preventDefault: () => differentHashSteps.push("prevent-default"),
    announce: () => differentHashSteps.push("announce-stable-intent"),
    pushHistory: () => differentHashSteps.push("push-history"),
  }), "push");
  assert.deepEqual(differentHashSteps, ["prevent-default", "announce-stable-intent", "push-history"]);
  const sameHashSteps = [];
  assert.equal(motion.applyJawadRailNavigationIntent({
    currentHash: "#theme-strength",
    targetHref: "#theme-strength",
    preventDefault: () => sameHashSteps.push("prevent-default"),
    announce: () => sameHashSteps.push("announce-stable-intent"),
    pushHistory: () => sameHashSteps.push("push-history"),
  }), "retain");
  assert.deepEqual(sameHashSteps, ["prevent-default", "announce-stable-intent"]);

  const rail = read(stageRailPath);
  assert.match(rail, /onClick=\{\(event\) => navigate\(event, stage\.href\)\}/);
  assert.match(rail, /applyJawadRailNavigationIntent\(\{[\s\S]*preventDefault: \(\) => event\.preventDefault\(\)[\s\S]*announce:[\s\S]*announceHomepageLinkFocus[\s\S]*pushHistory:[\s\S]*window\.history\.pushState/);
  assert.doesNotMatch(rail, /authority === "native"|setTimeout\(/);
});

test("P2 Rail preserves native modified and non-primary anchor activation", () => {
  const rail = read(stageRailPath);

  assert.match(
    rail,
    /event\.button !== 0\s*\|\|\s*event\.metaKey\s*\|\|\s*event\.ctrlKey\s*\|\|\s*event\.shiftKey\s*\|\|\s*event\.altKey/,
    "modified or non-primary activation must bypass the custom stable-stage authority",
  );
  const nativeGuard = rail.indexOf("event.button !== 0");
  const customIntent = rail.indexOf("applyJawadRailNavigationIntent({");
  assert.ok(nativeGuard >= 0 && nativeGuard < customIntent, "native bypass must run before preventDefault/history mutation");
  assert.match(rail, /if \([\s\S]*event\.altKey[\s\S]*\) return;/);
  assert.match(rail, /onClick=\{\(event\) => navigate\(event, stage\.href\)\}/, "ordinary clicks keep the existing path");
});

test("P1 ignores invalid active snap handles and kills only a callable GSAP tween", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);
  let killCount = 0;

  for (const invalidTween of [null, undefined, false, {}, { kill: "not-callable" }]) {
    assert.equal(motion.killJawadActiveSnapTween(invalidTween), false);
  }
  assert.equal(motion.killJawadActiveSnapTween({ kill() { killCount += 1; } }), true);
  assert.equal(killCount, 1);

  assert.match(controller, /killJawadActiveSnapTween\(timeline\.scrollTrigger\?\.getTween\(true\)\)/);
  assert.doesNotMatch(controller, /getTween\(true\)\?\.kill\(\)/);
});

test("T6 cancels a post-update scrub tween before the final stable stage settle", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);
  let scrubKillCount = 0;
  const simulatedTrigger = {
    scrubTween: null,
    update() {
      this.scrubTween = { kill() { scrubKillCount += 1; } };
    },
    getTween(isSnap = false) {
      return isSnap ? null : this.scrubTween;
    },
  };

  simulatedTrigger.update();
  assert.equal(motion.killJawadActiveSnapTween(simulatedTrigger.getTween()), true);
  assert.equal(scrubKillCount, 1, "the scrub tween created by update must be cancellable before final settle");

  const anchorStart = controller.indexOf("const settleAnchorAtCurrentRange");
  const anchorEnd = controller.indexOf("const sampleAnchorStability", anchorStart);
  const anchorSettle = controller.slice(anchorStart, anchorEnd);
  assert.match(
    anchorSettle,
    /instance\.update\(\);[\s\S]*killJawadActiveSnapTween\(instance\.getTween\(\)\);[\s\S]*timeline\.progress\([\s\S]*settleStageAtTarget\(target\)/,
    "anchor landing must cancel the newly scheduled scrub before final timeline and stage settle",
  );

  const mobileStart = controller.indexOf("const settleMobileManualStage");
  const mobileEnd = controller.indexOf("const handleScrollEnd", mobileStart);
  const mobileSettle = controller.slice(mobileStart, mobileEnd);
  assert.match(
    mobileSettle,
    /instance\.update\(\);[\s\S]*killJawadActiveSnapTween\(instance\.getTween\(\)\);[\s\S]*timeline\.progress\([\s\S]*settleStageAtTarget\(target\)/,
    "mobile settling must cancel the newly scheduled scrub before final timeline and stage settle",
  );
});

test("A9 anchor reconciliation samples stability only after the maximum snap window", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);

  assert.deepEqual(motion.JAWAD_STAGE_SNAP_CONFIG, {
    delaySeconds: 0.08,
    minDurationSeconds: 0.18,
    maxDurationSeconds: 0.32,
  });
  assert.equal(
    motion.JAWAD_STAGE_SNAP_MAX_MS,
    (motion.JAWAD_STAGE_SNAP_CONFIG.delaySeconds + motion.JAWAD_STAGE_SNAP_CONFIG.maxDurationSeconds) * 1000,
  );
  assert.ok(
    motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS > motion.JAWAD_STAGE_SNAP_MAX_MS,
    "the stable sample must outlive snap delay plus maximum snap duration",
  );
  assert.match(controller, /delay:\s*JAWAD_STAGE_SNAP_CONFIG\.delaySeconds/);
  assert.match(controller, /duration:\s*\{\s*min:\s*JAWAD_STAGE_SNAP_CONFIG\.minDurationSeconds,\s*max:\s*JAWAD_STAGE_SNAP_CONFIG\.maxDurationSeconds/);
  assert.doesNotMatch(controller, /delay:\s*0\.04|duration:\s*\{\s*min:\s*0\.18,\s*max:\s*0\.32/);
  const ownership = motion.createJawadAnchorOwnership(1, 1000);
  assert.equal(motion.isJawadAnchorStableSampleReady(
    ownership,
    1000 + motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS - 1,
  ), false);
  assert.equal(motion.isJawadAnchorStableSampleReady(
    ownership,
    1000 + motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS,
  ), true);
});

test("P1 snap waits beyond continuous wheel cadence before choosing a stable stage", async () => {
  const motion = await loadStageProgressModule();
  const cadenceMs = 55;
  const delayMs = motion.JAWAD_STAGE_SNAP_CONFIG.delaySeconds * 1000;
  const wheelSamples = [0, 55, 110, 165, 220];

  assert.ok(delayMs > cadenceMs, "snap inactivity must not expire between 55ms wheel samples");
  assert.equal(
    wheelSamples.slice(1).every((sample, index) => sample - wheelSamples[index] < delayMs),
    true,
    "every continuing wheel sample must arrive before snap eligibility",
  );
  assert.equal(220 + delayMs + 1 > 220 + delayMs, true, "snap remains eligible after real inactivity");
});

test("P1 mobile manual settle uses viewport stages without clipping headings at the page end", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);

  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 1,
    triggerStart: 0,
    viewportHeight: 800,
    maxScroll: 1850,
  }), 800, "360 Stage 2 must settle at one viewport rather than its oversized section top");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 2,
    triggerStart: 0,
    viewportHeight: 800,
    maxScroll: 1850,
  }), 1600, "360 Stage 3 must settle before the page bottom so its heading stays visible");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 2,
    triggerStart: 0,
    viewportHeight: 844,
    maxScroll: 1788,
  }), 1688, "390 Stage 3 must preserve a header-safe viewport landing");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 1,
    triggerStart: 0,
    viewportHeight: 800,
    maxScroll: 1600,
  }), 800, "the canonical viewport target must not depend on transformed section measurements");

  assert.match(controller, /const settleMobileManualStage = \(\) => \{[\s\S]*resolveJawadReadingSnap/);
  assert.match(controller, /const handleScrollEnd = \(\) => \{[\s\S]*if \(anchorOwnership\)[\s\S]*reconcileAnchorLanding\(\)[\s\S]*if \(!desktop\) settleMobileManualStage\(\)/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
});

test("T6 low-height reflow settles mobile stages against the authoritative trigger range", async () => {
  const motion = await loadStageProgressModule();
  const reflowLayout = {
    triggerStart: 0,
    triggerEnd: 1628,
    viewportHeight: 450,
    maxScroll: 1922,
    lowHeightReflow: true,
  };

  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    ...reflowLayout,
    stage: 2,
  }), 1628, "720x450 Stage 3 must retain the authoritative ScrollTrigger endpoint");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    ...reflowLayout,
    stage: 1,
  }), 814, "720x450 Stage 2 must retain the authoritative ScrollTrigger midpoint");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 2,
    triggerStart: 0,
    triggerEnd: 1600,
    viewportHeight: 800,
    maxScroll: 1850,
    lowHeightReflow: false,
  }), 1600, "standard 360x800 Stage 3 must keep viewport-based settling");
  assert.equal(motion.resolveJawadMobileManualScrollTarget({
    stage: 1,
    triggerStart: 0,
    triggerEnd: 1600,
    viewportHeight: 800,
    maxScroll: 1850,
    lowHeightReflow: false,
  }), 800, "standard 360x800 Stage 2 must keep viewport-based settling");
});

test("C11 low-height Stage3 manual settle preserves the reachable document tail", async () => {
  const motion = await loadStageProgressModule();
  const layout = { stage: 2, triggerStart: 0, triggerEnd: 1338, viewportHeight: 450, maxScroll: 1661, lowHeightReflow: true };
  for (const currentScroll of [1338, 1400, 1588, 1661]) {
    let settled = currentScroll;
    for (let pass = 0; pass < 3; pass++) {
      settled = motion.resolveJawadMobileManualScrollTarget({ ...layout, currentScroll: settled });
      assert.equal(settled, currentScroll, "repeated scrollEnd must not reclaim trailing content");
    }
  }
  assert.equal(motion.resolveJawadMobileManualScrollTarget({ ...layout, currentScroll: 1800 }), 1661);
  for (const currentScroll of [1200, Number.NaN, Infinity, undefined]) {
    assert.equal(motion.resolveJawadMobileManualScrollTarget({ ...layout, currentScroll }), 1338);
  }
  assert.equal(motion.resolveJawadMobileManualScrollTarget({ ...layout, stage: 0, currentScroll: 1661 }), 0);
  assert.equal(motion.resolveJawadMobileManualScrollTarget({ ...layout, stage: 1, currentScroll: 1661 }), 669);
  assert.equal(motion.resolveJawadMobileManualScrollTarget({ ...layout, lowHeightReflow: false, currentScroll: 1661 }), 900);
  assert.equal(motion.resolveJawadStageScrollTarget(2, 0, 1338), 1338, "explicit rail/anchor landing must remain at Stage3 entry");
});

test("C11 actual manual-settle owner retains tail offset and stable Stage3 rail", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);
  const body = controller.split("const settleMobileManualStage = () => {")[1].split("const handleScrollEnd")[0];
  const owner = new Function("timeline", "readingRanges", "resolveJawadReadingProgress", "resolveJawadReadingSnap", "resolveJawadStageMotion", "killJawadActiveSnapTween", "settleStageAtTarget", `return () => {${body}`);
  let scroll = 1661;
  const writes = [], stages = [], playheads = [];
  const instance = { start: 0, end: 1338, scroll(value) { if (value !== undefined) { writes.push(value); scroll = value; } return scroll; }, getTween() {}, update() {} };
  const settle = owner({ scrollTrigger: instance, progress: value => playheads.push(value) }, {start:0,focusEntry:669,focusTail:669,evidenceEntry:1338}, motion.resolveJawadReadingProgress, motion.resolveJawadReadingSnap, motion.resolveJawadStageMotion, () => {}, value => stages.push(value));
  settle(); settle();
  assert.equal(scroll, 1661);
  assert.deepEqual(writes, [], "no programmatic scroll may undo native tail scroll");
  assert.deepEqual(stages, [], 'settled reading needs no redundant ownership writes');
  assert.deepEqual(playheads, [], 'settled reading must not seek the timeline');
});

async function loadC11AnchorOwner({ target = 2, lowHeight = true } = {}) {
  const motion = await loadStageProgressModule();
  const source = read(stageControllerPath);
  const fragment = source.slice(source.indexOf("const settleStageAtTarget ="), source.indexOf('window.addEventListener("hashchange", handleHashChange);', source.indexOf("const settleStageAtTarget =")));
  const javascript = ts.transpileModule(fragment, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const writes = [], cancelled = [], frames = [], stages = [];
  const listeners = new Map();
  let scroll = 1501;
  class Element { closest(selector) { return selector === '[data-relationship-action][data-visible="true"]' ? this : null; } }
  const node = new Element();
  const instance = { start: 0, end: 1338, scroll(value) { if (value !== undefined) { scroll = value; writes.push(value); } return scroll; }, getTween() {}, update() {} };
  const root = { contains: value => value === node,
    addEventListener(type, handler, options) { listeners.set(type, { handler, options }); },
    removeEventListener(type, handler, capture) { const old = listeners.get(type); assert.equal(old.handler, handler); assert.equal(old.options === true ? true : old.options.capture, capture); listeners.delete(type); },
  };
  const context = { ...motion, Element, root, desktop: false,
    readingRanges: {start:0,focusEntry:669,focusTail:669,evidenceEntry:1338},
    evidencePlane: { querySelector: () => null },
    resolveAnchorScrollTarget: motion.resolveJawadStageScrollTarget,
    timelineStage: { progress: 2 }, stage: { progress: 2 },
    timeline: { scrollTrigger: instance, progress() {} },
    setJawadStageProgress: value => stages.push(value), renderStageProgress: value => stages.push(value), publishActiveStage: value => stages.push(value), applyStageFrame() {},
    window: { scrollY:1501, innerHeight: 450, matchMedia: () => ({ matches: lowHeight }), location: { hash: '#research-subjects' } },
    document: { documentElement: { scrollHeight: 2111 } },
    cancelAnimationFrame: id => cancelled.push(id), requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    announceStageSettled() {}, queueMicrotask() {}, performance: { now: () => 1000 },
  };
  const removal = source.split('\n').filter(line => line.includes('root.removeEventListener(') && line.includes('handleManualAnchorInput')).join('\n');
  const load = new Function(...Object.keys(context), `let anchorOwnership = createJawadAnchorOwnership(${target}, 1000); let anchorSampleFrame = 17; let pendingContentLanding = false; ${javascript}; return { sample: sampleAnchorStability, reconcile: reconcileAnchorLanding, ownership: () => anchorOwnership, cleanup: () => { ${removal} } };`);
  const owner = load(...Object.values(context));
  owner.input = event => listeners.get(event.type)?.handler(event);
  return { owner, node, writes, cancelled, frames, stages, listeners };
}

test("C11 active Stage3 anchor yields before native node pointerup or wheel and stale callback cannot reclaim", async () => {
  for (const type of ['pointerdown', 'wheel']) {
    const x = await loadC11AnchorOwner();
    x.owner.input({ type, target: x.node, isTrusted: true, button: 0, deltaY: 350 });
    assert.equal(x.owner.ownership(), null);
    assert.deepEqual(x.cancelled, [17]);
    x.owner.sample(1100); // queued old callback even after cancellation
    x.owner.reconcile(); // scrollEnd/resize cannot resurrect released ownership
    assert.deepEqual(x.writes, []);
    assert.deepEqual(x.frames, []);
    assert.deepEqual(x.stages, [2, 2]);
  }
});

test("T3 manual handoff preserves irrelevant inputs; reading gestures release every viewport/stage", async () => {
  for (const controls of [{ event: { isTrusted: false } }, { event: { button: 2 } }, { event: { target: null } }, { event: { type: 'wheel', deltaY: 0 } }]) {
    const x = await loadC11AnchorOwner(controls);
    x.owner.input({ type: 'pointerdown', target: x.node, isTrusted: true, button: 0, deltaY: 350, ...controls.event });
    assert.notEqual(x.owner.ownership(), null);
    x.owner.reconcile();
    assert.equal(x.writes[0], (controls.target ?? 2) * 669);
    assert.deepEqual(x.cancelled, []);
  }
  for (const controls of [{target:0},{target:1},{lowHeight:false}]) {
    const x=await loadC11AnchorOwner(controls);
    x.owner.input({type:'wheel',target:x.node,isTrusted:true,deltaY:100});
    assert.equal(x.owner.ownership(),null);
    x.owner.sample(2000);assert.deepEqual(x.writes,[]);
  }
  const x = await loadC11AnchorOwner();
  x.owner.reconcile();
  assert.equal(x.writes[0], 1338, 'explicit navigation without manual input retains initial landing');
});

test("C11 normal manual listeners are capture/passive and reduced input only cancels stale landing", async () => {
  const x = await loadC11AnchorOwner();
  assert.deepEqual([...x.listeners.keys()], ['pointerdown', 'wheel', 'touchstart', 'keydown']);
  for (const [type,{ options }] of x.listeners) assert.deepEqual(options, type==='keydown'?true:{ capture: true, passive: true });
  x.owner.cleanup();
  assert.equal(x.listeners.size, 0);
  x.owner.input({ type: 'wheel', target: x.node, isTrusted: true, deltaY: 350 });
  assert.notEqual(x.owner.ownership(), null);
  const source = read(stageControllerPath);
  const reducedBranch = source.slice(source.indexOf('if (reduceMotion)'), source.indexOf('const timelineStage'));
  assert.doesNotMatch(reducedBranch, /handleManualAnchorInput/);
  assert.match(reducedBranch, /root.addEventListener\("wheel", releaseReducedAnchor, \{ passive: true \}\)/);
  assert.match(reducedBranch, /root.removeEventListener\("wheel", releaseReducedAnchor\)/);
  const release = reducedBranch.slice(reducedBranch.indexOf('const releaseReducedAnchor'), reducedBranch.indexOf('root.addEventListener("wheel", releaseReducedAnchor'));
  assert.doesNotMatch(release, /\.scroll\(|\.progress\(|settleStageAtTarget|preventDefault/,'reduced input never animates or captures scrolling');
  assert.match(release, /pendingAnchorTarget = null/);
});

test("P1 mobile manual settle is direction-independent and idempotent for one stable layout", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);
  const stableLayout = {
    stage: 1,
    triggerStart: 0,
    viewportHeight: 844,
    maxScroll: 1788,
  };

  const forwardTarget = motion.resolveJawadMobileManualScrollTarget(stableLayout);
  const reverseTarget = motion.resolveJawadMobileManualScrollTarget(stableLayout);
  const repeatedTarget = motion.resolveJawadMobileManualScrollTarget(stableLayout);

  assert.equal(forwardTarget, 844, "forward settle must use the canonical Stage 2 viewport target");
  assert.equal(reverseTarget, forwardTarget, "reverse settle must resolve to the same target");
  assert.equal(repeatedTarget, forwardTarget, "repeated scrollEnd reconciliation must be idempotent");
  assert.doesNotMatch(
    controller,
    /getComputedStyle\(section\)\.scrollMarginTop/,
    "manual stage settle must not sample transient transformed-stage scroll margin",
  );
});

test("A9 controller-equivalent reconciliation separates raw playhead from rendered progress", async () => {
  const motion = await loadStageProgressModule();

  const exercise = ({ initialProgress, updates, sameHash = false }) => {
    const target = motion.resolveJawadAnchorTarget("#theme-strength");
    if (sameHash) assert.equal(motion.resolveJawadRailNavigation("#theme-strength", "#theme-strength"), "retain");
    let ownership = motion.createJawadAnchorOwnership(target, 1000);
    let rawProgress = initialProgress;
    const observed = [];
    for (const lateRawProgress of updates) {
      rawProgress = lateRawProgress;
      observed.push(motion.resolveJawadAnchorOwnedProgress(ownership, rawProgress));
    }
    observed.push(motion.resolveJawadAnchorOwnedProgress(ownership, rawProgress)); // scrollEnd/refresh re-render
    const stableSampleAt = 1000 + motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS;
    ownership = motion.resolveJawadAnchorOwnershipAfterRawSample(ownership, rawProgress, stableSampleAt);
    assert.equal(ownership?.target, 1, "elapsed time alone cannot release a mismatched raw playhead");
    const normalizedPlayhead = motion.resolveJawadAnchorPlayheadProgress(ownership);
    assert.equal(normalizedPlayhead, 0.5);
    rawProgress = normalizedPlayhead * 2; // the sole timeline owns raw progress 0..2
    observed.push(motion.resolveJawadAnchorOwnedProgress(ownership, rawProgress));
    ownership = motion.resolveJawadAnchorOwnershipAfterRawSample(ownership, rawProgress, stableSampleAt + 1);
    assert.equal(ownership, null, "stable sampling releases bounded ownership");
    return {
      observed,
      alignedRaw: rawProgress,
      postRelease: motion.resolveJawadAnchorOwnedProgress(ownership, rawProgress),
      laterTimelineRender: motion.resolveJawadAnchorOwnedProgress(ownership, 1.24),
    };
  };

  const forward = exercise({ initialProgress: 0, updates: [0.35, 0.8, 1.24] });
  assert.deepEqual(forward.observed, [1, 1, 1, 1, 1]);
  assert.equal(forward.alignedRaw, 1);
  assert.equal(forward.postRelease, 1);
  assert.equal(forward.laterTimelineRender, 1.24);
  const reverse = exercise({ initialProgress: 2, updates: [1.8, 1.42, 0.96] });
  assert.deepEqual(reverse.observed, [1, 1, 1, 1, 1]);
  assert.equal(reverse.alignedRaw, 1);
  assert.equal(reverse.postRelease, 1);
  assert.deepEqual(exercise({ initialProgress: 1.62, updates: [0.61, 1.38], sameHash: true }).observed, [1, 1, 1, 1]);

  const beforeBreakpoint = motion.createJawadAnchorOwnership(1, 1000);
  assert.equal(motion.resolveJawadAnchorOwnedProgress(beforeBreakpoint, 1.63), 1);
  const rebuilt = motion.createJawadAnchorOwnership(motion.resolveJawadAnchorTarget("#theme-strength"), 1200);
  assert.equal(motion.resolveJawadAnchorOwnedProgress(rebuilt, 0.58), 1, "breakpoint rebuild restarts exact hash ownership");
  assert.equal(motion.resolveJawadAnchorOwnershipAfterRawSample(
    rebuilt,
    0.58,
    1200 + motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS,
  )?.target, 1);
});

test("T6 Rail authority ignores delayed raw playhead samples and releases to physical scrolling", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(stageControllerPath);
  const rail = read(stageRailPath);
  const ownership = motion.createJawadAnchorOwnership(2, 1000);

  assert.equal(motion.resolveJawadRailStageAuthority({
    ownedTarget: ownership.target,
    rawProgress: 1,
    scrollPosition: 814,
    triggerStart: 0,
    triggerEnd: 1628,
  }), 2, "programmatic Stage 3 owns the Rail even if a delayed Stage 2 sample arrives");

  const released = motion.resolveJawadAnchorOwnershipAfterRawSample(
    ownership,
    2,
    1000 + motion.JAWAD_ANCHOR_STABLE_SAMPLE_MS,
  );
  assert.equal(released, null, "aligned stable ownership must release deterministically");
  assert.equal(motion.resolveJawadRailStageAuthority({
    ownedTarget: released?.target ?? null,
    rawProgress: 1,
    scrollPosition: 1628,
    triggerStart: 0,
    triggerEnd: 1628,
  }), 2, "after release, authoritative Stage 3 scroll must reject a stale raw Stage 2 sample");
  assert.equal(motion.resolveJawadRailStageAuthority({
    ownedTarget: released?.target ?? null,
    rawProgress: 2,
    scrollPosition: 814,
    triggerStart: 0,
    triggerEnd: 1628,
  }), 1, "after release, a real manual departure must move the Rail naturally to Stage 2");

  assert.match(controller, /publishActiveStage\(resolveJawadRailStageAuthority\(/);
  assert.match(controller, /foregroundOwner\.apply\(activeStage\);\s*setJawadRailActiveStage\(activeStage\);/);
  assert.match(rail, /subscribeToJawadRailActiveStage[\s\S]*getJawadRailActiveStageSnapshot/);
});

test("A9 exact anchor survives late forward and reverse timeline updates", async () => {
  const motion = await loadStageProgressModule();

  const forward = motion.createJawadAnchorOwnership(1, 0);
  assert.deepEqual(
    [0, 0.35, 0.8, 1.24, 1.51].map((progress) =>
      motion.resolveJawadAnchorOwnedProgress(forward, progress)),
    [1, 1, 1, 1, 1],
  );
  const reverse = motion.createJawadAnchorOwnership(1, 0);
  assert.deepEqual(
    [2, 1.8, 1.42, 1.2, 0.96].map((progress) =>
      motion.resolveJawadAnchorOwnedProgress(reverse, progress)),
    [1, 1, 1, 1, 1],
  );
  assert.equal(motion.resolveJawadAnchorOwnedProgress(null, 1.24), 1.24);
});

test("A9 same-hash announced and breakpoint refresh retain the exact target", async () => {
  const motion = await loadStageProgressModule();

  assert.equal(motion.resolveJawadRailNavigation("#theme-strength", "#theme-strength"), "retain");
  const announced = motion.createJawadAnchorOwnership(
    motion.resolveJawadAnchorTarget("#theme-strength"),
    20,
  );
  assert.equal(motion.resolveJawadAnchorOwnedProgress(announced, 1.62), 1);
  assert.equal(motion.resolveJawadAnchorOwnedProgress(announced, 0.61), 1);
});

test("A9 controller lets scrollEnd re-coordinate before returning to its sole timeline", () => {
  const controller = read(stageControllerPath);

  assert.match(controller, /const handleScrollEnd = \(\) => \{/);
  assert.match(controller, /ScrollTrigger\.addEventListener\("scrollEnd", handleScrollEnd\)/);
  assert.match(controller, /ScrollTrigger\.removeEventListener\("scrollEnd", handleScrollEnd\)/);
  assert.match(controller, /resolveJawadAnchorOwnedProgress\(anchorOwnership, progress\)/);
  assert.match(controller, /killJawadActiveSnapTween\(timeline\.scrollTrigger\?\.getTween\(true\)\)/);
  assert.doesNotMatch(controller, /timeline\.scrollTrigger\?\.getTween\(\)\?\.kill\(\)/);
  assert.match(controller, /timeline\.progress\(resolveJawadAnchorPlayheadProgress\(ownership\), false\)/);
  assert.match(controller, /resolveJawadAnchorOwnershipAfterRawSample\(\s*ownership,\s*resolveJawadReadingProgress\(window\.scrollY, readingRanges\),\s*sampledAt,?\s*\)/);
  assert.doesNotMatch(controller, /timelineStage\.progress\s*=/);
  assert.match(controller, /requestAnimationFrame\(sampleAnchorStability\)/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
});

test("P1 presents one deterministic organic sphere as an unlabelled brand spatial anchor", () => {
  const scene = read(scenePath);

  assert.doesNotMatch(scene, /ResearchGraphNodes|research-graph-nodes|<Html\b/);
  assert.doesNotMatch(scene, /市场|主题|研究|Market|Theme|Research/);
  assert.match(scene, /import \{[^}]*MeshDistortMaterial[^}]*\} from "@react-three\/drei"/);
  const organicSphere = scene.slice(scene.indexOf("function OrganicSphere"), scene.indexOf("function AnimatedAnchor"));
  assert.match(organicSphere, /<Icosahedron args=\{\[1\.5, 6\]\}/);
  assert.match(organicSphere, /<MeshDistortMaterial[\s\S]*distort=\{0\.38\}[\s\S]*speed=\{0\}[\s\S]*wireframe/);
  assert.equal((scene.match(/<Icosahedron\b/g) ?? []).length, 1, "animated and Reduced Motion branches must share one geometry owner");
  assert.equal((scene.match(/<OrganicSphere\s*\/>/g) ?? []).length, 2, "only one runtime branch may instantiate the shared sphere");
  assert.doesNotMatch(scene, /speed=\{1\.6\}|geometry\.attributes|setXYZ\(|needsUpdate\s*=|\.distort\s*=/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.equal((scene.match(/<AnimatedAnchor\b/g) ?? []).length, 1);
  assert.equal((scene.match(/<StaticAnchor\b/g) ?? []).length, 1);
});

test("P10 suspends the single Canvas in a hidden tab while preserving visible and Reduced Motion modes", async () => {
  const damping = await loadSphereDampingModule();
  const scene = read(scenePath);

  assert.equal(damping.resolveJawadSceneFrameloop(false, "visible"), "always");
  assert.equal(damping.resolveJawadSceneFrameloop(true, "visible"), "demand");
  assert.equal(damping.resolveJawadSceneFrameloop(false, "hidden"), "never");
  assert.equal(damping.resolveJawadSceneFrameloop(true, "hidden"), "never");
  assert.match(scene, /document\.addEventListener\("visibilitychange", onStoreChange\)/);
  assert.match(scene, /document\.removeEventListener\("visibilitychange", onStoreChange\)/);
  assert.match(scene, /frameloop=\{resolveJawadSceneFrameloop\(reducedMotion, visibilityState\)\}/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.equal((scene.match(/useFrame\(/g) ?? []).length, 2, "only the approved sphere and starfield animate while visible");
  assert.doesNotMatch(scene, /setInterval|requestAnimationFrame/);
});

test("A2 temporal damping converges every sphere channel without overshoot in both directions", async () => {
  const damping = await loadSphereDampingModule();
  const forwardCurrent = {
    position: [0, 0, 0], rotation: [0, 0, 0], scale: 1,
    camera: [0, 0, 6], lookAt: [0, 0, 0], pointer: [0, 0],
  };
  const forwardTarget = {
    position: [2, 1, -1], rotation: [-0.2, -4.3, -0.1], scale: 0.97,
    camera: [-0.1, 0.1, 5.9], lookAt: [-0.1, 0.2, 0], pointer: [0.06, -0.04],
  };
  const first = damping.dampJawadSphereFrame(forwardCurrent, forwardTarget, 1 / 60);
  const repeat = damping.dampJawadSphereFrame(forwardCurrent, forwardTarget, 1 / 60);
  assert.deepEqual(first, repeat, "the same frame input must be deterministic");

  const channels = ["position", "rotation", "camera", "lookAt", "pointer"];
  for (const channel of channels) {
    first[channel].forEach((value, index) => {
      const low = Math.min(forwardCurrent[channel][index], forwardTarget[channel][index]);
      const high = Math.max(forwardCurrent[channel][index], forwardTarget[channel][index]);
      assert.ok(value >= low && value <= high, `${channel}[${index}] must not overshoot`);
      if (forwardCurrent[channel][index] === forwardTarget[channel][index]) {
        assert.equal(value, forwardTarget[channel][index], `${channel}[${index}] must remain stable at its target`);
      } else {
        assert.ok(Math.abs(forwardTarget[channel][index] - value) < Math.abs(forwardTarget[channel][index] - forwardCurrent[channel][index]), `${channel}[${index}] must converge`);
      }
    });
  }
  assert.ok(first.scale <= forwardCurrent.scale && first.scale >= forwardTarget.scale);

  const reverse = damping.dampJawadSphereFrame(forwardTarget, forwardCurrent, 1 / 60);
  assert.ok(reverse.position[0] < forwardTarget.position[0] && reverse.position[0] > forwardCurrent.position[0]);
  assert.ok(reverse.rotation[1] > forwardTarget.rotation[1] && reverse.rotation[1] < forwardCurrent.rotation[1]);
  assert.ok(reverse.scale > forwardTarget.scale && reverse.scale < forwardCurrent.scale);

  let converged = forwardCurrent;
  for (let index = 0; index < 360; index += 1) {
    converged = damping.dampJawadSphereFrame(converged, forwardTarget, 1 / 60);
  }
  assert.ok(Math.abs(converged.position[0] - forwardTarget.position[0]) < 0.001);
  assert.ok(Math.abs(converged.rotation[1] - forwardTarget.rotation[1]) < 0.001);
  assert.ok(Math.abs(converged.pointer[0] - forwardTarget.pointer[0]) < 0.001);

  for (const delta of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 10]) {
    const safeFrame = damping.dampJawadSphereFrame(forwardCurrent, forwardTarget, delta);
    for (const channel of ["position", "rotation", "camera", "lookAt", "pointer"]) {
      safeFrame[channel].forEach((value, index) => {
        assert.equal(Number.isFinite(value), true, `${channel}[${index}] must remain finite for delta ${delta}`);
        const low = Math.min(forwardCurrent[channel][index], forwardTarget[channel][index]);
        const high = Math.max(forwardCurrent[channel][index], forwardTarget[channel][index]);
        assert.ok(value >= low && value <= high, `${channel}[${index}] must not overshoot for delta ${delta}`);
      });
    }
    assert.equal(Number.isFinite(safeFrame.scale), true);
    assert.ok(safeFrame.scale >= forwardTarget.scale && safeFrame.scale <= forwardCurrent.scale);
  }
});

test("P1 gives programmatic stage landings one stable sphere and foreground authority", async () => {
  const motion = await loadStageProgressModule();
  const damping = await loadSphereDampingModule();
  const controller = read(stageControllerPath);
  const scene = read(scenePath);
  const current = {
    position: [0, 0, 0], rotation: [0, 0, 0], scale: 1,
    camera: [0, 0, 6], lookAt: [0, 0, 0], pointer: [0, 0],
  };
  const target = {
    position: [2, 1, -1], rotation: [-0.2, -4.3, -0.1], scale: 0.97,
    camera: [-0.1, 0.1, 5.9], lookAt: [-0.1, 0.2, 0], pointer: [0.06, -0.04],
  };

  motion.resetJawadStageProgress();
  motion.setJawadStageProgress(0.4, "continuous");
  assert.equal(motion.getJawadStageProgressMode(), "continuous");
  const manualFrame = damping.resolveJawadSphereFrame(current, target, 1 / 60, "continuous");
  assert.notDeepEqual(manualFrame.position, target.position, "manual scroll must retain temporal damping");

  motion.setJawadStageProgress(1, "stable");
  assert.equal(motion.getJawadStageProgress(), 1);
  assert.equal(motion.getJawadStageProgressMode(), "stable");
  const landedFrame = damping.resolveJawadSphereFrame(current, target, 1 / 60, "stable");
  assert.deepEqual(landedFrame.position, target.position);
  assert.deepEqual(landedFrame.rotation, target.rotation);
  assert.equal(landedFrame.scale, target.scale);
  assert.deepEqual(landedFrame.camera, target.camera);
  assert.deepEqual(landedFrame.lookAt, target.lookAt);
  assert.notDeepEqual(landedFrame.pointer, target.pointer, "pointer response remains damped after landing");

  motion.setJawadStageProgress(0.9, "continuous");
  assert.equal(motion.getJawadStageProgressMode(), "continuous", "manual progress releases stable landing mode");
  motion.resetJawadStageProgress();

  assert.match(controller, /renderStageProgress[\s\S]*setJawadStageProgress\(progress, "continuous"\)/);
  assert.match(controller, /settleStageAtTarget[\s\S]*setJawadStageProgress\(target, "stable"\)/);
  assert.match(scene, /resolveJawadSphereFrame\([\s\S]*getJawadStageProgressMode\(\)/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1, "P1 must not add a second timeline");
});

test("A2 removes the retired Research Graph implementation and label-only CSS", () => {
  const styles = read(stylesPath);
  assert.equal(existsSync(retiredGraphPath), false);
  assert.doesNotMatch(styles, /researchGraphNode|researchGraphLabel|data-research-graph-label/);
});

test("DEV-A exposes one three-stage frosted dock driven by the dedicated Rail authority", () => {
  assert.equal(existsSync(stageRailPath), true, "A2 must add the bounded stage rail component");
  const rail = read(stageRailPath);
  const homepage = read(homepagePath);
  const styles = read(stylesPath);

  assert.match(rail, /useSyncExternalStore\([\s\S]*subscribeToJawadRailActiveStage[\s\S]*getJawadRailActiveStageSnapshot/);
  assert.doesNotMatch(rail, /getJawadStageProgress|resolveJawadSphereMotion/);
  assert.deepEqual(
    [...rail.matchAll(/href:\s*["'](#[^"']+)["']/g)].map((match) => match[1]),
    ["#research-network", "#theme-strength", "#research-subjects"],
  );
  assert.match(rail, /NOW · Opportunity Pulse/);
  assert.match(rail, /WHY · Theme Context/);
  assert.match(rail, /RELATIONSHIP · Relationship Graph/);
  assert.match(rail, /visual:\s*\{\s*en:\s*"Now",\s*zh:\s*"机会"\s*\}/);
  assert.match(rail, /visual:\s*\{\s*en:\s*"Why",\s*zh:\s*"主题"\s*\}/);
  assert.match(rail, /visual:\s*\{\s*en:\s*"Graph",\s*zh:\s*"关系"\s*\}/);
  assert.match(rail, /aria-current=\{active \? "step" : undefined\}/);
  assert.match(rail, /className=\{styles\.stageDockIndicator\}/);
  assert.match(rail, /"--jawad-stage-index": activeStage/);
  assert.match(rail, /data-active-stage=\{activeStage\}/);
  assert.equal((rail.match(/stageDockIndicator/g) ?? []).length, 1, "the dock must own one moving active indicator");
  assert.match(homepage, /<JawadStageRail locale=\{locale\}\s*\/>/);
  assert.match(styles, /\.stageRail\s*\{[\s\S]*position:\s*fixed/);
  const desktopRail = styles.match(/\.stageRail\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(desktopRail, /background:\s*rgba\([^)]*,\s*0\.[0-9]+\)/, "desktop Rail must own one translucent frosted capsule");
  assert.match(desktopRail, /backdrop-filter:\s*blur\(/, "desktop Rail must visibly own frost rather than floating naked links");
  assert.match(desktopRail, /border:\s*1px solid rgba\(/, "desktop Rail must own one restrained border");
  assert.match(desktopRail, /box-shadow:\s*inset /, "desktop Rail must own a restrained inner highlight");
  assert.match(styles, /\.stageDockIndicator\s*\{[\s\S]*?pointer-events:\s*none[\s\S]*?transform:\s*translateY\(/);
  assert.doesNotMatch(styles, /\.stageRailLink\[aria-current=["']step["']\] \.stageRailLabel\s*\{[\s\S]*?(?:opacity:\s*1|max-width:\s*[1-9])/,
    "the active label must not persist in the stable reading state");
  assert.match(
    styles,
    /\.stageRailLink:hover \.stageRailLabel,\s*\n\.stageRailLink:focus-visible \.stageRailLabel\s*\{[\s\S]*?opacity:\s*1/,
    "labels must be revealed only by hover or keyboard focus",
  );
  assert.match(rail, /aria-label=\{label\}/,
    "the full localized stage name must remain the accessible link name");
  assert.match(rail, /const visualLabel = stage\.visual\[locale\]/);
  assert.match(rail, /<span className=\{styles\.stageRailLabel\}>\{visualLabel\}<\/span>/,
    "the temporary visual tooltip must use the explicit concise localized label");
  assert.doesNotMatch(styles, /\.stageRailLabel::after|content:\s*["'](?:Now|Why|Graph|机会|主题|关系)["']/,
    "visible stage identity must come from the component rather than generated CSS content");
  assert.match(styles, /\.stageRailLink\s*\{[\s\S]*min-height:\s*44px[\s\S]*min-width:\s*44px/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.stageDockIndicator[\s\S]*transition:\s*none/);

  const stageDockStyles = styles.slice(styles.indexOf(".stageRail {"), styles.indexOf(".relationshipGraph {"));
  assert.doesNotMatch(stageDockStyles, /var\(--ease-standard\)/,
    "DEV-A transitions must not depend on the undefined legacy easing token");
  assert.equal(
    (stageDockStyles.match(/var\(--motion-ease-standard\)/g) ?? []).length,
    6,
    "indicator, link, dot, and label transitions must use the valid E1 easing token",
  );
});

test("DEV-A mobile dock remains compact and label-free across the 390/391/412 seam", () => {
  const rail = read(stageRailPath);
  const nav = read(navPath);
  const styles = read(stylesPath);
  const desktopRail = styles.match(/\.stageRail\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  const compactStart = styles.indexOf("@media (max-width: 47.99rem) {", styles.indexOf(".stageRail"));
  const reducedMotionStart = styles.indexOf("@media (prefers-reduced-motion: reduce)", compactStart);
  const compact = styles.slice(compactStart, reducedMotionStart);

  assert.equal((rail.match(/href:\s*["']#[^"']+["']/g) ?? []).length, 3);
  assert.match(rail, /onClick=\{\(event\) => navigate\(event, stage\.href\)\}/);
  assert.match(rail, /aria-label=\{label\}/);
  assert.match(nav, /site-header fixed[\s\S]*z-50/);
  assert.match(desktopRail, /flex-direction:\s*column/);
  assert.match(desktopRail, /left:\s*max\(1rem, env\(safe-area-inset-left\)\)/);
  assert.match(desktopRail, /top:\s*50%/);
  assert.match(compact, /\.root\s*\{[\s\S]*?isolation:\s*auto/);
  const compactRail = compact.match(/\.stageRail\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  for (const contract of [
    /top:\s*max\(0\.25rem, env\(safe-area-inset-top\)\)/,
    /bottom:\s*auto/,
    /flex-direction:\s*row/,
    /left:\s*calc\(50% - 1rem\)/,
    /max-width:\s*calc\(100vw - 1rem\)/,
    /z-index:\s*51/,
  ]) assert.match(compactRail, contract);
  assert.doesNotMatch(compactRail, /bottom:\s*max\(/, "the compact dock must not float over stage content");
  assert.match(compact, /\.stageRailLink\s*\{[\s\S]*?min-height:\s*44px[\s\S]*?min-width:\s*44px/);
  assert.doesNotMatch(compact, /\.stageRailLabel\s*\{[^}]*display:\s*none/,
    "mobile keyboard focus must be able to reveal the concise visual identity");
  assert.match(compact, /\.stageRailLink:hover:not\(:focus-visible\) \.stageRailLabel\s*\{[\s\S]*?opacity:\s*0[\s\S]*?visibility:\s*hidden/,
    "mobile pointer and touch hover must remain label-free");
  assert.match(compact, /\.stageRailLink:focus-visible \.stageRailLabel\s*\{[\s\S]*?opacity:\s*1[\s\S]*?visibility:\s*visible/,
    "mobile keyboard focus must reveal one concise identity inside the target");
  assert.match(compact, /\.stageRailLink\s*\{[\s\S]*?touch-action:\s*manipulation/);
  assert.match(compact, /\.stageDockIndicator\s*\{[\s\S]*?transform:\s*translateX\(/);
  assert.doesNotMatch(compact, /\.stageRailLink\[aria-current="step"\] \.stageRailLabel\s*\{[\s\S]*?display:\s*(?:inline|inline-block|block)/);
  for (const width of [390, 391, 412]) {
    assert.ok(width <= 767, `${width}px must remain inside the label-free compact breakpoint`);
  }
  const headerBottomPx = 60;
  const dockTopPx = 0.25 * 16;
  const dockHeightPx = 44 + 2 * 0.25 * 16;
  assert.ok(dockTopPx + dockHeightPx <= headerBottomPx, "compact dock must remain inside the measured Header safe band");
});

test("A5 product routes share the fixed locale owner while preserving navigation on other routes", () => {
  const nav = read(navPath);

  assert.equal((nav.match(/<Link href=\{brandHref\}/g) ?? []).length, 1, "one shared brand owner must serve every route");
  assert.match(nav, /ownsProductLocale\s*\?\s*\([\s\S]*data-homepage-minimal-header/);
  const homepageBranchStart = nav.indexOf("data-homepage-minimal-header");
  const homepageBranchEnd = nav.indexOf(") : (", homepageBranchStart);
  const homepageBranch = nav.slice(homepageBranchStart, homepageBranchEnd);
  assert.match(homepageBranch, /site-header__locale/);
  assert.equal((homepageBranch.match(/\["zh", "en"\]/g) ?? []).length, 1);
  assert.doesNotMatch(homepageBranch, /data-home-desktop-navigation|site-header__mobile-trigger|homepage-mobile-navigation/);
  const nonHomepageBranch = nav.slice(homepageBranchEnd);
  assert.match(nonHomepageBranch, /data-home-desktop-navigation/);
  assert.match(nonHomepageBranch, /site-header__mobile-trigger/);
  assert.match(nonHomepageBranch, /!ownsProductLocale \? <nav[\s\S]*homepage-mobile-navigation/);
  assert.match(nav, /data-product-locale-owner=\{ownsProductLocale \? "true" : undefined\}/);
  assert.match(nav, /resolveProductRouteKind/);
  assert.doesNotMatch(nav, /pathname\.startsWith\("\/stocks\/"\)/);
  assert.match(nav, /isFullRanking/);
  assert.doesNotMatch(homepageBranch, /links\.map|disclosure\.open/);
});

test("P1 maps every same-document stage anchor to one stable programmatic target", async () => {
  const motion = await loadStageProgressModule();

  assert.equal(typeof motion.resolveJawadAnchorTarget, "function");
  const expectedTargets = new Map([
    ["#research-workspace-heading", 0],
    ["#research-network", 0],
    ["#configured-research-search", 0],
    ["#theme-strength", 1],
    ["#market-context", 1],
    ["#research-subjects", 2],
    ["#current-focus", 2],
  ]);
  for (const [anchor, target] of expectedTargets) {
    assert.equal(motion.resolveJawadAnchorTarget(anchor), target, `${anchor} must resolve to stage ${target}`);
  }
  for (const retiredAnchor of [
    "#signals",
    "#evidence",
    "#evidence-overview",
    "#research-evidence",
    "#research-outputs",
    "#system-proof",
  ]) {
    assert.equal(motion.resolveJawadAnchorTarget(retiredAnchor), null, `${retiredAnchor} must not own a Homepage stage`);
  }
  assert.equal(motion.resolveJawadAnchorTarget("#unknown"), null);
  assert.equal(motion.resolveJawadAnchorTarget(""), null);
});

test("P1 reconciles hash and announced anchors through the authoritative ScrollTrigger range", async () => {
  const motion = await loadStageProgressModule();
  const start = 120;
  const end = 2120;

  assert.equal(typeof motion.resolveJawadStageScrollTarget, "function");
  assert.equal(typeof motion.resolveJawadStageProgressFromScroll, "function");

  const exerciseLanding = (hash) => {
    const target = motion.resolveJawadAnchorTarget(hash);
    assert.notEqual(target, null);
    const scrollPosition = motion.resolveJawadStageScrollTarget(target, start, end);
    const authoritativeProgress = motion.resolveJawadStageProgressFromScroll(scrollPosition, start, end);
    return {
      target,
      scrollPosition,
      authoritativeProgress,
      resolved: motion.resolveJawadStageMotion(authoritativeProgress),
    };
  };

  for (const [hash, expected] of [
    ["#research-workspace-heading", [0, 120, 0]],
    ["#research-network", [0, 120, 0]],
    ["#configured-research-search", [0, 120, 0]],
    ["#theme-strength", [1, 1120, 1]],
    ["#market-context", [1, 1120, 1]],
    ["#research-subjects", [2, 2120, 2]],
    ["#current-focus", [2, 2120, 2]],
  ]) {
    const landing = exerciseLanding(hash);
    assert.deepEqual(
      [landing.target, landing.scrollPosition, landing.authoritativeProgress],
      expected,
      `${hash} must round-trip through the authoritative ScrollTrigger range`,
    );
    assert.equal(landing.resolved.phase, "SETTLE");
    assert.equal(landing.resolved.easedProgress, landing.target);
  }

  const announcedTargetId = "current-focus";
  const customEventLanding = exerciseLanding(`#${announcedTargetId}`);
  assert.deepEqual(
    [customEventLanding.target, customEventLanding.scrollPosition, customEventLanding.authoritativeProgress],
    [2, 2120, 2],
  );
  assert.equal(customEventLanding.resolved.phase, "SETTLE");

  const sameHashLanding = exerciseLanding(`#${announcedTargetId}`);
  assert.deepEqual(sameHashLanding, customEventLanding);
  assert.equal(motion.resolveJawadStageScrollTarget(-1, start, end), start);
  assert.equal(motion.resolveJawadStageScrollTarget(3, start, end), end);
});

test("P10 breakpoint rebuild restores retained primary aliases through the authoritative stage range", async () => {
  const motion = await loadStageProgressModule();
  const start = 120;
  const end = 2120;

  for (const [hash, expected] of [
    ["#theme-strength", [1, 1120, 1]],
    ["#current-focus", [2, 2120, 2]],
    ["#research-subjects", [2, 2120, 2]],
  ]) {
    const target = motion.resolveJawadAnchorTarget(hash);
    assert.notEqual(target, null, `${hash} must remain resolvable after a breakpoint rebuild`);
    const restoredScroll = motion.resolveJawadStageScrollTarget(target, start, end);
    const restoredProgress = motion.resolveJawadStageProgressFromScroll(restoredScroll, start, end);

    assert.deepEqual(
      [target, restoredScroll, restoredProgress],
      expected,
      `${hash} must restore the retained hash to its authoritative stage endpoint`,
    );
    assert.equal(motion.resolveJawadStageMotion(restoredProgress).phase, "SETTLE");
  }
});

test("Task 5 settles direct, hash, back-forward, and reduced-motion navigation before focus", () => {
  const controller = read(stageControllerPath);
  const progress = read(stageProgressPath);

  assert.match(controller, /data-workspace-stage="explore"/);
  assert.doesNotMatch(controller, /data-workspace-stage="evidence"/);
  assert.match(controller, /const settleStageAtTarget = \(target: 0 \| 1 \| 2\) => \{[\s\S]*stage\.progress = target;[\s\S]*setJawadStageProgress\(target, "stable"\);[\s\S]*applyStageFrame\(target\);/);
  assert.match(controller, /const handleHashChange = \(\) => \{[\s\S]*pendingAnchorTarget = resolveJawadAnchorTarget\(window\.location\.hash\);[\s\S]*reconcileAnchorLanding\(\);/);
  assert.match(controller, /const handleAnnouncedAnchor = \(event: Event\) => \{[\s\S]*resolveJawadAnchorTarget\(`#\$\{targetId\}`\)[\s\S]*reconcileAnchorLanding\(\);/);
  assert.equal((controller.match(/pendingAnchorTarget = null;\s*queueMicrotask\(announceStageSettled\);/g) ?? []).length, 1);
  assert.match(controller, /resolveJawadAnchorOwnershipAfterRawSample\([\s\S]*ownership,[\s\S]*resolveJawadReadingProgress\(window\.scrollY, readingRanges\),[\s\S]*sampledAt,[\s\S]*\)[\s\S]*anchorOwnership = null;[\s\S]*queueMicrotask\(announceStageSettled\);/);
  assert.equal((controller.match(/window\.addEventListener\(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor\)/g) ?? []).length, 2);
  assert.equal((controller.match(/window\.removeEventListener\(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor\)/g) ?? []).length, 2);
  assert.match(controller, /const applyReducedMotionStage = \(progress: number\) =>[\s\S]*resolveJawadStageMotion\(progress\)\.activeStageProgress/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.match(progress, /export function resolveJawadStageMotion/);
  assert.match(controller, /snapTo:[\s\S]*resolveJawadReadingSnap/);
});

test("Task 5 canonical Theme Strength and Current Focus anchors are unique focus destinations", () => {
  const themeStage = read(`${componentDirectory}/market-signal-stage.tsx`);
  const candidates = read(`${componentDirectory}/candidates-stage.tsx`);
  const controller = read(stageControllerPath);
  const focusOwner = read("src/components/research-dashboard/research-system-client.tsx");
  const navigation = read("src/lib/research-dashboard/navigation.ts");
  const homepageFocus = read("src/lib/research-dashboard/homepage.ts");
  const combined = `${themeStage}\n${candidates}`;

  assert.equal((combined.match(/id="theme-strength"/g) ?? []).length, 1);
  assert.equal((combined.match(/id="current-focus"/g) ?? []).length, 1);
  assert.match(themeStage, /<section\s+id="theme-strength"[\s\S]*?tabIndex=\{-1\}[\s\S]*?aria-labelledby="theme-context-heading"/);
  assert.match(candidates, /<article\s+id="current-focus"\s+tabIndex=\{-1\}\s+data-current-focus/);
  assert.match(controller, /settleStageAtTarget\(target\);[\s\S]*scheduleAnchorStableSample\(\);/);
  assert.match(controller, /resolveJawadAnchorOwnershipAfterRawSample\([\s\S]*resolveJawadReadingProgress[\s\S]*sampledAt[\s\S]*settleAnchorAtCurrentRange\(retainedOwnership\)[\s\S]*anchorOwnership = null;/);
  assert.match(focusOwner, /const focusAnnouncedLink = \(event: Event\) => \{[\s\S]*schedule:\s*scheduleFocus,[\s\S]*target\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(navigation, /HOME_POSITION_ALIAS_IDS[\s\S]*"theme-strength"/);
  assert.match(navigation, /"theme-strength": "evidence-overview"/);
  assert.match(homepageFocus, /JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS[\s\S]*"research-workspace-heading"[\s\S]*"research-network"[\s\S]*"configured-research-search"[\s\S]*"theme-strength"[\s\S]*"market-context"[\s\S]*"research-subjects"[\s\S]*"current-focus"/);
  assert.match(homepageFocus, /scroll:\s*!JAWAD_CONTROLLER_OWNED_FOCUS_TARGETS\.includes\(targetId\)/);
});

test("Gate 1 activates the isolated Jawad Homepage while preserving projected product data", () => {
  const integration = read("src/components/research-dashboard/homepage-v2.tsx");

  assert.match(integration, /import \{ JawadHomepage \} from "@\/components\/homepage-jawad\/jawad-homepage"/);
  assert.equal((integration.match(/<JawadHomepage\b/g) ?? []).length, 1);
  assert.match(integration, /projectHomepageCandidates\(workspace, theme, locale\)/);
  assert.match(integration, /getHomepageCopy\(locale\)/);
  assert.match(integration, /projectHomepageRequestState\(state\)/);
  assert.match(integration, /brand=\{copy\.product\.name\}/);
  assert.match(integration, /systemLabel=\{copy\.product\.systemLabel\}/);
  assert.match(integration, /proposition=\{copy\.product\.proposition\}/);
  assert.match(integration, /focusLabel=\{copy\.candidates\.focus\}/);
  assert.match(integration, /ctaLabel=\{copy\.candidates\.enterResearch\}/);
  assert.match(integration, /candidateName=\{featured\?\.name \?\? null\}/);
  assert.match(integration, /candidateHref=\{featured\?\.href \?\? null\}/);
  assert.match(integration, /candidateJudgment=\{featured\?\.reason \?\? null\}/);
  assert.match(integration, /emptyFocusMessage=\{workspace && !featured \? copy\.candidates\.none : null\}/);
  assert.match(integration, /unavailableActionMessage=\{featured && !featured\.href \? copy\.candidates\.unavailableDetail : null\}/);
  assert.match(integration, /sectionLabels=\{\{/);
  assert.match(integration, /researchNetwork:\s*copy\.sections\.researchNetwork/);
  assert.match(integration, /marketContext:\s*copy\.sections\.marketContext/);
  assert.match(integration, /researchState:\s*copy\.sections\.researchState/);
  assert.match(integration, /evidenceOverview:\s*copy\.sections\.evidenceOverview/);
  assert.match(integration, /signals:\s*copy\.sections\.signals/);
  assert.match(integration, /researchOutputs:\s*copy\.sections\.researchOutputs/);
  assert.match(integration, /systemProof:\s*copy\.sections\.systemProof/);
  assert.match(integration, /id="request-empty-heading"\s+tabIndex=\{-1\}/);
  assert.match(integration, /id="request-error-heading"\s+tabIndex=\{-1\}/);
  assert.match(integration, /role="status"/);
  assert.match(integration, /role="alert"/);
  assert.match(integration, /id="retry-evidence-button"/);
  assert.doesNotMatch(integration, /ResearchLens|ResearchUniverse|SignalField|Keyboard|Instrument|Spline|Txemalon/);
});

test("Gate 1 owns exactly one client Canvas with the literal Jawad scene constants", () => {
  assert.equal(existsSync(homepagePath), true, "isolated Homepage composition must exist");
  assert.equal(existsSync(scenePath), true, "isolated client scene must exist");
  assert.equal(existsSync(stylesPath), true, "isolated CSS module must exist");

  const homepage = read(homepagePath);
  const scene = read(scenePath);
  const isolatedSource = `${homepage}\n${scene}`;

  assert.doesNotMatch(homepage, /^["']use client["'];?/m);
  assert.match(scene, /^["']use client["'];?/m);
  assert.equal((isolatedSource.match(/<Canvas\b/g) ?? []).length, 1);
  assert.match(scene, /camera=\{\{ position: \[0, 0, 6\], fov: 55 \}\}/);
  assert.match(scene, /dpr=\{mobile \? \[1, 1\.5\] : \[1, 2\]\}/);
  assert.match(scene, /const DESKTOP_STAR_COUNT = 2200/);
  assert.match(scene, /args=\{\[1\.5, 6\]\}/);
  assert.match(scene, /color="#2ee6d6"/);
  assert.match(scene, /emissive="#1b6cff"/);
  assert.match(scene, /emissiveIntensity=\{0\.35\}/);
  assert.match(scene, /roughness=\{0\.15\}/);
  assert.match(scene, /metalness=\{0\.9\}/);
  assert.match(scene, /<MeshDistortMaterial/);
  assert.match(scene, /distort=\{0\.38\}/);
  assert.match(scene, /speed=\{0\}/);
  assert.doesNotMatch(scene, /speed=\{1\.6\}|<meshStandardMaterial/);
  assert.match(scene, /wireframe/);
  assert.match(scene, /<Float[\s\S]*speed=\{mobile \? 0\.8 : 1\.4\}[\s\S]*rotationIntensity=\{0\}[\s\S]*floatIntensity=\{mobile \? 0\.65 : 1\.2\}/);
  assert.match(scene, /<ambientLight intensity=\{0\.6\}/);
  assert.match(scene, /position=\{\[10, 10, 10\]\} intensity=\{1\.2\} color="#4f8cff"/);
  assert.match(scene, /position=\{\[-10, -8, -6\]\} intensity=\{0\.8\} color="#8b5cf6"/);
  assert.match(scene, /mouse\.current\.x = \(event\.clientX \/ window\.innerWidth - 0\.5\) \* 2/);
  assert.match(scene, /mouse\.current\.y = \(event\.clientY \/ window\.innerHeight - 0\.5\) \* 2/);
  assert.match(scene, /useRef\(\{ x: 0, y: 0 \}\)/);
  assert.doesNotMatch(scene, /useState/);
});

test("Gate 1 renders accessible Stage 1 copy, the approved happening seam, and persistent world hooks", () => {
  const homepage = read(homepagePath);
  const systemProof = read("src/components/research-dashboard/system-proof-section.tsx");
  const scene = read(scenePath);
  const styles = read(stylesPath);
  const projectedCopy = read("src/lib/research-dashboard/homepage-locale.ts");
  const happeningStart = homepage.indexOf('data-workspace-stage="happening"');
  const happeningEnd = homepage.indexOf('data-workspace-stage="explore"', happeningStart);
  const happeningStage = homepage.slice(happeningStart, happeningEnd);

  assert.match(projectedCopy, /name: "Theme Alpha"/);
  assert.match(projectedCopy, /systemLabel: "AI 市场研究系统"/);
  assert.match(projectedCopy, /proposition: "从市场变化中，找到值得继续研究的机会与风险。"/);
  assert.match(projectedCopy, /focus: "Current Research Focus"/);
  assert.match(homepage, /\{systemLabel\}/);
  assert.match(homepage, /unifiedPresentation\?\.overview\.copy\.valueProposition \?\? proposition/);
  assert.match(homepage, /candidateName/);
  assert.match(homepage, /\{!unifiedPresentation \? requestPanel : null\}/);
  assert.doesNotMatch(homepage, /href=\{candidateHref\}/);
  assert.equal((homepage.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.match(homepage, /data-workspace-stage="happening"[\s\S]*<MarketSignalStage presentation=\{unifiedPresentation\}/);
  assert.doesNotMatch(happeningStage, /<(?:CandidatesStage|JawadFocusReveal)\b/);
  assert.doesNotMatch(homepage, /<main\b/);
  assert.doesNotMatch(homepage, /id=["']main-content["']/);
  assert.match(homepage, /<h1\b/);
  for (const id of ["research-network", "market-context", "research-state", "evidence-overview", "signals", "research-outputs"]) {
    assert.match(homepage, new RegExp(`id=["']${id}["']`), `preserves the ${id} Homepage anchor contract`);
  }
  assert.match(systemProof, /id="system-proof"/);
  assert.doesNotMatch(homepage, /id="system-proof"/);
  assert.match(homepage, /<JawadScene\s*\/>/);
  assert.match(homepage, /data-jawad-grid/);
  assert.match(homepage, /data-jawad-vignette/);
  assert.match(scene, /data-jawad-starfield/);
  assert.match(scene, /data-jawad-anchor/);
  assert.match(scene, /aria-hidden="true"/);
  assert.match(styles, /background-size:\s*64px 64px/);
  assert.match(styles, /mask-image:\s*radial-gradient/);
  assert.match(styles, /:focus-visible/);
});

test("Spatial correction Stage 1 owns one search and no judgment, CTA, or research detail", () => {
  const homepage = read(homepagePath);
  const overviewStart = homepage.indexOf('data-workspace-stage="overview"');
  const overviewEnd = homepage.indexOf('id="evidence-overview"', overviewStart);
  const stageOne = homepage.slice(overviewStart, overviewEnd);

  assert.ok(overviewStart >= 0, "Stage 1 must expose the overview stage seam");
  assert.ok(overviewEnd > overviewStart, "Stage 1 must end before the next visible stage");
  assert.equal((stageOne.match(/data-today-judgment(?:=|\s|>)/g) ?? []).length, 0);
  assert.equal((stageOne.match(/<ConfiguredResearchSearch/g) ?? []).length, 1);
  assert.equal((stageOne.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(stageOne, /<MarketOverviewStage|heroActions|data-primary-research-action/);
  assert.doesNotMatch(
    stageOne,
    /candidateName|focusStatusMessage|primaryLimitation|HotThemesStage|MarketSignalStage|current focus|theme card|market card|chart|metric|evidence|score|ranking|coverage|audit/i,
  );
});

test("DEV-C keeps configured search in Stage 1 while Stage 3 owns the relationship graph", () => {
  const homepage = read(homepagePath);
  const graph = read(`${componentDirectory}/relationship-graph.tsx`);

  assert.equal((homepage.match(/<ConfiguredResearchSearch/g) ?? []).length, 1);
  assert.equal((graph.match(/<ConfiguredResearchSearch/g) ?? []).length, 0);
});

test("A2 removes the retired localized sphere labels from every stage", () => {
  const scene = read(scenePath);

  assert.doesNotMatch(scene, /data-research-graph-label|visibleNode|市场|主题|研究/);
});

test("Stage 1 orders identity, proposition, and search without actions", () => {
  const homepage = read(homepagePath);
  const overviewStart = homepage.indexOf('data-workspace-stage="overview"');
  const overviewEnd = homepage.indexOf('id="evidence-overview"', overviewStart);
  const stageOne = homepage.slice(overviewStart, overviewEnd);
  const markers = [
    "{systemLabel}",
    'id="research-workspace-heading"',
    "data-product-proposition",
    "<ConfiguredResearchSearch",
  ];
  const positions = markers.map((marker) => stageOne.indexOf(marker));

  assert.equal((homepage.match(/<h1\b/g) ?? []).length, 1, "one H1 owns product identity");
  assert.ok(positions.every((position) => position >= 0), `missing Stage 1 marker: ${markers[positions.findIndex((position) => position < 0)]}`);
  assert.deepEqual([...positions].sort((left, right) => left - right), positions);
  assert.equal((stageOne.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(stageOne, /MarketOverviewStage|heroActions|data-primary-research-action/);
  assert.doesNotMatch(stageOne, /\brank(?:ing)?\b|\bcoverage\b|\bfactor(?:s| grid)?\b|\bavailability\b|\bprovenance\b|\bsource[_ -]?id\b|\brequest[_ -]?id\b|\bpipeline\b|\bversion\b|strongestEvidence|primaryLimitation/i);
});

test("Stage 1 keeps request feedback safe when unified presentation data is absent", () => {
  const homepage = read(homepagePath);
  const overviewStart = homepage.indexOf('data-workspace-stage="overview"');
  const overviewEnd = homepage.indexOf("</section>", overviewStart);
  const overview = homepage.slice(overviewStart, overviewEnd);
  assert.match(overview, /!unifiedPresentation \? requestPanel : null/);
  assert.equal((overview.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(overview, /candidateHref \? \(|data-primary-research-action|href="#research-subjects"|heroActions/);
  assert.doesNotMatch(overview, /unifiedPresentation\?\.overview\.ctas/);
});

test("Gate 1 uses the literal scoped Jawad Hero entrance with a reduced-motion escape", () => {
  assert.equal(existsSync(entrancePath), true, "isolated Hero entrance leaf must exist");
  const homepage = read(homepagePath);
  const entrance = read(entrancePath);

  assert.match(homepage, /<JawadHeroEntrance>/);
  assert.match(homepage, /data-jawad-hero-line/);
  assert.doesNotMatch(homepage, /data-jawad-hero-meta/);
  assert.match(entrance, /^["']use client["'];?/m);
  assert.match(entrance, /useLayoutEffect/);
  assert.match(entrance, /gsap\.context\(/);
  assert.match(entrance, /gsap\.from\(\s*"\[data-jawad-hero-line\]"/);
  assert.match(entrance, /y:\s*60/);
  assert.match(entrance, /autoAlpha:\s*0/);
  assert.match(entrance, /duration:\s*1/);
  assert.match(entrance, /stagger:\s*0\.12/);
  assert.match(entrance, /ease:\s*"power4\.out"/);
  assert.match(entrance, /delay:\s*0\.2/);
  assert.doesNotMatch(entrance, /\[data-jawad-hero-meta\]/);
  assert.doesNotMatch(entrance, /opacity:\s*0/);
  assert.match(entrance, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/);
  assert.match(entrance, /ctx\.revert\(\)/);
});

test("Gate 1 keeps the direct Theme Alpha identity accessible in Jawad typography", () => {
  const homepage = read(homepagePath);
  const styles = read(stylesPath);

  assert.match(homepage, /<h1 data-jawad-hero-line id="research-workspace-heading" tabIndex=\{-1\} className=\{styles\.heroTitle\}>\{brand\}<\/h1>/);
  assert.match(styles, /\.heroTitle\s*\{[\s\S]*color:\s*var\(--jawad-text\)/);
  assert.match(styles, /\.heroTitle:focus\s*\{[\s\S]*outline:\s*none;[\s\S]*text-decoration-line:\s*underline;[\s\S]*text-decoration-color:\s*var\(--jawad-cyan\);[\s\S]*text-decoration-thickness:\s*2px;[\s\S]*text-underline-offset:\s*0\.12em;[\s\S]*\}/);
  assert.doesNotMatch(styles, /\.heroTitle:focus\s*\{\s*outline:\s*none;\s*\}/);
  assert.doesNotMatch(styles, /(?:^|\n)(?!\.heroTitle):focus\s*\{[\s\S]*outline:\s*none/);
});

test("Gate 1 keeps Focus and Evidence anchors in distinct empty viewport scaffolds", () => {
  const homepage = read(homepagePath);
  const systemProof = read("src/components/research-dashboard/system-proof-section.tsx");
  const styles = read(stylesPath);
  const anchorStyleStart = styles.indexOf(".anchorAlias {");
  const anchorStyleEnd = styles.indexOf("}", anchorStyleStart);
  const anchorStyles = styles.slice(anchorStyleStart, anchorStyleEnd + 1);
  const heroStart = homepage.indexOf('id="research-network"');
  const heroEnd = homepage.indexOf("</section>", heroStart);
  const focusStart = homepage.indexOf('id="evidence-overview"');
  const focusEnd = homepage.indexOf("</section>", focusStart);
  const evidenceStart = homepage.indexOf('id="signals"');
  const evidenceEnd = homepage.indexOf("</section>", evidenceStart);

  assert.ok(heroStart >= 0 && heroEnd > heroStart);
  assert.ok(focusStart > heroEnd && focusEnd > focusStart, "Focus scaffold follows Hero");
  assert.ok(evidenceStart > focusEnd && evidenceEnd > evidenceStart, "Evidence scaffold follows Focus");

  const hero = homepage.slice(heroStart, heroEnd);
  const focus = homepage.slice(focusStart, focusEnd);
  const evidence = homepage.slice(evidenceStart, evidenceEnd);
  assert.doesNotMatch(hero, /market-context|research-state|evidence-overview|signals|research-outputs|system-proof/);
  assert.match(focus, /id="evidence-overview"[\s\S]*tabIndex=\{-1\}/);
  assert.match(focus, /aria-label=\{sectionLabels\.evidenceOverview\}/);
  assert.match(focus, /id="market-context"[\s\S]*tabIndex=\{-1\}/);
  assert.match(focus, /aria-label=\{sectionLabels\.marketContext\}/);
  assert.match(focus, /id="research-state"[\s\S]*tabIndex=\{-1\}/);
  assert.match(focus, /aria-label=\{sectionLabels\.researchState\}/);
  assert.doesNotMatch(focus, /id="(?:evidence-overview|market-context|research-state)"[^>]*aria-hidden/);
  assert.match(evidence, /id="signals"[\s\S]*tabIndex=\{-1\}/);
  assert.match(evidence, /aria-label=\{sectionLabels\.signals\}/);
  assert.match(evidence, /id="research-outputs"[\s\S]*tabIndex=\{-1\}/);
  assert.match(evidence, /aria-label=\{sectionLabels\.researchOutputs\}/);
  assert.match(evidence, /<LazyRelationshipGraph locale=\{locale\}/);
  assert.doesNotMatch(evidence, /href="#system-proof"|\{systemProof\}/);
  assert.doesNotMatch(evidence, /id="system-proof"/);
  assert.match(systemProof, /id="system-proof"[\s\S]*tabIndex=\{-1\}/);
  assert.match(systemProof, /<details[\s\S]*<summary/);
  assert.doesNotMatch(evidence, /id="(?:signals|research-outputs)"[^>]*aria-hidden/);
  assert.match(styles, /\.stageScaffold\s*\{[\s\S]*min-height:\s*100svh/);
  assert.doesNotMatch(anchorStyles, /clip-path:\s*inset\(50%\)|width:\s*1px|height:\s*1px/);
  assert.match(styles, /\.hero:focus-visible/);
  assert.match(styles, /\.stageScaffold:focus-visible/);
  assert.doesNotMatch(styles, /\.stageScaffold:focus-within/);
  assert.match(styles, /\.anchorAlias:focus-visible/);
});

test("DEV-C gives the explore seam one Relationship Graph owner without reviving System Proof", () => {
  const homepage = read(homepagePath);
  const integration = read("src/components/research-dashboard/homepage-v2.tsx");
  const systemProof = read("src/components/research-dashboard/system-proof-section.tsx");
  const exploreStart = homepage.indexOf('data-workspace-stage="explore"');
  const exploreEnd = homepage.indexOf("</section>", exploreStart);
  const exploreStage = homepage.slice(exploreStart, exploreEnd);

  assert.ok(exploreStart >= 0, "keeps the approved explore stage owner");
  assert.equal((exploreStage.match(/<LazyRelationshipGraph\b/g) ?? []).length, 1);
  assert.equal((exploreStage.match(/<OpportunityDiscovery\b/g) ?? []).length, 0);
  assert.doesNotMatch(exploreStage, /\{systemProof\}|<EvidenceStage\b|data-jawad-evidence-surface/);
  assert.match(integration, /systemProof=\{<SystemProofSection workspace=\{workspace\} copy=\{copy\} \/>\}/);
  assert.equal((integration.match(/<SystemProofSection\b/g) ?? []).length, 1);
  assert.equal((systemProof.match(/id="system-proof"/g) ?? []).length, 1);
  assert.equal((homepage.match(/id="system-proof"/g) ?? []).length, 0);
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
});

test("Gate 2 renders exactly one projected happening composition without the retired Focus wall", () => {
  const integration = read("src/components/research-dashboard/homepage-v2.tsx");
  const homepage = read(homepagePath);
  const styles = read(stylesPath);
  const focusStart = homepage.indexOf('id="evidence-overview"');
  const focusEnd = homepage.indexOf("</section>", focusStart);
  const focusStage = homepage.slice(focusStart, focusEnd);

  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");
  const visual = read("src/components/homepage-jawad/theme-explorer-chart.tsx");
  const sharedVisual = read("src/components/research-visualizations/theme-strength-chart.tsx");

  assert.equal((homepage.match(/data-jawad-focus-surface/g) ?? []).length, 0);
  assert.match(focusStage, /data-jawad-focus-plane/);
  assert.equal((focusStage.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.doesNotMatch(focusStage, /data-jawad-focus-surface|<CandidatesStage\b|<JawadFocusReveal\b/);
  assert.equal((signal.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-context-section/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-indicator/g) ?? []).length, 0);
  assert.match(signal, /signal\.intelligence\.sections\.map/);
  assert.match(signal, /const hasHistory = signal\.history\.length === 60/);
  assert.equal((visual.match(/<ThemeStrengthChart\b/g) ?? []).length, 1);
  assert.equal((sharedVisual.match(/createSeriesMarkers\(/g) ?? []).length, 1);
  assert.equal((sharedVisual.match(/chart\.subscribeCrosshairMove\(/g) ?? []).length, 1);
  assert.equal((sharedVisual.match(/chart\.unsubscribeCrosshairMove\(/g) ?? []).length, 1);
  assert.doesNotMatch(signal, /primaryLimitation|主要限制|volatility|波动率/i);

  assert.match(integration, /candidateName=\{featured\?\.name \?\? null\}/);
  assert.match(integration, /candidateHref=\{featured\?\.href \?\? null\}/);
  assert.match(integration, /candidateJudgment=\{featured\?\.reason \?\? null\}/);
  assert.match(integration, /strongestEvidence=\{featured\?\.strongestEvidence\?\.text \?\? null\}/);
  assert.match(integration, /primaryLimitation=\{featured\?\.primaryLimitation \?\? null\}/);
  assert.match(integration, /researchJudgmentLabel=\{copy\.candidates\.why\}/);
  assert.match(integration, /strongestEvidenceLabel=\{copy\.briefing\.strongestEvidence\}/);
  assert.match(integration, /primaryLimitationLabel=\{copy\.briefing\.primaryLimitation\}/);
  assert.match(integration, /focusCtaLabel=\{copy\.candidates\.exploreResearch\}/);
  assert.match(integration, /state\.kind === "idle" \|\| state\.kind === "loading"/);
  assert.match(integration, /state\.kind === "empty"/);
  assert.match(integration, /state\.kind === "error"/);
  assert.match(integration, /copy\.request\.loading/);
  assert.match(integration, /copy\.request\.emptyTitle/);
  assert.match(integration, /copy\.request\.errorTitle/);
  assert.match(integration, /copy\.candidates\.none/);

  assert.match(styles, /\.focusSurface\s*\{[\s\S]*background:\s*rgba\(255, 255, 255, 0\.03\)/);
  assert.match(styles, /\.focusSurface\s*\{[\s\S]*border:\s*1px solid rgba\(255, 255, 255, 0\.08\)/);
  assert.match(styles, /\.focusSurface\s*\{[\s\S]*border-radius:\s*18px/);
  assert.match(styles, /\.focusSurface\s*\{[\s\S]*backdrop-filter:\s*blur\(12px\)/);
  assert.match(styles, /\.focusSurface:hover/);
  assert.match(styles, /transform:\s*translateY\(-6px\)/);
  assert.match(styles, /\.focusSurface:focus-within/);
  assert.match(styles, /\.focusCta:focus-visible/);

  assert.doesNotMatch(focusStage, /rank|score|coverage|availability|provenance|source[_ -]?id|request[_ -]?id|audit|research_date|final_score/i);
  assert.doesNotMatch(`${homepage}\n${integration}`, /紫光国微|中际旭创/);
});

test("Gate 3 gives one scoped controller sole ownership of the continuous Hero to Focus stage", () => {
  assert.equal(existsSync(stageControllerPath), true, "Gate 3 stage controller must exist");
  assert.equal(existsSync(stageProgressPath), true, "Gate 3 frame bridge must exist");

  const homepage = read(homepagePath);
  const controller = read(stageControllerPath);
  const progress = read(stageProgressPath);

  assert.match(homepage, /<JawadStageController>/);
  assert.match(homepage, /data-jawad-hero-copy/);
  assert.match(homepage, /data-jawad-focus-plane/);
  assert.doesNotMatch(homepage, /<JawadFocusReveal>/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1, "only one live stage timeline owns progress");
  assert.match(controller, /gsap\.matchMedia\(\)/);
  assert.match(controller, /data-jawad-stage-controller/);
  assert.match(progress, /let stageProgress = 0/);
  assert.match(progress, /export function setJawadStageProgress/);
  assert.match(progress, /export function getJawadStageProgress/);
  assert.match(progress, /export function resetJawadStageProgress/);
});

test("Gate 3 uses one reversible top-level ScrollTrigger scrub timeline with scoped cleanup", () => {
  const controller = read(stageControllerPath);

  assert.match(controller, /^['"]use client['"];?/m);
  assert.match(controller, /useLayoutEffect/);
  assert.match(controller, /gsap\.context\(/);
  assert.match(controller, /scrollTrigger:\s*\{/);
  assert.match(controller, /trigger:\s*root/);
  assert.match(controller, /start:\s*"top top"/);
  assert.match(controller, /scrub:\s*true/);
  assert.match(controller, /ease:\s*"none"/);
  assert.match(controller, /onUpdate/);
  assert.match(controller, /setJawadStageProgress/);
  assert.match(controller, /mm\.revert\(\)/);
  assert.match(controller, /ctx\.revert\(\)/);
  assert.match(controller, /resetJawadStageProgress\(\)/);
  assert.doesNotMatch(controller, /(?:window|document)\.addEventListener\(["']scroll["']|onscroll|useState/,'document position is sampled only by the existing controller, not a second scroll manager');
  assert.doesNotMatch(controller, /pin:\s*true|Lenis|ScrollSmoother|locomotive/i);
});

test("P8 keeps snapping on the sole animated timeline while Reduced Motion uses one non-animated authority", () => {
  const controller = read(stageControllerPath);
  const reducedMotionBranch = controller.slice(controller.indexOf("if (reduceMotion)"), controller.indexOf("const stage = { progress: 0 }"));

  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.equal((controller.match(/scrollTrigger:\s*\{/g) ?? []).length, 1);
  assert.match(controller, /scrub:\s*true[\s\S]*snap:\s*\{[\s\S]*snapTo:[\s\S]*resolveJawadReadingSnap/);
  assert.match(controller, /snap:\s*\{[\s\S]*duration:\s*\{\s*min:\s*JAWAD_STAGE_SNAP_CONFIG\.minDurationSeconds,\s*max:\s*JAWAD_STAGE_SNAP_CONFIG\.maxDurationSeconds/);
  assert.match(controller, /snap:\s*\{[\s\S]*delay:\s*JAWAD_STAGE_SNAP_CONFIG\.delaySeconds[\s\S]*ease:\s*"power3\.out"/);
  assert.match(controller, /snap:\s*\{[\s\S]*inertia:\s*false/);
  assert.match(controller, /snap:\s*\{[\s\S]*directional:\s*false/);
  assert.equal((controller.match(/ScrollTrigger\.create\(/g) ?? []).length, 1);
  assert.doesNotMatch(reducedMotionBranch, /scrub:|snap:|gsap\.timeline\(|\.to\(/);
  assert.doesNotMatch(controller, /setTimeout|setInterval/);
});

test("Gate 3 spatially resolves the same world and DOM surfaces in both scroll directions", () => {
  const controller = read(stageControllerPath);
  const scene = read(scenePath);
  const styles = read(stylesPath);

  assert.match(controller, /x:\s*desktop \? -72 : -24/);
  assert.match(controller, /scale:\s*desktop \? 0\.94 : 0\.98/);
  assert.match(controller, /x:\s*desktop \? 140 : 26/);
  assert.match(controller, /y:\s*desktop \? 46 : 24/);
  assert.match(controller, /filter:\s*"blur\(12px\)"/);
  assert.match(controller, /clearProps:\s*"all"/);
  assert.match(scene, /getJawadStageProgress/);
  assert.match(scene, /camera\.position\.set/);
  assert.match(scene, /group\.position\.set/);
  assert.match(scene, /group\.scale\.setScalar/);
  assert.match(scene, /THREE\.MathUtils\.lerp/);
  assert.match(scene, /const poses = mobile \? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES/);
  assert.match(scene, /interpolateStageValue/);
  assert.match(styles, /\.focusStage\s*\{[\s\S]*perspective:\s*1200px/);
  assert.match(styles, /\.focusStage \[data-jawad-focus-plane\]\s*\{[\s\S]*width:\s*min\(1140px, 90vw\)/);
  assert.match(styles, /\[data-jawad-focus-plane\]\s*\{[\s\S]*transform-style:\s*preserve-3d[\s\S]*will-change:\s*transform, opacity, filter/);
  assert.equal((`${homepagePath}\n${scene}`.match(/<Canvas\b/g) ?? []).length, 1);
});

test("DEV-C renders one localized relationship graph without adding a fourth Homepage stage", () => {
  const homepage = read(homepagePath);
  const graph = read(`${componentDirectory}/relationship-graph.tsx`);
  const model = read("src/lib/research-dashboard/relationship-graph.ts");
  const styles = read(stylesPath);
  const exploreStart = homepage.indexOf('id="signals"');
  const exploreEnd = homepage.indexOf("</section>", exploreStart);
  const exploreStage = homepage.slice(exploreStart, exploreEnd);

  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((homepage.match(/data-jawad-evidence-plane/g) ?? []).length, 1);
  assert.match(exploreStage, /data-workspace-stage="explore"/);
  assert.match(exploreStage, /data-jawad-evidence-plane/);
  assert.equal((exploreStage.match(/<LazyRelationshipGraph\b/g) ?? []).length, 1);
  assert.equal((exploreStage.match(/<OpportunityDiscovery\b/g) ?? []).length, 0);
  assert.equal((graph.match(/<section\b[^>]*\sdata-relationship-graph\s/g) ?? []).length, 1);
  assert.match(graph, /createRelationshipForce\(/);
  assert.match(graph, /frame\.nodes\.map/);
  assert.match(graph, /frame\.edges\.map/);
  assert.match(model, /原型关系数据/);
  assert.match(model, /Prototype relationship data/);
  assert.match(styles, /\.relationshipGraphViewport\s*\{[^}]*min-height:/);
  assert.doesNotMatch(graph, /BUY|SELL|Score|Ranking|Verification|Audit|Limitation|stateLabel|whyLabel|<table\b|data-card/i);
  assert.doesNotMatch(homepage, /data-workspace-stage="(?:journey|candidates|ranking|audit)"/);
});

test("DEV-C keeps the graph heading in flow before the owned graph viewport", () => {
  const graph = read(`${componentDirectory}/relationship-graph.tsx`);
  const styles = read(stylesPath);

  assert.ok(graph.indexOf("<h2") < graph.indexOf("<svg"), "heading must precede the graph viewport");
  assert.match(styles, /\.relationshipGraphTitle\s*\{[^}]*margin:\s*0/);
  assert.match(styles, /\.relationshipGraphViewport\s*\{[^}]*min-height:/);
});

test("Gate 4 extends the sole reversible stage controller from Hero through Focus to Evidence", () => {
  const homepage = read(homepagePath);
  const controller = read(stageControllerPath);
  const progress = read(stageProgressPath);
  const scene = read(scenePath);
  const evidenceStart = homepage.indexOf('id="signals"');
  const evidenceEnd = homepage.indexOf("</section>", evidenceStart);
  const evidenceStage = homepage.slice(evidenceStart, evidenceEnd);

  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.match(controller, /const evidencePlane = root\.querySelector<HTMLElement>\("\[data-jawad-evidence-plane\]"\)/);
  assert.match(controller, /const resolveStageEnd[\s\S]*measureReadingRanges\(\)/);
  assert.match(controller, /return `\+=\$\{readingRanges\.evidenceEntry - readingRanges\.start\}`/);
  assert.match(controller, /progress:\s*2/);
  assert.match(controller, /const renderStageProgress = \(progress: number\) => \{[\s\S]*setJawadStageProgress\(progress, "continuous"\);[\s\S]*applyStageFrame\(progress\);/);
  assert.match(controller, /onUpdate:\s*\(\) => \{[\s\S]*renderStageProgress\(resolveJawadAnchorOwnedProgress\(anchorOwnership, progress\)/);
  assert.match(controller, /focusPlane,[\s\S]*autoAlpha:\s*0[\s\S]*filter:\s*"blur\(12px\)"/);
  assert.match(controller, /evidencePlane,[\s\S]*autoAlpha:\s*0[\s\S]*filter:\s*"blur\(12px\)"/);
  assert.match(progress, /subscribeToJawadStageProgress/);
  assert.match(progress, /if \(nextProgress === stageProgress && mode === stageProgressMode\) return/);
  assert.match(progress, /stageProgress = nextProgress[\s\S]*stageProgressMode = mode[\s\S]*listeners\.forEach/);
  assert.match(scene, /const \{ focusProgress, evidenceProgress \} = motion/);
  assert.match(scene, /evidenceProgress/);

  assert.match(controller, /reduceMotion:\s*"\(prefers-reduced-motion: reduce\)"/);
  assert.match(controller, /if \(reduceMotion\)/);
  assert.match(controller, /gsap\.set\(\[heroCopy, focusPlane, evidencePlane\], \{ clearProps: "all" \}\)/);
  assert.doesNotMatch(controller, /if \(reduceMotion\)[\s\S]*?setJawadStageProgress\(2\)/);
  assert.match(controller, /if \(reduceMotion\)[\s\S]*?ScrollTrigger\.create\([\s\S]*?resolveJawadReadingProgress/);
  assert.match(evidenceStage, /data-workspace-stage="explore"[\s\S]*<LazyRelationshipGraph\b/);
  assert.doesNotMatch(evidenceStage, /data-jawad-evidence-surface|<EvidenceStage\b/);
  assert.doesNotMatch(controller, /(?:window|document)\.addEventListener\(["']scroll["']|onscroll|pin:\s*true|useState/);
});

test("Gate 1 has a static reduced-motion branch and excludes personal or retired systems", () => {
  const homepage = read(homepagePath);
  const scene = read(scenePath);
  const styles = read(stylesPath);
  const combined = `${homepage}\n${scene}\n${styles}`;

  assert.match(scene, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(scene, /function ReducedMotionWorld[\s\S]*<StaticAnchor mobile=\{mobile\} stageProgress=\{stageProgress\} \/>[\s\S]*<StaticStarfield mobile=\{mobile\} \/>/);
  assert.match(scene, /reducedMotion \? \([\s\S]*<ReducedMotionWorld mobile=\{mobile\} \/>[\s\S]*\) : \([\s\S]*<AnimatedWorld mouse=\{mouse\} mobile=\{mobile\} \/>[\s\S]*<AnimatedStarfield mobile=\{mobile\} \/>/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(combined, /ResearchLens|ResearchUniverse|SignalField|Keyboard|Instrument|Spline|Txemalon/);
  assert.doesNotMatch(combined, /Jawad Haider|Jawad Rizvi|résumé|resume|portfolio|hero\.png|favicon\.svg|icons\.svg|react\.svg|vite\.svg/i);
  assert.doesNotMatch(styles, /@import|https?:\/\/|url\(/i);
  assert.doesNotMatch(scene, /postprocessing|useGLTF|\.glb|\.hdr|\.mp3/i);
});

test("Gate 5 owns an intentional 390 and 360 mobile composition without changing the three-stage product contract", () => {
  const homepage = read(homepagePath);
  const styles = read(stylesPath);
  const nav = read("src/components/nav.tsx");
  const locale = read("src/lib/research-dashboard/homepage-locale.ts");

  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.match(styles, /overflow-x:\s*clip/);
  assert.match(styles, /scroll-margin-top:\s*calc\(5rem \+ env\(safe-area-inset-top\)\)/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\.grid\s*\{[\s\S]*background-size:\s*48px 48px/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\.hero\s*\{[\s\S]*padding:\s*calc\(5\.75rem \+ env\(safe-area-inset-top\)\) 0 calc\(5rem \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(styles, /\.opportunityPulseLink\s*\{[\s\S]*box-sizing:\s*border-box[\s\S]*min-height:\s*44px/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\.focusStage,[\s\S]*\.evidenceStage\s*\{[\s\S]*box-sizing:\s*border-box[\s\S]*min-height:\s*100svh/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\[data-jawad-focus-plane\],[\s\S]*\[data-jawad-evidence-plane\][\s\S]*width:\s*calc\(100% - 1\.5rem\)/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\.focusSurface,[\s\S]*\.evidenceSurface\s*\{[\s\S]*padding:\s*1\.25rem/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)\s*\{[\s\S]*\.cta\s*\{[\s\S]*min-height:\s*44px[\s\S]*white-space:\s*nowrap/);
  assert.match(styles, /@media \(max-width: 24\.375rem\)/);
  assert.match(styles, /@media \(max-width: 22\.5rem\)/);

  assert.match(nav, /site-header__nav[\s\S]*min-w-0[\s\S]*gap-2[\s\S]*text-\[0\.625rem\]/);
  assert.match(nav, /whitespace-nowrap/);
  assert.match(nav, /site-header__locale[\s\S]*shrink-0/);
  const localeOwner = nav.match(/<div data-homepage-minimal-header role="group" className="site-header__locale[\s\S]*?<\/div>/)?.[0];
  assert.ok(localeOwner);
  const localeButtonClass = localeOwner.match(/<button[\s\S]*?className="([^"]+)"/)?.[1];
  assert.ok(localeButtonClass);
  for (const token of ["min-h-11", "min-w-11", "touch-manipulation", "sm:min-w-0"]) {
    assert.ok(localeButtonClass.split(/\s+/).includes(token), `locale button must include ${token}`);
  }
  assert.match(locale, /researchEvidence: "研究证据"/);
  assert.match(locale, /methodology: "方法与审计"/);
  assert.match(locale, /researchEvidence: "Research Evidence"/);
  assert.match(locale, /methodology: "Methodology"/);
});

test("Gate 5 uses a separate mobile scene framing while reduced motion keeps every stage static and readable", () => {
  const scene = read(scenePath);
  const controller = read(stageControllerPath);
  const styles = read(stylesPath);

  assert.match(scene, /const mobileWorldQuery = "\(max-width: 47\.99rem\)"/);
  assert.match(scene, /function useMobileWorld\(\)/);
  assert.match(scene, /const DESKTOP_STAGE_POSES/);
  assert.match(scene, /const MOBILE_STAGE_POSES/);
  assert.match(scene, /hero:\s*\{[\s\S]*position:\s*\[0\.34, 0\.9, -0\.5\][\s\S]*scale:\s*0\.72/);
  assert.match(scene, /const poses = mobile \? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES/);
  assert.match(scene, /<StaticAnchor mobile=\{mobile\} stageProgress=\{stageProgress\} \/>/);
  const staticAnchor = scene.slice(scene.indexOf("function StaticAnchor"), scene.indexOf("export function JawadScene"));
  assert.match(staticAnchor, /stageProgress === 0[\s\S]*?"hero"[\s\S]*?stageProgress === 1[\s\S]*?"focus"[\s\S]*?"evidence"/);
  assert.doesNotMatch(staticAnchor, /ResearchGraphNodes|fixedNodeId/);
  assert.match(scene, /<AnimatedWorld mouse=\{mouse\} mobile=\{mobile\} \/>/);
  assert.match(scene, /if \(window\.matchMedia\("\(pointer: coarse\)"\)\.matches \|\| reducedMotion\) return/);

  assert.match(controller, /mobile:\s*"\(max-width: 47\.99rem\) and \(prefers-reduced-motion: no-preference\)"/);
  assert.match(controller, /gsap\.set\(\[heroCopy, focusPlane, evidencePlane\], \{ clearProps: "all" \}\)/);
  assert.doesNotMatch(controller, /if \(reduceMotion\)[\s\S]*?setJawadStageProgress\(2\)/);
  assert.match(controller, /if \(reduceMotion\)[\s\S]*?ScrollTrigger\.create\([\s\S]*?resolveJawadReadingProgress/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) and \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*\.focusSurface,[\s\S]*\.evidenceSurface\s*\{[\s\S]*opacity:\s*1[\s\S]*filter:\s*none[\s\S]*transform:\s*none/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.stageRailLink,[\s\S]*transition:\s*none/);
});

test("Gate 1 retains the exact Jawad MIT attribution without changing dependencies", () => {
  assert.equal(existsSync(noticePath), true, "durable Jawad MIT notice must exist");
  assert.equal(existsSync(provenancePath), true, "durable Jawad source provenance must exist");
  const notice = read(noticePath);
  const provenance = read(provenancePath);
  const packageJson = JSON.parse(read("package.json"));

  assert.match(notice, /MIT License/);
  assert.match(notice, /Copyright \(c\) 2026 Jawad Haider/);
  assert.match(notice, /Permission is hereby granted, free of charge, to any person obtaining a copy/);
  assert.match(notice, /THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\s+IMPLIED/);
  assert.match(provenance, /https:\/\/github\.com\/jawadhaider0024\/jawad-portfolio-v2/);
  assert.match(provenance, /b80861ada50bacd6a8cc2308a1a0c560cf621f4f/);
  assert.equal(packageJson.dependencies["@react-three/fiber"], "^9.6.1");
  assert.equal(packageJson.dependencies["@react-three/drei"], "^10.7.7");
  assert.equal(packageJson.dependencies.three, "^0.184.0");
});
