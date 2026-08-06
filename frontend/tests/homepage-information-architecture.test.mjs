import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { resolveAssistantActivity } from "../src/components/sections/live-intelligence-view-model.mjs";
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
const watchlist = await readFile(
  new URL("../src/components/sections/signals-section.tsx", import.meta.url),
  "utf8",
);
const evidence = await readFile(
  new URL("../src/components/sections/evidence-chain-section.tsx", import.meta.url),
  "utf8",
);
const report = await readFile(
  new URL("../src/components/sections/report-section.tsx", import.meta.url),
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

test("workspace owns the existing research data orchestration", () => {
  for (const name of [
    "fetchAdvisorReport",
    "fetchSignals",
    "fetchMarketOverview",
    "buildDailyResearchWatchlist",
    "buildEvidenceChains",
  ]) {
    assert.match(workspace, new RegExp(name));
  }

  assert.match(workspace, /fetchAdvisorReport\(\{ theme: "AI" \}\)/);
  assert.match(workspace, /fetchSignals\(\{ theme: "AI", days: 3650 \}\)/);
  assert.match(workspace, /fetchMarketOverview\(\{ historyDays: 3650 \}\)/);
  assert.match(workspace, /Promise\.allSettled/);
  assert.match(workspace, /const \[selectedIndex, setSelectedIndex\] = useState\(0\)/);
  assert.match(workspace, /safeIndex/);
  assert.doesNotMatch(workspace, /\.sort\s*\(/);
});

test("workspace memoizes existing adapters independently from selection", () => {
  assert.match(workspace, /import \{ useEffect, useMemo, useState \} from "react"/);
  assert.match(
    workspace,
    /useMemo\(\(\) => buildDailyResearchWatchlist\(advisor\), \[advisor\]\)/,
  );
  assert.match(
    workspace,
    /useMemo\([\s\S]*?buildEvidenceChains\(advisor, signals, market\)[\s\S]*?\[advisor, signals, market\]/,
  );
});

test("watchlist and evidence panels remain presentation-only", () => {
  for (const panel of [watchlist, evidence]) {
    assert.doesNotMatch(panel, /\bfetchAdvisorReport\b|\bfetchSignals\b|\bfetchMarketOverview\b/);
    assert.doesNotMatch(panel, /\buseEffect\b/);
    assert.doesNotMatch(panel, /\bbuildDailyResearchWatchlist\b|\bbuildEvidenceChains\b/);
  }
  assert.match(watchlist, /export function DailyResearchWatchlistPanel/);
  assert.match(evidence, /export function EvidenceChainPanel/);
});

test("workspace exposes one linked watchlist and evidence narrative", () => {
  assert.match(workspace, /Daily Research Workspace/);
  assert.match(watchlist, /Daily Research Watchlist/);
  assert.match(evidence, /Evidence Chain/);
  assert.match(workspace, /lg:grid-cols-\[19rem_minmax\(0,1fr\)\]/);
  assert.match(watchlist, /aria-pressed=\{selected\}/);
  assert.match(watchlist, /onSelect\(index\)/);

  assert.match(workspace, /EVIDENCE_CHAIN_FOOTER/);
  assert.equal(workspace.split("{EVIDENCE_CHAIN_FOOTER}").length - 1, 1);
  assert.equal(watchlist.includes("EVIDENCE_CHAIN_FOOTER"), false);
  assert.equal(evidence.includes("EVIDENCE_CHAIN_FOOTER"), false);
});

test("candidate controls reference the stable evidence panel without a nested nav landmark", () => {
  assert.doesNotMatch(watchlist, /<nav\b/);
  assert.match(watchlist, /role="group"/);
  assert.match(watchlist, /aria-label="Daily research candidates"/);
  assert.match(watchlist, /aria-controls="research-evidence-panel"/);
  assert.match(evidence, /id="research-evidence-panel"/);
});

test("workspace handles degraded and empty data without child fallbacks", () => {
  assert.match(workspace, /advisorUnavailable/);
  assert.match(workspace, /Array\.isArray\(fetchedSignals\)/);
  assert.match(workspace, /marketResult\.status === "fulfilled" \? marketResult\.value : null/);
  assert.match(workspace, /finally/);
  assert.match(workspace, /cancelled/);
  assert.match(workspace, /No research candidates available/);
  assert.match(workspace, /Workspace unavailable/);
});

test("live intelligence presents one primary status beside real system activity", () => {
  assert.match(report, /lg:grid-cols-\[1\.35fr_0\.65fr\]/);
  assert.match(report, /Primary Research Status/);
  assert.match(report, /System Activity/);
  assert.match(report, /Market Records/);
  assert.match(report, /Signal Records/);
  assert.match(report, /Assistant Records/);
  assert.doesNotMatch(report, /Research Outputs|Not exposed/);
  assert.match(report, /const latestDate = advisor\?\.date \?\? "Unavailable"/);
  assert.doesNotMatch(report, /advisor\?\.date \?\? overview\?\.date/);
  assert.match(report, /advisor \? state\.count : "Unavailable"/);
  assert.match(report, /AssistantMessagesResponse/);
  assert.match(report, /resolveAssistantActivity/);
  assert.match(report, /assistantActivity\.messages\?\.slice\(0, 2\)/);
  assert.match(report, /role="status"/);
  assert.match(report, /aria-live="polite"/);
  assert.match(report, /Loading live intelligence/);
  assert.match(report, /Live intelligence loaded/);
  assert.match(report, /Assistant Records<\/dt>[\s\S]*?<dd[\s\S]*?assistantRecordsMessage[\s\S]*?<\/dd>/);
  assert.doesNotMatch(report, /generateAssistantMessages|runAssistantMessages/);
});

test("assistant activity prefers the message response total and rows", () => {
  const rows = [{ id: 1 }];
  assert.deepEqual(resolveAssistantActivity({ messages: rows, total: 1 }, { total: 0 }), {
    messages: rows,
    total: 1,
  });
  assert.deepEqual(resolveAssistantActivity({ messages: [], total: 0 }, { total: 7 }), {
    messages: [],
    total: 0,
  });
});

test("assistant activity remains coherent when either request fails", () => {
  const rows = [{ id: 2 }];
  assert.deepEqual(resolveAssistantActivity({ messages: rows, total: 3 }, null), {
    messages: rows,
    total: 3,
  });
  assert.deepEqual(resolveAssistantActivity(null, { total: 4 }), {
    messages: null,
    total: 4,
  });
  assert.deepEqual(resolveAssistantActivity(null, { total: 0 }), {
    messages: [],
    total: 0,
  });
  assert.deepEqual(resolveAssistantActivity(null, null), {
    messages: null,
    total: "Unavailable",
  });
});

test("assistant activity falls back only when the message total is invalid", () => {
  assert.deepEqual(resolveAssistantActivity({ messages: [], total: -1 }, { total: 5 }), {
    messages: null,
    total: 5,
  });
  assert.deepEqual(resolveAssistantActivity({ messages: [], total: Number.NaN }, { total: -2 }), {
    messages: null,
    total: "Unavailable",
  });
});

test("assistant activity never reports fewer records than persisted rows", () => {
  const rows = [{ id: 3 }];
  assert.deepEqual(resolveAssistantActivity({ messages: rows, total: 0 }, null), {
    messages: rows,
    total: 1,
  });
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
