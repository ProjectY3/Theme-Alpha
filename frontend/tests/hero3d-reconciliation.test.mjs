import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDir, "..");

const networkPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "research-network.ts",
);
const heroPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "hero-3d.tsx",
);
const cameraPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "camera-rig.tsx",
);
const aiNodePath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "ai-node.tsx",
);
const connectionsPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "connections.tsx",
);
const starfieldPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "starfield-background.tsx",
);
const galaxyPath = path.join(
  frontendRoot,
  "src",
  "components",
  "scene-3d",
  "galaxy.tsx",
);

const networkExists = existsSync(networkPath);
const networkSource = networkExists ? readFileSync(networkPath, "utf8") : "";
const heroSource = readFileSync(heroPath, "utf8");
const cameraSource = readFileSync(cameraPath, "utf8");
const aiNodeSource = readFileSync(aiNodePath, "utf8");
const connectionsSource = readFileSync(connectionsPath, "utf8");
const starfieldSource = readFileSync(starfieldPath, "utf8");
const galaxySource = readFileSync(galaxyPath, "utf8");

function extractFunctionBlock(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `missing ${signature}`);
  const bodyMatch = source.slice(start + signature.length).match(/\)\s*(?::[^\{]+)?\{/);
  const bodyStart = bodyMatch?.index === undefined
    ? -1
    : start + signature.length + bodyMatch.index + bodyMatch[0].length - 1;
  assert.notEqual(bodyStart, -1, `missing ${signature} body`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail(`unbalanced ${signature} body`);
}

test("hero uses one typed four-stage research network", () => {
  assert.ok(networkExists, "expected research-network.ts");
  assert.match(networkSource, /export type ResearchStage/);
  assert.match(networkSource, /export const RESEARCH_NETWORK_NODES/);
  assert.match(networkSource, /export const RESEARCH_NETWORK_CONNECTIONS/);
  assert.deepEqual(
    [...networkSource.matchAll(/stage:\s*"([^"]+)"/g)].map((match) => match[1]),
    ["market-data", "decision-engine", "evidence", "research-output"],
  );
  assert.doesNotMatch(heroSource, /THEME_GALAXIES|ThemeGalaxy|mockChangePct/);
  assert.match(heroSource, /RESEARCH_NETWORK_NODES\.map/);
  assert.match(heroSource, /RESEARCH_NETWORK_CONNECTIONS\.map/);
});

test("narrow viewports move and scale the complete network behind the narrative", () => {
  const desktopTransform = networkSource.match(
    /DESKTOP_RESEARCH_NETWORK_TRANSFORM[^=]*=\s*\{([^}]*)\}/,
  )?.[1];
  const compactTransform = networkSource.match(
    /COMPACT_RESEARCH_NETWORK_TRANSFORM[^=]*=\s*\{([^}]*)\}/,
  )?.[1];
  const tallTransform = networkSource.match(
    /TALL_RESEARCH_NETWORK_TRANSFORM[^=]*=\s*\{([^}]*)\}/,
  )?.[1];
  assert.ok(desktopTransform, "missing desktop research network transform");
  assert.ok(compactTransform, "missing compact research network transform");
  assert.ok(tallTransform, "missing tall research network transform");
  assert.match(desktopTransform, /position:\s*\[1\.1,\s*0,\s*0\]/);
  assert.match(desktopTransform, /scale:\s*1/);
  assert.match(compactTransform, /position:\s*\[-0\.76,\s*3\.35,\s*0\]/);
  assert.match(compactTransform, /scale:\s*0\.54/);
  assert.match(tallTransform, /position:\s*\[-0\.76,\s*3\.55,\s*0\]/);
  assert.match(tallTransform, /scale:\s*0\.54/);
  assert.doesNotMatch(networkSource, /NARROW_RESEARCH_NETWORK_TRANSFORM/);
  assert.match(heroSource, /useThree\(\)/);
  assert.match(heroSource, /size\.width\s*>=\s*768/);
  assert.match(heroSource, /size\.height\s*<\s*826/);
  assert.match(heroSource, /<group\s+position=\{networkTransform\.position\}\s+scale=\{networkTransform\.scale\}>/);
  assert.match(
    heroSource,
    /<group[\s\S]*selectedNodes\.map[\s\S]*<Connections[\s\S]*<\/group>/,
  );
});

test("approved DOM narrative and Evidence Link remain unchanged", () => {
  assert.deepEqual(
    [...networkSource.matchAll(/stage:\s*"([^"]+)"[\s\S]*?label:\s*"([^"]+)"/g)].map((match) => match.slice(1)),
    [
      ["market-data", "Market Data"],
      ["decision-engine", "AI Research / Decision Engine"],
      ["evidence", "Evidence"],
      ["research-output", "Research Output"],
    ],
  );
  for (const signature of ["function DesktopHeroNarrative", "function MobileHeroNarrative"]) {
    const presentation = extractFunctionBlock(heroSource, signature);
    assert.match(presentation, /<h1[^>]*>\s*AI Research System\s*<\/h1>/);
    assert.match(presentation, /把多源市场数据转化为可验证、可追溯的研究结论。/);
    assert.match(presentation, /aria-label="Research workflow"/);
  }
  assert.doesNotMatch(heroSource, /<h1[^>]*>\s*AI Research Workflow System\s*<\/h1>/);
  const cta = extractFunctionBlock(heroSource, "function EvidenceCta");
  assert.match(cta, /href=\{href\}/);
  assert.match(cta, />\s*查看研究证据\s*<\/Link>/);
  assert.doesNotMatch(cta, /91\/91/);
  assert.match(heroSource, /<ProofStrip aria-label=\{proof\.label\} items=\{proof\.items\}/);
  assert.doesNotMatch(heroSource, /91\/91 COVERAGE|5\/5 INDEX|>TRACEABLE</);
  assert.equal((heroSource.match(/<EvidenceCta href=\{ctaHref\}/g) ?? []).length, 2);
  assert.match(heroSource, /buildHomeSectionHref\(\{ theme, date, section: "evidence-overview" \}\)/);
  assert.doesNotMatch(heroSource, /min-h-\[100dvh\]/);
});

test("camera holds a stable core target and releases normal page scroll", () => {
  assert.match(cameraSource, /coreTarget/);
  assert.match(cameraSource, /nearOffset/);
  assert.match(cameraSource, /farOffset/);
  assert.match(cameraSource, /if \(window\.scrollY > 0\) return/);
  assert.match(
    cameraSource,
    /if \(event\.deltaY > 0 && zoomT\.current >= 0\.999\) return/,
  );
  assert.match(cameraSource, /camera\.lookAt\(core/);
  assert.doesNotMatch(cameraSource, /hoveredIdx|galaxyPositions|focusIdx/);
});

test("reduced-motion guards remain on Hero and global Starfield", () => {
  assert.match(heroSource, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(heroSource, /!reducedMotion \? \(/);
  assert.match(starfieldSource, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(starfieldSource, /if \(reducedMotion\)/);
});

test("Batch A introduces no synthetic product claims or tooltip contract", () => {
  const combined = `${networkSource}\n${heroSource}\n${cameraSource}`;
  for (const prohibited of [
    "synthetic tooltip",
    "24/7 Auto",
    "System Online",
    "Click to lock",
  ]) {
    assert.doesNotMatch(
      combined,
      new RegExp(`(?:^|[^A-Za-z0-9_$])${prohibited}(?![A-Za-z0-9_$])`, "i"),
    );
  }
});

test("nodes use a strict technical module material contract", () => {
  assert.match(aiNodeSource, /export type AINodeKind\s*=\s*"core"\s*\|\s*"stage"/);
  assert.match(aiNodeSource, /kind\?:\s*AINodeKind/);
  assert.match(aiNodeSource, /kind\s*=\s*"stage"/);
  assert.match(aiNodeSource, /<icosahedronGeometry\s+args=\{\[1,\s*1\]\}/);
  assert.match(aiNodeSource, /wireframe/);
  assert.match(aiNodeSource, /innerCoreRef/);
  assert.match(aiNodeSource, /float\s+rim\s*=\s*pow/);
  assert.match(aiNodeSource, /kind\s*===\s*"core"/);
  assert.equal((aiNodeSource.match(/<torusGeometry/g) ?? []).length, 1);
  assert.doesNotMatch(aiNodeSource, /ring1Ref|ring2Ref/);
  assert.match(aiNodeSource, /raycast=\{\(\)\s*=>\s*null\}/);
});

test("mobile label suppression remains unchanged for technical modules", () => {
  assert.match(aiNodeSource, /useThree\(\(state\)\s*=>\s*state\.size\.width\s*<\s*768\)/);
  assert.match(aiNodeSource, /!isNarrowViewport\s*&&\s*\(/);
  assert.match(aiNodeSource, /<Billboard/);
  assert.match(aiNodeSource, /<Text/);
});

test("all three topology edges are primary directional data flow", () => {
  assert.match(connectionsSource, /primary\?:\s*boolean/);
  assert.match(connectionsSource, /PRIMARY_POINTS_PER_LINE\s*=\s*4/);
  assert.match(connectionsSource, /SECONDARY_POINTS_PER_LINE\s*=\s*2/);
  assert.match(connectionsSource, /connection\.primary\s*\?/);
  assert.match(connectionsSource, /primaryLineWidth/);
  assert.match(connectionsSource, /secondaryLineWidth/);
  assert.match(connectionsSource, /primaryOpacity/);
  assert.match(connectionsSource, /secondaryOpacity/);
  assert.equal(
    (networkSource.match(/\{\s*from:\s*"[^"]+",\s*to:\s*"[^"]+",\s*primary:\s*true\s*\}/g) ?? [])
      .length,
    3,
  );
  assert.doesNotMatch(networkSource, /primary:\s*false/);
});

test("connections dispose every manually allocated GPU resource", () => {
  assert.match(connectionsSource, /useEffect/);
  assert.match(connectionsSource, /flowGeometry\.dispose\(\)/);
  assert.match(connectionsSource, /flowMaterial\.dispose\(\)/);
  assert.match(connectionsSource, /pointTexture\.dispose\(\)/);
  assert.match(connectionsSource, /connections\.length\s*>\s*0\s*&&/);
});

test("Hero only supplies node kind while preserving the frozen Batch A scene", () => {
  assert.match(heroSource, /kind=\{node\.core\s*\?\s*"core"\s*:\s*"stage"\}/);
  assert.match(heroSource, /RESEARCH_NETWORK_NODES\.map/);
  assert.match(heroSource, /RESEARCH_NETWORK_CONNECTIONS\.map/);
  assert.match(heroSource, /networkTransform\.position/);
  assert.match(heroSource, /networkTransform\.scale/);
});

test("Batch B adds no synthetic state or subnodes", () => {
  const combined = `${aiNodeSource}\n${connectionsSource}\n${networkSource}\n${heroSource}`;
  for (const prohibited of [
    "sublabel",
    "dim",
    "selectedTheme",
    "selectedNode",
    "selectedGalaxy",
    "selectedSector",
    "alwaysShowLabel",
    "AI Observation",
    "Click to lock",
    "24/7 Auto",
    "System Online",
  ]) {
    assert.doesNotMatch(
      combined,
      new RegExp(`(?:^|[^A-Za-z0-9_$])${prohibited}(?![A-Za-z0-9_$])`, "i"),
    );
  }
});

test("desktop labels use a restrained core and stage hierarchy sourced from node labels", () => {
  assert.match(aiNodeSource, /const STAGE_LABEL_FONT_SCALE\s*=\s*0\.3/);
  assert.match(aiNodeSource, /const CORE_LABEL_FONT_SCALE\s*=\s*0\.22/);
  assert.match(aiNodeSource, /const labelFontScale\s*=\s*kind\s*===\s*"core"/);
  assert.match(aiNodeSource, /const labelPosition:\s*\[number,\s*number,\s*number\]/);
  assert.match(aiNodeSource, /fontSize=\{size\s*\*\s*labelFontScale\}/);
  assert.match(aiNodeSource, /position=\{labelPosition\}/);
  assert.doesNotMatch(aiNodeSource, /fontSize=\{size\s*\*\s*0\.4\}/);
  assert.match(heroSource, /RESEARCH_NETWORK_NODES\.map\(\(node\)\s*=>/);
  assert.match(heroSource, /label=\{node\.label\}/);
  assert.equal([...networkSource.matchAll(/label:\s*"([^"]+)"/g)].length, 4);
});

test("labels remain desktop-only and add no tooltip or product-state surface", () => {
  assert.match(aiNodeSource, /useThree\(\(state\)\s*=>\s*state\.size\.width\s*<\s*768\)/);
  assert.match(aiNodeSource, /!isNarrowViewport\s*&&\s*\(/);
  const combined = `${aiNodeSource}\n${heroSource}`;
  assert.doesNotMatch(combined, /<Html\b/i);
  for (const prohibited of [
    "StockTooltip",
    "HUD",
    "KPI",
    "Click to lock",
    "sublabel",
    "status",
  ]) {
    assert.doesNotMatch(combined, new RegExp(prohibited, "i"));
  }
});

test("non-clickable nodes never advertise pointer or keyboard navigation", () => {
  assert.match(
    aiNodeSource,
    /if\s*\(onClick\)\s*\{\s*document\.body\.style\.cursor\s*=\s*['"]pointer['"]/,
  );
  assert.match(aiNodeSource, /else\s*\{\s*document\.body\.style\.cursor\s*=\s*['"]auto['"]/);
  assert.match(aiNodeSource, /onClick=\{onClick\s*\?/);
  assert.match(aiNodeSource, /:\s*undefined\}/);
  assert.doesNotMatch(aiNodeSource, /tabIndex|aria-label|role=/);
  assert.doesNotMatch(heroSource, /router\.|useRouter/);
});

test("cursor cleanup and the DOM Evidence focus path remain explicit", () => {
  assert.match(
    aiNodeSource,
    /useEffect\(\(\)\s*=>\s*\(\)\s*=>\s*\{\s*document\.body\.style\.cursor\s*=\s*['"]auto['"]/,
  );
  assert.match(aiNodeSource, /onPointerOut=/);
  assert.match(aiNodeSource, /document\.body\.style\.cursor\s*=\s*['"]auto['"]/);
  assert.match(heroSource, /<Link href=\{links\[index\]\.href\}/);
  assert.match(heroSource, /focus-visible:outline-2/);
  assert.match(heroSource, /pointer-events-auto/);
});

test("global depth dust is sparse, distant, muted, and explicitly disposed", () => {
  assert.match(galaxySource, /const PARTICLE_COUNT\s*=\s*1600/);
  assert.match(galaxySource, /const SHELL_INNER\s*=\s*50/);
  assert.match(galaxySource, /const SHELL_OUTER\s*=\s*150/);
  assert.match(galaxySource, /size:\s*0\.3/);
  assert.doesNotMatch(galaxySource, /new THREE\.Color\(['"]#ffffff['"]\)/i);
  assert.match(galaxySource, /resources\.geometry\.dispose\(\)/);
  assert.match(galaxySource, /resources\.material\.dispose\(\)/);
  assert.match(galaxySource, /resources\.texture\.dispose\(\)/);
  assert.match(galaxySource, /seededRandom\(20260605\)/);
});

test("global ambience uses the approved gradient, vignette, fog, light, and bloom", () => {
  assert.match(starfieldSource, /radial-gradient\(ellipse at 58% 42%/);
  assert.match(starfieldSource, /linear-gradient\(to bottom/);
  assert.match(starfieldSource, /aria-hidden="true"/);
  assert.match(starfieldSource, /pointer-events-none absolute inset-0 z-10/);
  assert.match(starfieldSource, /fogExp2 attach="fog" args=\{\["#01030a", 0\.022\]\}/);
  assert.match(starfieldSource, /ambientLight intensity=\{0\.2\}/);
  assert.match(
    starfieldSource,
    /Bloom intensity=\{0\.28\} luminanceThreshold=\{0\.6\} luminanceSmoothing=\{0\.85\}/,
  );
});

test("Hero bloom, fog, and node drift are restrained without changing frozen contracts", () => {
  assert.match(heroSource, /fogExp2 attach="fog" args=\{\["#000000", 0\.014\]\}/);
  assert.match(
    heroSource,
    /Bloom intensity=\{0\.35\} luminanceThreshold=\{0\.55\} luminanceSmoothing=\{0\.75\}/,
  );
  assert.match(aiNodeSource, /Math\.sin\(time \+ phase\) \* 0\.04/);
  assert.match(heroSource, /RESEARCH_NETWORK_NODES\.map/);
  assert.match(heroSource, /RESEARCH_NETWORK_CONNECTIONS\.map/);
  assert.match(aiNodeSource, /const STAGE_LABEL_FONT_SCALE\s*=\s*0\.3/);
  assert.match(aiNodeSource, /const CORE_LABEL_FONT_SCALE\s*=\s*0\.22/);
});

test("Batch D adds no always-on Canvas or decorative motion channel", () => {
  assert.match(starfieldSource, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(starfieldSource, /if \(reducedMotion\)/);
  assert.match(heroSource, /!reducedMotion \? \(/);
  const combined = `${galaxySource}\n${starfieldSource}\n${heroSource}\n${aiNodeSource}`;
  for (const prohibited of [
    "animate-ping",
    "animate-bounce",
    "framer-motion",
    "gsap",
    "window.addEventListener('scroll'",
    'window.addEventListener("scroll"',
  ]) {
    assert.doesNotMatch(combined, new RegExp(prohibited.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  }
});

test("CameraRig keeps mutable per-frame scratch vectors in refs", () => {
  assert.match(cameraSource, /const desiredOffset = useRef\(new THREE\.Vector3\(\)\)/);
  assert.match(cameraSource, /const desiredPosition = useRef\(new THREE\.Vector3\(\)\)/);
  assert.match(cameraSource, /desiredOffset\.current\.lerpVectors\(near, far, zoomT\.current\)/);
  assert.match(cameraSource, /desiredPosition\.current\.copy\(core\)\.add\(desiredOffset\.current\)/);
  assert.doesNotMatch(cameraSource, /const desired(?:Offset|Position) = useMemo/);
});

test("both decorative WebGL canvases are hidden from assistive technology", () => {
  assert.match(heroSource, /<Canvas\s+aria-hidden="true"/);
  assert.match(starfieldSource, /<Canvas\s+aria-hidden="true"/);
});

test("Hero consumes the shared Homepage context without an unused binding", () => {
  assert.match(heroSource, /export function Hero3D\(\{ theme, date, proof \}: Hero3DProps\)/);
  assert.doesNotMatch(heroSource, /Hero3D\(_props/);
});
