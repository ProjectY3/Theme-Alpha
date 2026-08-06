import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createSnapScrollController } from "../src/components/sections/snap-scroll-controller.mjs";

const page = await readFile(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const snap = await readFile(
  new URL("../src/components/sections/snap-scroll.tsx", import.meta.url),
  "utf8",
);
const workspace = await readFile(
  new URL("../src/components/sections/research-workspace-section.tsx", import.meta.url),
  "utf8",
);
const packageJson = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);

test("homepage exposes the approved research workflow in order", () => {
  const hero = page.indexOf('id="section-themes"');
  const mainOpen = page.indexOf('<main id="research-dashboard"');
  const mainClose = page.indexOf("</main>", mainOpen);
  const live = page.indexOf('id="section-report"');
  const workspaceIndex = page.indexOf('id="section-workspace"');

  assert.ok(hero >= 0 && mainOpen > hero && mainClose > mainOpen);
  assert.ok(live > mainOpen && live < mainClose);
  assert.ok(workspaceIndex > live && workspaceIndex < mainClose);
  assert.equal(page.includes('id="section-assistant"'), false);
  assert.equal(page.includes('id="section-signals"'), false);
  assert.equal(page.includes('id="section-evidence-chain"'), false);
});

test("snap scroll only owns the transition into the dashboard", () => {
  assert.match(snap, /section-themes/);
  assert.match(snap, /section-report/);
  assert.doesNotMatch(snap, /section-assistant|section-signals|section-evidence-chain|section-workspace/);
});

test("workspace is a fetch-free shell around the existing research sections", () => {
  assert.match(workspace, /import \{ SignalsSection \}/);
  assert.match(workspace, /import \{ EvidenceChainSection \}/);
  assert.deepEqual(
    [...workspace.matchAll(/<(\w+Section)\s*\/>/g)].map((match) => match[1]),
    ["SignalsSection", "EvidenceChainSection"],
  );
  assert.doesNotMatch(workspace, /\bfetch\w*\s*\(/);
});

test("homepage IA has a dedicated package script", () => {
  assert.equal(
    packageJson.scripts["test:homepage-ia"],
    "node --test tests/homepage-information-architecture.test.mjs",
  );
});

test("snap scroll delegates wheel intent, scroll events, and cleanup to the controller", () => {
  assert.match(snap, /createSnapScrollController/);
  assert.match(snap, /controller\.onScroll\(\)/);
  assert.match(snap, /controller\.onWheel\(event\.deltaY\)/);
  assert.match(snap, /controller\.dispose\(\)/);
});

test("downward wheel intent debounces scroll and snaps exactly once", () => {
  const harness = createControllerHarness();
  const controller = createSnapScrollController(harness.env);

  controller.onScroll();
  harness.advance(300);
  controller.onWheel(1);
  harness.advance(50);
  assert.equal(harness.scrollCalls.length, 0, "100ms wheel protection must defer snapping");

  controller.onScroll();
  harness.advance(349);
  assert.equal(harness.scrollCalls.length, 0);
  harness.advance(1);
  assert.deepEqual(harness.scrollCalls, [{ top: 1000, behavior: "smooth" }]);

  controller.onScroll();
  harness.advance(350);
  assert.equal(harness.scrollCalls.length, 1, "the active guard prevents a second snap");
});

test("upward wheel intent never snaps back to the dashboard entry", () => {
  const harness = createControllerHarness();
  const controller = createSnapScrollController(harness.env);

  controller.onWheel(-1);
  controller.onScroll();
  harness.advance(350);

  assert.deepEqual(harness.scrollCalls, []);
});

test("non-wheel upward scroll after the guard does not snap back down", () => {
  const harness = createControllerHarness();
  const controller = createSnapScrollController(harness.env);

  controller.onWheel(1);
  controller.onScroll();
  harness.advance(350);
  harness.advance(650);
  assert.equal(harness.scrollCalls.length, 1);

  harness.setScrollY(450);
  controller.onScroll();
  harness.advance(350);
  assert.equal(harness.scrollCalls.length, 1);
});

test("non-wheel downward scroll can enter the dashboard", () => {
  const harness = createControllerHarness();
  const controller = createSnapScrollController(harness.env);

  harness.setScrollY(600);
  controller.onScroll();
  harness.advance(350);

  assert.deepEqual(harness.scrollCalls, [{ top: 1000, behavior: "smooth" }]);
});

test("reverse wheel cancels pending work and ignores later programmatic scroll", () => {
  const harness = createControllerHarness();
  const controller = createSnapScrollController(harness.env);

  controller.onWheel(1);
  controller.onScroll();
  harness.advance(350);
  assert.equal(harness.scrollCalls.length, 1);

  controller.onScroll();
  controller.onWheel(-1);
  assert.deepEqual(harness.pendingDelays(), []);

  harness.setScrollY(800);
  controller.onScroll();
  harness.advance(350);
  harness.advance(650);
  assert.equal(harness.scrollCalls.length, 1);
});

test("dispose clears both debounce and guard timers without later callbacks", () => {
  const debounceHarness = createControllerHarness();
  const debounceController = createSnapScrollController(debounceHarness.env);
  debounceController.onWheel(1);
  debounceController.onScroll();
  assert.deepEqual(debounceHarness.pendingDelays(), [350]);
  debounceController.dispose();
  debounceHarness.advance(350);
  assert.equal(debounceHarness.executedTimers(), 0);

  const guardHarness = createControllerHarness();
  const guardController = createSnapScrollController(guardHarness.env);
  guardController.onWheel(1);
  guardController.onScroll();
  guardHarness.advance(350);
  assert.deepEqual(guardHarness.pendingDelays(), [650]);
  const executedBeforeDispose = guardHarness.executedTimers();
  guardController.dispose();
  guardHarness.advance(650);
  assert.equal(guardHarness.executedTimers(), executedBeforeDispose);
});

function createControllerHarness() {
  let now = 0;
  let scrollY = 500;
  let nextTimerId = 1;
  let timerExecutionCount = 0;
  const timers = new Map();
  const scrollCalls = [];

  const env = {
    now: () => now,
    getScrollY: () => scrollY,
    getOffsets: () => ({ start: 0, end: 1000 }),
    scrollTo: (options) => scrollCalls.push(options),
    setTimer: (callback, delay) => {
      const id = nextTimerId++;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  };

  const advance = (duration) => {
    const target = now + duration;
    while (true) {
      const next = [...timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((left, right) => left[1].at - right[1].at)[0];
      if (!next) break;

      const [id, timer] = next;
      timers.delete(id);
      now = timer.at;
      timerExecutionCount += 1;
      timer.callback();
    }
    now = target;
  };

  return {
    env,
    advance,
    setScrollY: (nextScrollY) => {
      scrollY = nextScrollY;
    },
    scrollCalls,
    pendingDelays: () => [...timers.values()].map((timer) => timer.at - now).sort((a, b) => a - b),
    executedTimers: () => timerExecutionCount,
  };
}
