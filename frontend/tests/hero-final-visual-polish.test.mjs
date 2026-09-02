import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hero = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "hero-3d.tsx"),
  "utf8",
);
const network = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "research-network.ts"),
  "utf8",
);
const aiNode = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "ai-node.tsx"),
  "utf8",
);
const connections = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "connections.tsx"),
  "utf8",
);
const cameraRig = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "camera-rig.tsx"),
  "utf8",
);

function extractTagBlock(source, openingPattern, closingTag, label) {
  const openingMatch = source.match(openingPattern);
  assert.ok(openingMatch?.index !== undefined, `missing ${label} opening tag`);
  const end = source.indexOf(closingTag, openingMatch.index + openingMatch[0].length);
  assert.notEqual(end, -1, `missing ${label} closing tag`);
  return source.slice(openingMatch.index, end + closingTag.length);
}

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

function extractFlatNodeObjects(source) {
  const marker = "export const RESEARCH_NETWORK_NODES";
  const declarationStart = source.indexOf(marker);
  assert.notEqual(declarationStart, -1, "missing RESEARCH_NETWORK_NODES declaration");
  const arrayStart = source.indexOf("[", declarationStart);
  const arrayEnd = source.indexOf("] as const", arrayStart);
  assert.ok(arrayStart >= 0 && arrayEnd > arrayStart, "missing node array boundary");

  const arrayBody = source.slice(arrayStart + 1, arrayEnd);
  const objects = arrayBody.match(/\{[^{}]*\}/g) ?? [];
  assert.equal(objects.length, 4, "expected four flat node objects");
  return objects.map((objectSource) => {
    const fields = Object.fromEntries(
      [...objectSource.matchAll(/\b(id|stage|label|responsibility|input|output):\s*"([^"]*)"/g)].map(
        ([, key, value]) => [key, value],
      ),
    );
    assert.deepEqual(Object.keys(fields), [
      "id",
      "stage",
      "label",
      "responsibility",
      "input",
      "output",
    ]);
    return fields;
  });
}

function extractViewportPositions(source) {
  return new Map(
    extractFlatNodeObjects(source).map((row, index) => {
      const marker = `id: "${row.id}"`;
      const objectStart = source.lastIndexOf("{", source.indexOf(marker));
      const objectEnd = source.indexOf("}", objectStart);
      const objectSource = source.slice(objectStart, objectEnd + 1);
      const readPosition = (field) => {
        const match = objectSource.match(
          new RegExp(`${field}:\\s*\\[(-?\\d+(?:\\.\\d+)?),\\s*(-?\\d+(?:\\.\\d+)?),\\s*(-?\\d+(?:\\.\\d+)?)\\]`),
        );
        assert.ok(match, `missing ${field} for node ${index + 1}`);
        return match.slice(1).map(Number);
      };
      return [row.id, {
        desktopPosition: readPosition("desktopPosition"),
        mobilePosition: readPosition("mobilePosition"),
      }];
    }),
  );
}

export function assertApprovedMetadata(source) {
  const approvedRows = new Map([
    ["market-data", {
      id: "market-data",
      stage: "market-data",
      label: "Market Data",
      responsibility: "Normalize multi-source market inputs for research",
      input: "Market feeds and source records",
      output: "Standardized research inputs",
    }],
    ["decision-engine", {
      id: "decision-engine",
      stage: "decision-engine",
      label: "AI Research / Decision Engine",
      responsibility: "Transform normalized inputs into traceable research judgments",
      input: "Standardized research inputs",
      output: "Weighted research evidence",
    }],
    ["evidence", {
      id: "evidence",
      stage: "evidence",
      label: "Evidence",
      responsibility: "Organize supporting and contradictory evidence for verification",
      input: "Weighted research evidence",
      output: "Reviewable evidence chain",
    }],
    ["research-output", {
      id: "research-output",
      stage: "research-output",
      label: "Research Output",
      responsibility: "Deliver the validated conclusion through the research surfaces",
      input: "Reviewable evidence chain",
      output: "Ranking, detail, signals, and reports",
    }],
  ]);

  const actualRows = new Map(extractFlatNodeObjects(source).map((row) => [row.id, row]));
  assert.deepEqual(actualRows, approvedRows);
}

export function assertCtaContract(source) {
  const cta = extractFunctionBlock(source, "function EvidenceCta");
  const ctaBlock = extractTagBlock(
    cta,
    /<Link\s+href=\{href\}[^>]*>/,
    "</Link>",
    "Evidence CTA",
  );
  const openingTag = ctaBlock.slice(0, ctaBlock.indexOf(">") + 1);
  assert.match(openingTag, /href=\{href\}/);
  assert.match(source, /buildHomeSectionHref\(\{ theme, date, section: "evidence-overview" \}\)/);
  assert.equal((source.match(/<EvidenceCta href=\{ctaHref\}/g) ?? []).length, 2);
  assert.match(openingTag, /className="[^"]*\bmin-h-11\b[^"]*"/);
  assert.match(openingTag, /className="[^"]*\bfocus-visible:[^"]*"/);
  assert.match(openingTag, /className="[^"]*\btouch-manipulation\b[^"]*"/);
  assert.match(ctaBlock, />\s*查看研究证据\s*<\/Link>/);
  assert.doesNotMatch(ctaBlock, /91\/91/);
  assert.match(source, /items\.map\(\(item\) => <li key=\{item\}>\{item\}<\/li>\)/);
  assert.doesNotMatch(source, /91\/91 COVERAGE|5\/5 INDEX|>TRACEABLE</);
}

export function assertWorkflowContract(source) {
  const desktop = extractFunctionBlock(source, "function DesktopHeroNarrative");
  const workflowBlock = extractTagBlock(
    desktop,
    /<ol\s+aria-label="Research workflow"[^>]*>/,
    "</ol>",
    "Research workflow",
  );
  const openingTag = workflowBlock.slice(0, workflowBlock.indexOf(">") + 1);
  assert.match(openingTag, /className="[^"]*\bgrid-cols-2\b[^"]*"/);
  assert.match(openingTag, /className="[^"]*\bmd:grid-cols-4\b[^"]*"/);
  assert.match(workflowBlock, /RESEARCH_NETWORK_NODES\.map\(\(node, index\)/);
  assert.match(workflowBlock, /String\(index \+ 1\)\.padStart\(2, "0"\)/);
  assert.match(workflowBlock, /\{node\.label\}/);
}

export function assertNoSimulatedClaims(heroSource, networkSource) {
  assert.doesNotMatch(
    `${heroSource}\n${networkSource}`,
    /\bonline\b|live activity|confidence|Click to lock|trade execution|auto trading/i,
  );
}

test("hero presents the approved instrument-panel hierarchy", () => {
  assert.match(hero, /RESEARCH SYSTEM \/ VERIFIED RUNTIME/);
  for (const signature of ["function DesktopHeroNarrative", "function MobileHeroNarrative"]) {
    assert.match(
      extractFunctionBlock(hero, signature),
      /<h1[^>]*>\s*AI Research System\s*<\/h1>/,
    );
  }
  assert.doesNotMatch(hero, /<h1[^>]*>\s*AI Research Workflow System\s*<\/h1>/);
  assert.match(hero, /把多源市场数据转化为可验证、可追溯的研究结论。/);
  assert.match(hero, /function ProofStrip\([\s\S]*items\.map\(\(item\) => <li key=\{item\}>\{item\}<\/li>\)/);
  assert.doesNotMatch(hero, /91\/91 COVERAGE|5\/5 INDEX|>TRACEABLE</);
  assertCtaContract(hero);
});

test("hero renders exactly one responsive presentation from the desktop snapshot", () => {
  assert.match(hero, /isDesktop\s*\?\s*\(\s*<DesktopHeroNarrative/);
  assert.match(hero, /:\s*\(\s*<MobileHeroNarrative/);
  assert.doesNotMatch(hero, /\border-(?:first|last|none|[0-9]+)/);
});

test("mobile source order is network, h1, subtitle, cta, proof, workflow", () => {
  const mobile = extractFunctionBlock(hero, "function MobileHeroNarrative");
  const orderedMarkers = [
    "data-hero-mobile-network-stage",
    "<h1",
    "data-hero-subtitle",
    "<EvidenceCta href={ctaHref}",
    "aria-label={proof.label}",
    'aria-label="Research workflow"',
  ];
  const positions = orderedMarkers.map((marker) => mobile.indexOf(marker));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  const networkStage = mobile.match(/<div\s+data-hero-mobile-network-stage[^>]*>/)?.[0];
  assert.ok(networkStage, "missing mobile network stage");
  assert.match(networkStage, /aria-hidden="true"/);
  assert.match(networkStage, /className="h-\[210px\]"/);
  assert.doesNotMatch(networkStage, /\babsolute\b|\border-/);
  const workflow = extractTagBlock(
    mobile,
    /<ol\s+aria-label="Research workflow"[^>]*>/,
    "</ol>",
    "mobile workflow",
  );
  assert.match(workflow, /className="[^"]*\bgrid-cols-2\b[^"]*"/);
  assert.match(workflow, /RESEARCH_NETWORK_NODES\.map/);
  assert.match(workflow, /<Link href=\{links\[index\]\.href\}/);
  assert.match(workflow, /min-h-16/);
  assert.doesNotMatch(
    mobile,
    /INSIGHT_RAIL_ID|onPointerEnter|onPointerLeave|aria-describedby|\babsolute\b|\border-/,
  );
  assert.equal((mobile.match(/tabIndex=\{-1\}/g) ?? []).length, 1);
});

test("desktop retains the full inspection contract", () => {
  const desktop = extractFunctionBlock(hero, "function DesktopHeroNarrative");
  assert.match(desktop, /INSIGHT_RAIL_ID/);
  assert.match(desktop, /RESEARCH_NETWORK_NODES\.map/);
  assert.equal((desktop.match(/onFocus=/g) ?? []).length, 1);
  assert.equal((desktop.match(/onPointerEnter=/g) ?? []).length, 1);
  assert.equal((desktop.match(/aria-describedby=/g) ?? []).length, 1);
  assert.equal(extractFlatNodeObjects(network).length, 4);
});

test("desktop panel stays bounded and keeps compact workflow inspection", () => {
  const desktop = extractFunctionBlock(hero, "function DesktopHeroNarrative");
  const panelOpening = desktop.match(/<section\s+data-hero-desktop-panel[^>]*>/)?.[0];
  assert.ok(panelOpening, "missing desktop panel section");
  assert.match(panelOpening, /className="w-\[44vw\] max-w-\[620px\][^"]*"/);
  assert.match(panelOpening, /\bmax-w-\[620px\]/);
  assert.doesNotMatch(panelOpening, /max-w-3xl/);

  const workflow = extractTagBlock(
    desktop,
    /<ol\s+aria-label="Research workflow"[^>]*>/,
    "</ol>",
    "desktop workflow",
  );
  assert.match(workflow, /min-h-\[76px\]/);
  assert.match(workflow, /px-3/);
  assert.match(workflow, /py-2\.5/);

  const rail = extractTagBlock(
    desktop,
    /<aside\s+id=\{INSIGHT_RAIL_ID\}[^>]*>/,
    "</aside>",
    "desktop insight rail",
  );
  assert.match(rail, /min-h-\[76px\]/);
  assert.match(rail, /px-3/);
  assert.match(rail, /py-2/);
  assert.doesNotMatch(rail, /min-h-28/);
});

test("the typed network owns the four approved metadata rows", () => {
  assertApprovedMetadata(network);
});

test("workflow remains an ordered keyboard-readable DOM sequence", () => {
  assertWorkflowContract(hero);
});

test("instrument panel makes no simulated runtime or trading claims", () => {
  assertNoSimulatedClaims(hero, network);
  assert.doesNotMatch(hero, /animate-ping|animate-pulse/);
});

test("hero background stays absolute while the Homepage transition enters the first viewport", () => {
  assert.match(hero, /<div className="relative min-h-\[720px\] w-full md:min-h-\[800px\]">/);
  assert.doesNotMatch(hero, /min-h-\[100dvh\]/);
  assert.match(
    hero,
    /<div className="absolute inset-0 overflow-hidden">[\s\S]*?<Canvas\b/,
  );
  const desktop = extractFunctionBlock(hero, "function DesktopHeroNarrative");
  const narrativeOpening = desktop.match(/<div className="[^"]*pointer-events-none[^"]*z-30[^"]*">/)?.[0];
  assert.ok(narrativeOpening, "missing narrative wrapper");
  assert.match(narrativeOpening, /\brelative\b/);
  assert.match(narrativeOpening, /(?:^|\s)min-h-\[800px\](?:\s|$)/);
  assert.match(narrativeOpening, /\bflex\b/);
  assert.doesNotMatch(narrativeOpening, /\babsolute\b/);
  assert.match(extractFunctionBlock(hero, "function EvidenceCta"), /<Link[\s\S]*className="[^"]*\bpointer-events-auto\b/);
});

test("one active stage coordinates nodes, workflow items, and adjacent connections", () => {
  assert.match(hero, /const \[focusedStage, setFocusedStage\] = useState<ResearchStage \| null>\(null\)/);
  assert.match(hero, /const \[domHoveredStage, setDomHoveredStage\] = useState<ResearchStage \| null>\(null\)/);
  assert.match(hero, /const \[canvasHoveredStage, setCanvasHoveredStage\] = useState<ResearchStage \| null>\(null\)/);
  assert.match(
    hero,
    /const activeStage = isDesktop\s*\? resolveActiveStage\(focusedStage, domHoveredStage, canvasHoveredStage\)\s*:\s*null/,
  );
  assert.match(hero, /active=\{activeStage === node\.stage\}/);
  assert.match(hero, /onHoverChange=\{\(hovered\) => onStageHover\(node\.stage, hovered\)\}/);
  assert.match(hero, /<Connections connections=\{connections\} activeStage=\{activeStage\}/);
  assert.match(hero, /activeStage === node\.stage/);
  assert.deepEqual(
    extractFlatNodeObjects(network).map((row) => row.stage),
    ["market-data", "decision-engine", "evidence", "research-output"],
  );
});

test("focus, DOM hover, and Canvas hover retain independent ownership", async () => {
  const helper = hero.match(
    /export function resolveActiveStage\([\s\S]*?\): ResearchStage \| null \{\s*return ([^;]+);\s*\}/,
  );
  assert.ok(helper, "missing pure resolveActiveStage helper");
  const resolveActiveStage = new Function(
    "focusedStage",
    "domHoveredStage",
    "canvasHoveredStage",
    `return ${helper[1]};`,
  );
  assert.equal(resolveActiveStage(null, "market-data", "market-data"), "market-data");
  assert.equal(resolveActiveStage(null, "market-data", null), "market-data");
  assert.equal(resolveActiveStage(null, null, "evidence"), "evidence");
  assert.equal(resolveActiveStage("decision-engine", "market-data", "evidence"), "decision-engine");
  assert.equal(resolveActiveStage(null, null, null), null);
});

test("workflow native links preserve focus and pointer inspection", () => {
  const desktop = extractFunctionBlock(hero, "function DesktopHeroNarrative");
  const workflowBlock = extractTagBlock(
    desktop,
    /<ol\s+aria-label="Research workflow"[^>]*>/,
    "</ol>",
    "Research workflow",
  );
  assert.match(workflowBlock, /RESEARCH_NETWORK_NODES\.map/);
  assert.equal((workflowBlock.match(/<Link href=\{links\[index\]\.href\}/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/onFocus=/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/onBlur=/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/onPointerEnter=/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/onPointerLeave=/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/onKeyDown=/g) ?? []).length, 1);
  assert.match(workflowBlock, /onKeyDown=\{onEscape\}/);
  assert.match(hero, /if \(event\.key === "Escape"\)[\s\S]*setFocusedStage\(null\)/);
  assert.match(workflowBlock, /onFocus=\{\(\) => onFocusStage/);
  assert.match(workflowBlock, /onBlur=\{\(\) => onFocusStage\(null\)\}/);
  assert.match(workflowBlock, /onPointerEnter=\{\(\) => onHoverStage/);
  assert.match(workflowBlock, /onPointerLeave=\{\(\) => onHoverStage/);
  assert.equal((workflowBlock.match(/aria-describedby=\{activeStage ===/g) ?? []).length, 1);
  assert.equal((workflowBlock.match(/\? INSIGHT_RAIL_ID : undefined\}/g) ?? []).length, 1);
  assert.doesNotMatch(workflowBlock, /<button\b|role="button"/);
  assert.match(workflowBlock, /\bpointer-events-auto\b/);
  assert.match(workflowBlock, /focus-visible:/);
});

test("the anchored insight rail uses approved metadata and calm accessibility semantics", () => {
  const rail = extractTagBlock(
    hero,
    /<aside\s+id=\{INSIGHT_RAIL_ID\}[^>]*>/,
    "</aside>",
    "stage insight rail",
  );
  assert.match(rail, /className="[^"]*\bhidden\b[^"]*\bmd:block\b[^"]*"/);
  assert.doesNotMatch(rail, /aria-live=/);
  assert.match(rail, /activeNode\.label/);
  assert.match(rail, /activeNode\.responsibility/);
  assert.match(rail, /activeNode\.input/);
  assert.match(rail, /activeNode\.output/);
  assert.match(rail, /activeStageNumber/);
  assert.doesNotMatch(rail, /position:\s*["']fixed|\bfixed\b|clientX|clientY/);
});

test("3D hover remains desktop-only while planets share approved destinations", () => {
  assert.match(aiNode, /active\?:\s*boolean/);
  assert.match(aiNode, /const isNarrowViewport = useThree\(\(state\) => state\.size\.width < 768\)/);
  assert.match(aiNode, /if \(!isNarrowViewport\) \{[\s\S]*onHoverChangeRef\.current\?\.\(true\)/);
  assert.match(aiNode, /onHoverChangeRef\.current\?\.\(false\)/);
  assert.match(aiNode, /const emphasized = active \|\| hovered/);
  assert.match(aiNode, /const target = emphasized \? 1\.1 : 1/);
  assert.match(aiNode, /wireframeMatRef/);
  assert.match(aiNode, /innerCoreMatRef/);
  assert.match(aiNode, /const emphasized = active \|\| hovered/);
  assert.match(aiNode, /wireframeMatRef\.current\.opacity/);
  assert.match(aiNode, /innerCoreMatRef\.current\.opacity/);
  assert.match(aiNode, /if \(onClick\)[\s\S]*cursor\s*=\s*['"]pointer['"]/);
  assert.match(aiNode, /onClick=\{onClick \?/);
  assert.doesNotMatch(aiNode, /tabIndex|role=|aria-label/);
  assert.match(hero, /<AINode[\s\S]*?onClick=\{\(\) => onStageClick\(node\.stage\)\}/);
  const workflowBlock = extractTagBlock(
    hero,
    /<ol\s+aria-label="Research workflow"[^>]*>/,
    "</ol>",
    "Research workflow",
  );
  assert.match(workflowBlock, /<Link href=\{links\[index\]\.href\}/);
});

test("connection emphasis is adjacent-only and keeps flow speed and disposal frozen", () => {
  assert.match(connections, /fromStage\?:\s*ResearchStage/);
  assert.match(connections, /toStage\?:\s*ResearchStage/);
  assert.match(connections, /activeStage\?:\s*ResearchStage \| null/);
  assert.match(connections, /connection\.fromStage === activeStage \|\| connection\.toStage === activeStage/);
  assert.match(connections, /const BASE_FLOW_SPEED = 0\.17/);
  assert.match(connections, /flowGeometry\.dispose\(\)/);
  assert.match(connections, /flowMaterial\.dispose\(\)/);
  assert.match(connections, /pointTexture\.dispose\(\)/);
  assert.doesNotMatch(connections, /\[activeStage, connections, flowLayout\]/);
  assert.match(hero, /fromStage:\s*fromId/);
  assert.match(hero, /toStage:\s*toId/);
});

test("desktop camera response is bounded and clears on narrow viewports", () => {
  assert.match(cameraRig, /const DESKTOP_PARALLAX_X = 0\.85/);
  assert.match(cameraRig, /const DESKTOP_PARALLAX_Y = 0\.42/);
  assert.match(cameraRig, /window\.innerWidth >= 768/);
  assert.match(cameraRig, /const clearPointerForNarrowViewport/);
  assert.match(cameraRig, /pointer\.current\.x = 0/);
  assert.match(cameraRig, /pointer\.current\.y = 0/);
  assert.match(cameraRig, /window\.addEventListener\("resize", clearPointerForNarrowViewport\)/);
  assert.match(cameraRig, /window\.removeEventListener\("resize", clearPointerForNarrowViewport\)/);
  assert.match(cameraRig, /pointer\.current\.x \* DESKTOP_PARALLAX_X/);
  assert.match(cameraRig, /pointer\.current\.y \* DESKTOP_PARALLAX_Y/);
  assert.match(cameraRig, /Math\.min\(delta \* 4\.5, 1\)/);
  assert.match(cameraRig, /camera\.lookAt\(core\)/);
  assert.doesNotMatch(cameraRig, /OrbitControls|autoRotate|addEventListener\(["']scroll|shake|magnet/i);
});

test("desktop, compact mobile, and tall mobile transforms remain independently configured", () => {
  assert.match(network, /DESKTOP_RESEARCH_NETWORK_TRANSFORM[\s\S]*?position:\s*\[1\.1,\s*0,\s*0\][\s\S]*?scale:\s*1/);
  const compact = network.match(/COMPACT_RESEARCH_NETWORK_TRANSFORM[^=]*=\s*\{([^}]*)\}/)?.[1];
  const tall = network.match(/TALL_RESEARCH_NETWORK_TRANSFORM[^=]*=\s*\{([^}]*)\}/)?.[1];
  assert.ok(compact);
  assert.ok(tall);
  assert.match(compact, /position:\s*\[-0\.76,\s*3\.35,\s*0\]/);
  assert.match(tall, /position:\s*\[-0\.76,\s*3\.55,\s*0\]/);
  assert.match(compact, /scale:\s*0\.54/);
  assert.match(tall, /scale:\s*0\.54/);
  assert.notEqual(compact, tall);
  assert.doesNotMatch(network, /NARROW_RESEARCH_NETWORK_TRANSFORM/);
  assert.match(hero, /size\.width\s*>=\s*768[\s\S]*?DESKTOP_RESEARCH_NETWORK_TRANSFORM/);
  assert.match(hero, /size\.height\s*<\s*826[\s\S]*?COMPACT_RESEARCH_NETWORK_TRANSFORM[\s\S]*?:\s*TALL_RESEARCH_NETWORK_TRANSFORM/);
});

test("typed nodes own exact desktop and mobile coordinates", () => {
  assertApprovedMetadata(network);
  assert.deepEqual(extractViewportPositions(network), new Map([
    ["market-data", {
      desktopPosition: [2.3, 3, -2.4],
      mobilePosition: [2, 2.8, -2.4],
    }],
    ["decision-engine", {
      desktopPosition: [5.2, 1.2, 0.3],
      mobilePosition: [4.6, 1, 0.3],
    }],
    ["evidence", {
      desktopPosition: [3.8, -1.8, -1.4],
      mobilePosition: [3.6, -1.5, -1.4],
    }],
    ["research-output", {
      desktopPosition: [6.5, -3.5, 0.8],
      mobilePosition: [5.9, -3, 0.8],
    }],
  ]));
});

test("ResearchNetwork selects viewport coordinates and derives the frozen topology", () => {
  const researchNetwork = extractFunctionBlock(hero, "function ResearchNetwork");
  assert.match(researchNetwork, /const isNarrowViewport = size\.width < 768/);
  assert.match(
    researchNetwork,
    /isNarrowViewport \? node\.mobilePosition : node\.desktopPosition/,
  );
  assert.match(researchNetwork, /const selectedNodes = useMemo/);
  assert.match(researchNetwork, /const connections = useMemo<ConnectionItem\[\]>/);
  assert.match(researchNetwork, /RESEARCH_NETWORK_CONNECTIONS\.map/);
  assert.match(researchNetwork, /selectedNodes\.find/);
  assert.match(researchNetwork, /from:\s*from\.position/);
  assert.match(researchNetwork, /to:\s*to\.position/);
  assert.doesNotMatch(hero, /const networkConnections = useMemo/);
  assert.doesNotMatch(hero, /connections=\{networkConnections\}/);
  const connectionStart = network.indexOf("export const RESEARCH_NETWORK_CONNECTIONS");
  const connectionEnd = network.indexOf("] as const", connectionStart);
  assert.ok(connectionStart >= 0 && connectionEnd > connectionStart);
  const connectionArray = network.slice(connectionStart, connectionEnd);
  assert.equal((connectionArray.match(/primary:\s*true/g) ?? []).length, 3);
});

test("hover ownership ignores stale exits and clears only the owning stage", () => {
  const helper = hero.match(
    /export function resolveHoveredStage\([\s\S]*?\): ResearchStage \| null \{([\s\S]*?)\n\}/,
  );
  assert.ok(helper, "missing pure resolveHoveredStage helper");
  const resolveHoveredStage = new Function(
    "currentStage",
    "stage",
    "hovered",
    `${helper[1]}`,
  );
  assert.equal(resolveHoveredStage(null, "market-data", true), "market-data");
  assert.equal(resolveHoveredStage("evidence", "market-data", false), "evidence");
  assert.equal(resolveHoveredStage("evidence", "evidence", false), null);
  assert.match(hero, /onStageHover:\s*\(stage: ResearchStage, hovered: boolean\) => void/);
  assert.match(hero, /onHoverChange=\{\(hovered\) => onStageHover\(node\.stage, hovered\)\}/);
});

test("mobile workflow stays outside tab and description paths", () => {
  assert.match(hero, /useSyncExternalStore/);
  assert.match(hero, /const isDesktop = useDesktopInspection\(\)/);
  const mobile = extractFunctionBlock(hero, "function MobileHeroNarrative");
  assert.match(mobile, /<h1 id="research-workspace-heading" tabIndex=\{-1\}/);
  const workflow = extractTagBlock(mobile, /<ol\s+aria-label="Research workflow"[^>]*>/, "</ol>", "mobile workflow");
  assert.doesNotMatch(workflow, /tabIndex=|aria-describedby=|onPointerEnter=/);
  assert.doesNotMatch(hero, /aria-live=/);
});

test("AINode releases hover on unmount and when viewport becomes narrow", () => {
  assert.match(aiNode, /const onHoverChangeRef = useRef\(onHoverChange\)/);
  assert.match(aiNode, /const hoverOwnedRef = useRef\(false\)/);
  assert.match(
    aiNode,
    /useEffect\(\(\) => \{\s*onHoverChangeRef\.current = onHoverChange;\s*\}, \[onHoverChange\]\)/,
  );
  assert.doesNotMatch(
    aiNode,
    /const \[hovered, setHovered\] = useState\(false\);\s*onHoverChangeRef\.current = onHoverChange/,
  );
  assert.match(aiNode, /if \(hoverOwnedRef\.current\)[\s\S]*hoverOwnedRef\.current = false[\s\S]*onHoverChangeRef\.current\?\.\(false\)/);
  assert.match(aiNode, /if \(isNarrowViewport && hoverOwnedRef\.current\)[\s\S]*setHovered\(false\)[\s\S]*hoverOwnedRef\.current = false[\s\S]*onHoverChangeRef\.current\?\.\(false\)/);
});

test("desktop inspection clears all stage ownership only from a media change callback", () => {
  assert.match(
    hero,
    /const activeStage = isDesktop\s*\? resolveActiveStage\(focusedStage, domHoveredStage, canvasHoveredStage\)\s*:\s*null/,
  );
  assert.match(
    hero,
    /const clearInspectionOnNarrow = \(event: MediaQueryListEvent\) => \{\s*if \(!event\.matches\) \{\s*setFocusedStage\(null\);\s*setDomHoveredStage\(null\);\s*setCanvasHoveredStage\(null\);\s*\}\s*\}/,
  );
  assert.match(hero, /mediaQuery\.addEventListener\("change", clearInspectionOnNarrow\)/);
  assert.match(hero, /mediaQuery\.removeEventListener\("change", clearInspectionOnNarrow\)/);
  assert.doesNotMatch(
    hero,
    /useEffect\(\(\) => \{\s*if \(!isDesktop\) \{\s*setFocusedStage/,
  );
});
