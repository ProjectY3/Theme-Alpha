import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scene = (name) => readFile(path.join(root, "src", "components", "scene-3d", name), "utf8");
const retiredHeroExists = await scene("hero-3d.tsx").then(() => true, () => false);
const homepage = await readFile(
  path.join(root, "src", "components", "research-dashboard", "homepage-v2.tsx"),
  "utf8",
);
const network = await scene("research-network.ts");
const aiNode = await scene("ai-node.tsx");
const connections = await scene("connections.tsx");
const camera = await scene("camera-rig.tsx");
const interaction = await scene("hero-interaction.ts");

function nodes(source) {
  const start = source.indexOf("export const RESEARCH_NETWORK_NODES");
  const end = source.indexOf("] as const", start);
  const objects = source.slice(start, end).match(/\{[^{}]*\}/g) ?? [];
  assert.equal(objects.length, 4);
  return objects.map((objectSource) => Object.fromEntries(
    [...objectSource.matchAll(/\b(id|stage|label|responsibility|input|output):\s*"([^"]*)"/g)]
      .map(([, key, value]) => [key, value]),
  ));
}

test("retired Hero product source cannot regain ownership", () => {
  assert.equal(retiredHeroExists, false);
  assert.doesNotMatch(homepage, /scene-3d\/hero-3d|<Hero3D\b|<Canvas\b/);
});

test("Homepage consumes none of the frozen legacy scene architecture", () => {
  assert.doesNotMatch(homepage, /RESEARCH_NETWORK_NODES|CameraRig|AINode|Connections|EffectComposer|Research workflow|Decision Engine/i);
});

test("retained network metadata remains exact", () => {
  assert.deepEqual(nodes(network), [
    { id: "market-data", stage: "market-data", label: "Market Data", responsibility: "Normalize multi-source market inputs for research", input: "Market feeds and source records", output: "Standardized research inputs" },
    { id: "decision-engine", stage: "decision-engine", label: "AI Research / Decision Engine", responsibility: "Transform normalized inputs into traceable research judgments", input: "Standardized research inputs", output: "Weighted research evidence" },
    { id: "evidence", stage: "evidence", label: "Evidence", responsibility: "Organize supporting and contradictory evidence for verification", input: "Weighted research evidence", output: "Reviewable evidence chain" },
    { id: "research-output", stage: "research-output", label: "Research Output", responsibility: "Deliver the validated conclusion through the research surfaces", input: "Reviewable evidence chain", output: "Ranking, detail, signals, and reports" },
  ]);
});

test("retained nodes keep exact coordinates", () => {
  for (const coordinate of [
    /desktopPosition:\s*\[2\.3,\s*3,\s*-2\.4\]/,
    /desktopPosition:\s*\[5\.2,\s*1\.2,\s*0\.3\]/,
    /desktopPosition:\s*\[3\.8,\s*-1\.8,\s*-1\.4\]/,
    /desktopPosition:\s*\[6\.5,\s*-3\.5,\s*0\.8\]/,
    /mobilePosition:\s*\[2,\s*2\.8,\s*-2\.4\]/,
    /mobilePosition:\s*\[4\.6,\s*1,\s*0\.3\]/,
    /mobilePosition:\s*\[3\.6,\s*-1\.5,\s*-1\.4\]/,
    /mobilePosition:\s*\[5\.9,\s*-3,\s*0\.8\]/,
  ]) assert.match(network, coordinate);
});

test("retained topology is directional and terminal at Research Output", () => {
  const start = network.indexOf("export const RESEARCH_NETWORK_CONNECTIONS");
  const block = network.slice(start, network.indexOf("] as const", start));
  assert.equal((block.match(/primary:\s*true/g) ?? []).length, 3);
  assert.equal((block.match(/\{ from:/g) ?? []).length, 3);
  assert.doesNotMatch(block, /from: "research-output"/);
});

test("retained node response reuses allocated resources", () => {
  assert.match(aiNode, /const compactTactile = size < 0\.9/);
  assert.match(aiNode, /const hoverScale = compactTactile \? 1\.16 : 1\.1/);
  assert.match(aiNode, /const pressedScale = compactTactile \? 1\.08 : 1\.04/);
  assert.doesNotMatch(aiNode.slice(aiNode.indexOf("useFrame(")), /new THREE\.(?:Texture|BufferGeometry|Material)\(/);
  assert.match(aiNode, /glowTexture\.dispose\(\)/);
});

test("retained connections dispose all manual GPU resources", () => {
  assert.match(connections, /flowGeometry\.dispose\(\)/);
  assert.match(connections, /flowMaterial\.dispose\(\)/);
  assert.match(connections, /pointTexture\.dispose\(\)/);
  assert.doesNotMatch(connections, /setState|useState/);
});

test("retained propagation is activation-owned and stops when idle", () => {
  assert.match(connections, /activation:\s*HeroActivation \| null/);
  assert.match(connections, /resolveDownstreamConnectionIndexes/);
  assert.match(connections, /resolvePropagationProgress/);
  assert.match(connections, /if \(!pointsVisibleRef\.current\) return/);
  assert.match(connections, /activation === null && pointsVisibleRef\.current/);
  assert.doesNotMatch(connections, /BASE_FLOW_SPEED|setInterval/);
});

test("retained interaction helpers remain pure contracts", () => {
  assert.match(interaction, /export interface HeroActivation/);
  assert.match(interaction, /export function resolveHeroActiveStage/);
  assert.match(interaction, /export function resolveDownstreamConnectionIndexes/);
  assert.match(interaction, /export function resolvePropagationProgress/);
  assert.doesNotMatch(interaction, /window\.|document\.|setTimeout|setInterval/);
});

test("retained camera response remains bounded", () => {
  assert.match(camera, /const DESKTOP_PARALLAX_X = 0\.85/);
  assert.match(camera, /const DESKTOP_PARALLAX_Y = 0\.42/);
  assert.match(camera, /window\.innerWidth >= 768/);
  assert.match(camera, /Math\.min\(delta \* 4\.5, 1\)/);
  assert.match(camera, /camera\.lookAt\(core\)/);
  assert.doesNotMatch(camera, /OrbitControls|autoRotate|shake|magnet/i);
});

test("retained sources make no simulated runtime or trading claim", () => {
  assert.doesNotMatch(`${homepage}\n${network}`, /\bonline\b|live activity|confidence|Click to lock|trade execution|auto trading/i);
});
