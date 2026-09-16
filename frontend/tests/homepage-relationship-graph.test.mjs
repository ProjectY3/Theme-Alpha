import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const read = (path) => readFileSync(path, "utf8");
const modelPath = "src/lib/research-dashboard/relationship-graph.ts";
const componentPath = "src/components/homepage-jawad/relationship-graph.tsx";
const homepagePath = "src/components/homepage-jawad/jawad-homepage.tsx";
const lazyGraphPath = "src/components/homepage-jawad/lazy-relationship-graph.tsx";
const scenePath = "src/components/homepage-jawad/jawad-scene.tsx";
const motionPath = "src/components/homepage-jawad/jawad-stage-progress.ts";
const stylesPath = "src/components/homepage-jawad/jawad-homepage.module.css";
const mountedTrajectoryMetricsUrl = new URL(
  "./browser-support/mounted-trajectory-metrics.mjs",
  import.meta.url,
);

function readTree(root) {
  return readdirSync(root, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(root, entry.name);
      return entry.isDirectory() ? readTree(path) : [read(path)];
    })
    .join("\n");
}

test("DEV-C relationship graph implementation files exist", () => {
  assert.ok(existsSync(modelPath), "expected relationship-graph.ts");
  assert.ok(existsSync(componentPath), "expected relationship-graph.tsx");
});

test("V3 graph model is a truthful bilingual prototype with typed nodes and relationships", () => {
  assert.ok(existsSync(modelPath), "expected relationship-graph.ts");
  const model = read(modelPath);

  for (const nodeType of ["theme", "company", "stock", "industry-chain"]) {
    assert.match(model, new RegExp(`\\"${nodeType}\\"`));
  }
  for (const relation of ["upstream", "downstream", "supplier", "customer", "same-theme-stock", "high-related-stock"]) {
    assert.match(model, new RegExp(`\\"${relation}\\"`));
  }
  assert.match(model, /prototype:\s*true/);
  assert.match(model, /RELATIONSHIP_GRAPH_EDGES:[\s\S]*0\.86/);
  assert.match(model, /provenance:[\s\S]*status:\s*"PROTOTYPE"/);
  assert.match(model, /原型关系数据/);
  assert.match(model, /Prototype relationship data/);
  assert.doesNotMatch(model, /BUY|SELL|24\/7|System Online|自动交易|收益保证/i);
});

test("DEV-C Stage 3 reserves separate desktop graph and sphere composition zones", () => {
  const styles = read(stylesPath);

  assert.match(styles, /\.relationshipGraph\s*\{[\s\S]*?width:\s*min\(42rem,\s*42vw\)/);
  assert.match(styles, /\.relationshipGraph\s*\{[\s\S]*?border:\s*0/);
  assert.match(styles, /\.relationshipGraph\s*\{[\s\S]*?background:\s*radial-gradient/);
  assert.match(styles, /\.relationshipGraph\s*\{[\s\S]*?box-shadow:\s*none/);
  assert.match(styles, /\.relationshipEdgeLabel\s*\{[\s\S]*?pointer-events:\s*none/);
});

test("DEV-C retires the rejected Stage 3 owner, projection, loader, and user-facing copy", () => {
  const homepageSource = readTree("src/components/homepage-jawad");
  const presentation = read("src/lib/research-dashboard/unified-home-presentation.ts");

  assert.equal(existsSync("src/components/homepage-jawad/opportunity-discovery.tsx"), false);
  assert.equal(existsSync("src/lib/research-dashboard/opportunity-discovery.ts"), false);
  assert.doesNotMatch(homepageSource, /OpportunityDiscovery|data-opportunity-discovery|Recent opportunity discoveries|Recent changes in the current research scope|近期机会发现|当前研究范围内的近期变化/);
  assert.doesNotMatch(presentation, /selectOpportunityDiscoverySeeds|discoverySeeds|discoveryTitle|discoveryScope|\bdiscovery:\s*Object\.freeze/);
});

test("DEV-C keeps one persistent spatial owner and continuous reversible Stage 2 to 3 motion", () => {
  const scene = read(scenePath);
  const motion = read(motionPath);

  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.equal((scene.match(/function OrganicSphere\b/g) ?? []).length, 1);
  assert.match(scene, /interpolateStageValue\([\s\S]*poses\.focus[\s\S]*poses\.evidence/);
  assert.match(motion, /evidenceProgress:\s*Math\.max\(0, easedProgress - 1\)/);
  assert.match(motion, /smoothstep\(localProgress\)/);
});

test("DEV-C v2 gives the persistent sphere a separately measurable Stage 3 footprint", () => {
  const scene = read(scenePath);
  const styles = read(stylesPath);

  assert.equal((scene.match(/function OrganicSphere\b/g) ?? []).length, 1);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.match(scene, /evidence:\s*\{\s*position:\s*\[-2\.9\d*,\s*0\.08,\s*-0\.34\]/);
  assert.match(scene, /evidence:\s*\{\s*position:\s*\[-0\.22,\s*2\.\d+,\s*-0\.62\]/);
  assert.match(styles, /data-jawad-evidence-plane[\s\S]*grid-template-columns/);
});



test("DEV-C graph styles preserve focus, mobile containment, and reduced-motion final state", () => {
  const styles = read(stylesPath);
  assert.match(styles, /\.relationshipGraph/);
  assert.match(styles, /\.relationshipGraphViewport\s*\{[\s\S]*?\n\s*height:\s*clamp\(/);
  assert.match(styles, /\.relationshipNodeAction:focus-visible/);
  assert.match(styles, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*\.relationshipGraph/);
  assert.match(styles, /\.evidenceStage \[data-jawad-evidence-plane\] \.relationshipGraphZone\s*\{[\s\S]*--relationship-composition-safe-gap:\s*0\.75rem[\s\S]*padding-top:\s*calc\(clamp\(12rem, 30svh, 15rem\) \+ var\(--relationship-composition-safe-gap\)\)/);
  assert.match(styles, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*react-flow__edge-text[\s\S]*display:\s*none/);
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.relationshipNodeAction/);
  assert.match(styles, /overflow:\s*hidden/);
});

test("DEV-C remediation exposes generic capability, metric, and deterministic layout contracts", () => {
  const model = read(modelPath);

  assert.match(model, /export type RelationshipCapability/);
  for (const capability of ["AVAILABLE", "PARTIAL", "NOT_CONNECTED", "PROTOTYPE"]) {
    assert.match(model, new RegExp(`\\"${capability}\\"`));
  }
  for (const metric of ["supply-chain", "theme-industry", "correlation", "lead-lag", "capital-flow", "news-cooccurrence", "co-movement"]) {
    assert.match(model, new RegExp(`\\"${metric}\\"`));
  }
  assert.match(model, /export function layoutRelationshipGraph/);
  assert.doesNotMatch(read(componentPath), /PERIPHERAL_POSITIONS/);
});

test("DEV-C remediation lazy-loads Stage 3 and reserves distinct graph and sphere zones", () => {
  const homepage = read(homepagePath);
  const lazyGraph = read(lazyGraphPath);
  const styles = read(stylesPath);
  const scene = read(scenePath);

  assert.match(homepage, /LazyRelationshipGraph/);
  assert.match(lazyGraph, /IntersectionObserver/);
  assert.match(lazyGraph, /import\("\.\/relationship-graph"\)/);
  assert.doesNotMatch(homepage, /const RelationshipGraph = dynamic/);
  assert.match(styles, /data-jawad-evidence-plane[\s\S]*relationshipGraph/);
  assert.match(styles, /@media\s*\(max-width:\s*47\.99rem\)[\s\S]*relationshipGraphZone/);
  assert.equal((scene.match(/function OrganicSphere\b/g) ?? []).length, 1);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
});

test("DEV-C I1 lazy owner passes injected presentations and recovers from import failure", () => {
  const lazy = read(lazyGraphPath);
  assert.match(lazy, /presentation\?:\s*RelationshipGraphPresentation/);
  assert.match(lazy, /<Graph\s+locale=\{locale\}\s+presentation=\{presentation\}/);
  assert.match(lazy, /\.catch\(/);
  assert.match(lazy, /requestedRef\.current\s*=\s*false/);
  assert.match(lazy, /role="alert"/);
  assert.match(lazy, /onClick=\{activate\}/);
});



test("V3 keeps capability truth in the model while removing it from the primary graph chrome", () => {
  const component = read(componentPath);
  const model = read(modelPath);

  assert.match(model, /capability:\s*RelationshipCapability/);
  assert.match(model, /provenance:/);
  assert.match(model, /effectiveCapability/);
  assert.doesNotMatch(component, /data-relationship-capability-status|formatRelationshipCapabilityStatus/);
  assert.doesNotMatch(component, /data-relationship-detail-capability|data-relationship-detail-provenance/);
});





test("DEV-C v5 routes center swaps through an adaptive safe trajectory planner", () => {
  const model = read(modelPath);
  assert.match(model, /planRelationshipGraphCenterSwap/);
  assert.match(model, /safeSeparation/);
  assert.match(model, /selectedPath/);
  assert.match(model, /formerCenterPath/);
  assert.doesNotMatch(model, /centerSwapLane|lane:\s*number|interpolateRelationshipCenterSwapPosition/);
});

test("DEV-C mounted trajectory derives direction from same-session settled DOM endpoints", async () => {
  const { assessMountedSelectedNodeTrajectory } = await import(mountedTrajectoryMetricsUrl);
  const node = (x, y) => ({ id: "selected", reactFlowNodeRect: { x, y, width: 20, height: 20 } });
  const sourceFrame = { viewportRect: { x: 0, y: 0, width: 200, height: 200 }, nodes: [node(20, 100)] };
  const samples = [
    { requestedProgress: 0.19, actualProgress: 0.19, nodes: [node(20, 100)] },
    { requestedProgress: 0.25, actualProgress: 0.252, nodes: [node(20, 96)] },
  ];
  const settledFrame = { viewportRect: sourceFrame.viewportRect, nodes: [node(20, 80)] };
  const result = assessMountedSelectedNodeTrajectory({ nodeId: "selected", sourceFrame, samples, settledFrame });

  assert.deepEqual(result.destinationCenter, { x: 30, y: 90 });
  assert.equal(result.firstObservable.requestedProgress, 0.25);
  assert.ok(result.firstObservable.direction.dot > 0);
});



test("DEV-C v5.1 leaves mobile reduced-motion graph geometry to the shared responsive authority", () => {
  const styles = read(stylesPath);
  assert.doesNotMatch(styles, /@media \(max-width: 47\.99rem\) and \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.relationshipGraph\s*\{[\s\S]*?transform:/);
});



// V4 replaces 17 renderer-internal guards (fixed trajectories, ReactFlow store,
// static center replacement and editor settings). The real D3 tick tests imported
// below verify continuity, collision, history and lifecycle instead of source text.
import './relationship-force-v4.test.mjs';

test("V4 renderer preserves native access, conservative injected truth and one force owner", () => {
  const component=read(componentPath).replace(/\s+/g, '');
  const force=read("src/lib/research-dashboard/relationship-force.ts").replace(/\s+/g, '');
  const css=read("src/components/homepage-jawad/relationship-graph.module.css");
  const focus=read("src/components/homepage-jawad/relationship-graph-focus.ts").replace(/\s+/g, '');
  assert.match(component,/presentation=RELATIONSHIP_DEMO/);
  assert.match(component,/describeRelationshipGraphPresentation\(presentation,locale\)/);
  assert.match(force,/projectRelationshipGraph\(presentation,presentation.initialCenterId\)/);
  assert.doesNotMatch(component,/layoutRelationshipGraph|buildRelationshipGraphTransitionFrame|ReactFlow|PERIPHERAL_POSITIONS/);
  assert.equal((force.match(/forceSimulation<ForceNode>/g)??[]).length,1);
  for(const token of ["data-node-id","aria-pressed","aria-describedby","role=\"status\"","onFocus","onMouseEnter","onBlur","onMouseLeave","data-relationship-coefficient-visible"])
    assert.ok(component.includes(token),token);
  assert.doesNotMatch(component,/HOMEPAGE_LINK_FOCUS_EVENT|announceHomepageLinkFocus/,"graph-local focus must not announce page navigation; production callbacks are exercised by relationship-graph-activation tests");
  assert.ok(focus.includes('preventScroll:true'));
  assert.ok(component.includes('reconcileRelationshipFocus(viewport,frame.visibleIds,frame.centerId'));
  assert.match(component,/<button[^>]*type="button"/);
  assert.match(component,/engine\.back\(\)/);
  assert.match(component,/IntersectionObserver/);
  assert.match(component,/visibilitychange/);
  assert.match(component,/cancelAnimationFrame/);
  assert.match(component,/observer.disconnect/);
  assert.match(component,/engine.dispose/);
  assert.match(css,/min-height:44px/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/focus-visible/);
  assert.match(css,/data-visible="false"/);
  assert.match(component,/formatRelationshipValue\(edge.value,locale\)/);
});
