import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scene = (name) => readFileSync(path.join(root, "src", "components", "scene-3d", name), "utf8");
const homepage = readFileSync(
  path.join(root, "src", "components", "research-dashboard", "homepage-v2.tsx"),
  "utf8",
);
const network = scene("research-network.ts");
const camera = scene("camera-rig.tsx");
const node = scene("ai-node.tsx");
const connections = scene("connections.tsx");
const galaxy = scene("galaxy.tsx");
const starfield = scene("starfield-background.tsx");

test("retired Hero scene cannot regain navigation or architecture ownership", () => {
  assert.equal(existsSync(path.join(root, "src", "components", "scene-3d", "hero-3d.tsx")), false);
  assert.doesNotMatch(homepage, /scene-3d\/hero-3d|<Hero3D\b|<Canvas\b|Research workflow|RESEARCH_NETWORK_NODES/i);
});

test("Homepage remains independent of archived scene motion", () => {
  assert.doesNotMatch(homepage, /useFrame|requestAnimationFrame|setInterval|CameraRig|AINode|Connections/);
});

test("retained network remains one typed four-stage topology", () => {
  assert.match(network, /export type ResearchStage/);
  assert.equal((network.match(/stage:\s*"(?:market-data|decision-engine|evidence|research-output)"/g) ?? []).length, 4);
  const edges = network.slice(network.indexOf("RESEARCH_NETWORK_CONNECTIONS"));
  assert.equal((edges.match(/primary:\s*true/g) ?? []).length, 3);
  assert.doesNotMatch(edges, /from: "research-output"/);
});

test("retained viewport transforms remain independently configured", () => {
  assert.match(network, /DESKTOP_RESEARCH_NETWORK_TRANSFORM[\s\S]*position:\s*\[1\.1,\s*0,\s*0\][\s\S]*scale:\s*1/);
  assert.match(network, /COMPACT_RESEARCH_NETWORK_TRANSFORM[\s\S]*position:\s*\[-0\.76,\s*3\.35,\s*0\][\s\S]*scale:\s*0\.54/);
  assert.match(network, /TALL_RESEARCH_NETWORK_TRANSFORM[\s\S]*position:\s*\[-0\.76,\s*3\.55,\s*0\][\s\S]*scale:\s*0\.54/);
});

test("retained node coordinates remain exact", () => {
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

test("retained camera holds a stable target and mutable scratch refs", () => {
  assert.match(camera, /coreTarget/);
  assert.match(camera, /nearOffset/);
  assert.match(camera, /farOffset/);
  assert.match(camera, /camera\.lookAt\(core/);
  assert.match(camera, /const desiredOffset = useRef\(new THREE\.Vector3\(\)\)/);
  assert.match(camera, /const desiredPosition = useRef\(new THREE\.Vector3\(\)\)/);
  assert.doesNotMatch(camera, /OrbitControls|autoRotate|hoveredIdx|focusIdx/);
});

test("retained technical node material stays archived outside Hero ownership", () => {
  assert.match(node, /export type AINodeKind\s*=\s*"core"\s*\|\s*"stage"/);
  assert.match(node, /<icosahedronGeometry\s+args=\{\[1,\s*1\]\}/);
  assert.equal((node.match(/<torusGeometry/g) ?? []).length, 1);
  assert.doesNotMatch(node, /router\.|window\.location|role="button"/);
  assert.doesNotMatch(homepage, /<AINode\b|onPointer/);
});

test("retained connections dispose every allocated GPU resource", () => {
  assert.match(connections, /flowGeometry\.dispose\(\)/);
  assert.match(connections, /flowMaterial\.dispose\(\)/);
  assert.match(connections, /pointTexture\.dispose\(\)/);
});

test("retained ambient scene resources remain explicitly disposed", () => {
  assert.match(galaxy, /resources\.geometry\.dispose\(\)/);
  assert.match(galaxy, /resources\.material\.dispose\(\)/);
  assert.match(galaxy, /resources\.texture\.dispose\(\)/);
});

test("global Starfield keeps reduced-motion and accessibility guards", () => {
  assert.match(starfield, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(starfield, /if \(reducedMotion\)/);
  assert.match(starfield, /<Canvas\s+aria-hidden="true"/);
});

test("retained scene sources make no synthetic product claims", () => {
  assert.doesNotMatch(`${homepage}\n${network}\n${connections}`, /\bonline\b|live activity|confidence|trade execution|auto trading|Click to lock/i);
});
