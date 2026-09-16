import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(process.execPath, [path.join(frontendRoot, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.hero-interaction-test.json"], {
  cwd: frontendRoot,
  stdio: "pipe",
});
const heroInteraction = await import(pathToFileURL(path.join(
  frontendRoot,
  ".test-build",
  "hero-interaction",
  "hero-interaction.js",
)).href);

const {
  parseHeroMotionDuration,
  resolveDownstreamConnectionIndexes,
  resolveHeroActiveStage,
  resolvePropagationIntensity,
  resolvePropagationProgress,
  shouldStartHeroActivation,
} = heroInteraction;

test("pressed ownership outranks focus and both hover sources", () => {
  assert.equal(resolveHeroActiveStage({
    pressedStage: "research-output",
    focusedStage: "evidence",
    domHoveredStage: "decision-engine",
    canvasHoveredStage: "market-data",
  }), "research-output");
  assert.equal(resolveHeroActiveStage({
    pressedStage: null,
    focusedStage: "evidence",
    domHoveredStage: "decision-engine",
    canvasHoveredStage: "market-data",
  }), "evidence");
  assert.equal(resolveHeroActiveStage({
    pressedStage: null,
    focusedStage: null,
    domHoveredStage: "decision-engine",
    canvasHoveredStage: "market-data",
  }), "decision-engine");
  assert.equal(resolveHeroActiveStage({
    pressedStage: null,
    focusedStage: null,
    domHoveredStage: null,
    canvasHoveredStage: "market-data",
  }), "market-data");
});

test("only unmodified primary pointer and Enter start activation", () => {
  const plain = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  assert.equal(shouldStartHeroActivation({ kind: "pointer", button: 0, ...plain }), true);
  assert.equal(shouldStartHeroActivation({ kind: "pointer", button: 1, ...plain }), false);
  assert.equal(shouldStartHeroActivation({ kind: "pointer", button: 2, ...plain }), false);
  for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
    assert.equal(shouldStartHeroActivation({
      kind: "pointer",
      button: 0,
      ...plain,
      [modifier]: true,
    }), false);
  }
  assert.equal(shouldStartHeroActivation({ kind: "keyboard", key: "Enter", ...plain }), true);
  assert.equal(shouldStartHeroActivation({ kind: "keyboard", key: " ", ...plain }), false);
  assert.equal(shouldStartHeroActivation({
    kind: "keyboard",
    key: "Enter",
    ...plain,
    ctrlKey: true,
  }), false);
});

test("downstream propagation follows only the frozen three-edge topology", () => {
  assert.deepEqual(resolveDownstreamConnectionIndexes("market-data"), [0, 1, 2]);
  assert.deepEqual(resolveDownstreamConnectionIndexes("decision-engine"), [1, 2]);
  assert.deepEqual(resolveDownstreamConnectionIndexes("evidence"), [2]);
  assert.deepEqual(resolveDownstreamConnectionIndexes("research-output"), []);
});

test("propagation is one bounded pass rather than a modulo loop", () => {
  assert.equal(resolvePropagationProgress(0, 3, 1, 0, 0), 0);
  assert.equal(resolvePropagationIntensity(0, 3, 1, 0, 0), 0);
  assert.equal(resolvePropagationProgress(0, 3, -1, 240, 0), 0);
  assert.equal(resolvePropagationProgress(0, 3, 0, 240, 0), 0);
  assert.ok(resolvePropagationProgress(0, 3, 80, 240, 0) > 0);
  assert.equal(resolvePropagationProgress(2, 3, 240, 240, 0), 1);
  assert.equal(resolvePropagationProgress(2, 3, 480, 240, 0), 1);
  assert.equal(resolvePropagationIntensity(0, 3, 0, 240, 0), 0);
  assert.ok(resolvePropagationIntensity(1, 3, 150, 240, 0) > 0);
  assert.equal(resolvePropagationIntensity(2, 3, 480, 240, 0), 0);
});

test("motion duration parsing preserves zero and falls back only for missing or invalid values", () => {
  assert.equal(parseHeroMotionDuration("0ms", 140), 0);
  assert.equal(parseHeroMotionDuration("0s", 140), 0);
  assert.equal(parseHeroMotionDuration("240ms", 140), 240);
  assert.equal(parseHeroMotionDuration("0.24s", 140), 240);
  assert.equal(parseHeroMotionDuration("", 140), 140);
  assert.equal(parseHeroMotionDuration("fast", 240), 240);
  for (const invalid of ["240junkms", "1.2.3s", "-1ms", "-0.1s", "Infinityms"]) {
    assert.equal(parseHeroMotionDuration(invalid, 140), 140, invalid);
  }
});
