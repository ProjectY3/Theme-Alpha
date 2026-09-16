import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import ts from "typescript";
import { assertZhNonZeroSlots } from "./dev-b-contract-guards.mjs";
const read = (path) => readFileSync(path, "utf8");
const scenePath = "src/components/homepage-jawad/jawad-scene.tsx";
const homepagePath = "src/components/homepage-jawad/jawad-homepage.tsx";
const controllerPath = "src/components/homepage-jawad/jawad-stage-controller.tsx";
const stageProgressPath = "src/components/homepage-jawad/jawad-stage-progress.ts";
const stageRailPath = "src/components/homepage-jawad/jawad-stage-rail.tsx";
const stylesPath = "src/components/homepage-jawad/jawad-homepage.module.css";
const opportunityPulseComponentPath = "src/components/homepage-jawad/opportunity-pulse.tsx";
const unifiedPresentationBuildPath = "../.test-build/unified-product/lib/research-dashboard/unified-home-presentation.js";
const homepageLocaleBuildPath = "../.test-build/unified-product/lib/research-dashboard/homepage-locale.js";
const workspacePresentationBuildPath = "../.test-build/unified-product/lib/research-dashboard/workspace-presentation.js";
const opportunityPulseBuildPath = "../.test-build/unified-product/lib/research-dashboard/opportunity-pulse.js";
const relationshipGraphBuildPath = "../.test-build/unified-product/lib/research-dashboard/relationship-graph.js";
const opportunityPulseComponentBuildPath = "../.test-build/unified-product/components/homepage-jawad/opportunity-pulse.js";

async function loadStageProgressModule() {
  const javascript = ts.transpileModule(read(stageProgressPath), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
}

function projectedCircleViewportRatio(centerX, centerY, radius, viewport) {
  let fullArea = 0;
  let visibleArea = 0;
  const slices = 4096;

  for (let index = 0; index < slices; index += 1) {
    const offsetX = -radius + ((index + 0.5) / slices) * radius * 2;
    const halfChord = Math.sqrt(Math.max(0, radius ** 2 - offsetX ** 2));
    const projectedX = centerX + offsetX;
    fullArea += halfChord * 2;
    if (projectedX < 0 || projectedX > viewport.width) continue;
    visibleArea += Math.max(
      0,
      Math.min(centerY + halfChord, viewport.height) - Math.max(centerY - halfChord, 0),
    );
  }

  return visibleArea / fullArea;
}

test("B6 200 percent reflow keeps the real Focus surface aligned with Focus graph progress", () => {
  const controller = read(controllerPath);
  const css = read(stylesPath);
  assert.match(controller, /evidenceStage\.offsetTop/);
  assert.match(controller, /max-height:\s*30rem/);
  assert.match(controller, /requestAnimationFrame[\s\S]*scrollTrigger\?\.refresh\(\)/);
  assert.match(controller, /cancelAnimationFrame\(refreshFrame\)/);
  assert.match(controller, /ResizeObserver[\s\S]*scrollTrigger\?\.refresh\(\)/);
  assert.match(controller, /layoutObserver\?\.disconnect\(\)/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)\s*and\s*\(max-height:\s*30rem\)[\s\S]*\.focusStage\s+\.a3FocusComposition[\s\S]*display:\s*flex/);
  assert.match(css, /@media\s*\(max-width:\s*47\.99rem\)\s*and\s*\(max-height:\s*30rem\)[\s\S]*\.a3FocusDepth[\s\S]*order:\s*-1/);
});

function a2WorkspaceFixture() {
  return {
    research_date: "2026-08-26",
    research_state: "CONSTRAINED",
    theme: { name: "AI", display_name: "Artificial Intelligence", universe_size: 91 },
    market_context: {
      date: "2026-08-26",
      status: "GREEN",
      detail: "Recorded market conditions are constructive.",
      indices: [],
      weighted_change_pct: 0.3325,
      availability: "AVAILABLE",
      evidence_quality: "FULL",
      history: Array.from({ length: 24 }, (_, index) => ({
        date: `2026-08-${String(index + 3).padStart(2, "0")}`,
        status: index % 5 === 0 ? "YELLOW" : "GREEN",
      })),
    },
    theme_context: {
      date: "2026-08-26",
      index_value: 108.4,
      index_change_pct: 0.74,
      index_availability: "AVAILABLE",
      strength_score: 32.54,
      strength_components: [],
      rank: 4,
      strength_availability: "AVAILABLE",
      evidence_quality: "FULL",
      labels: [
        { label: "AI infrastructure", strength: 72, avg_change: 1.4, up_ratio: 0.7, amount: 12, stock_count: 10, availability: "AVAILABLE" },
        { label: "Model applications", strength: 61, avg_change: 0.8, up_ratio: 0.6, amount: 9, stock_count: 8, availability: "AVAILABLE" },
      ],
      index_history: Array.from({ length: 60 }, (_, index) => ({
        date: new Date(Date.UTC(2026, 7, 26 - index)).toISOString().slice(0, 10),
        value: 107.7 - index * 0.3,
        change_pct: index === 59 ? null : 0.3,
      })),
    },
  };
}

function factorSummaries(primaryId, contribution = 0.4) {
  return ["correlation", "technical", "overlap", "value"].map((id) => ({
    id,
    display_score: id === primaryId ? 64 : null,
    contribution: id === primaryId ? contribution : null,
    availability: id === primaryId ? "AVAILABLE" : "UNAVAILABLE",
  }));
}

function a3WorkspaceFixture() {
  return {
    ...a2WorkspaceFixture(),
    ranking: {
      date: "2026-08-26",
      total: 4,
      sort: "FINAL_SCORE_DESC_CODE_ASC",
      items: [
        { rank: 1, code: "000001", name: "Alpha Systems", final_score: 88, rating: "AA", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("technical", 0.8) },
        { rank: 2, code: "000002", name: "Beta Networks", final_score: 82, rating: "A", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("correlation", 0.6) },
        { rank: 3, code: "000003", name: "Gamma Robotics", final_score: 77, rating: "A", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("value", 0.5) },
        { rank: 4, code: "000004", name: "Delta Devices", final_score: 70, rating: "B", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("overlap", 0.3) },
      ],
    },
    selected_company: {
      subject: { code: "000001", name: "Alpha Systems", theme: "AI", concepts: [], concept_mapping_availability: "AVAILABLE" },
      evidence_summary: [
        { id: "support-own", category: "SUPPORT", text: "RAW SUPPORT SENTINEL score 91 source ID.", source_refs: ["source-alpha"] },
        { id: "limit-own", category: "CONSTRAINT", text: "RAW LIMITATION SENTINEL rank 1 rule condition.", source_refs: ["source-alpha-limit"] },
      ],
    },
    conclusion: {
      status: "CONSTRAINED",
      summary: "RAW CONCLUSION SENTINEL score 88 rating AA.",
      basis: [],
      unavailable_factors: [],
      is_investment_advice: false,
    },
  };
}

const a2ThemeRegistry = Object.freeze([
  Object.freeze({ name: "AI", display_name: "Artificial Intelligence", stock_count: 91 }),
  Object.freeze({ name: "medical", display_name: "Medical Innovation", stock_count: 15 }),
  Object.freeze({ name: "robotics", display_name: "Robotics", stock_count: 15 }),
  Object.freeze({ name: "semiconductor", display_name: "Semiconductor", stock_count: 15 }),
]);

test("Task 1 projects the locked simplified Homepage presentation", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const presentation = projectUnifiedHomePresentation(a3WorkspaceFixture(), a2ThemeRegistry, "zh");

  assert.equal(
    presentation.overview.copy.valueProposition,
    "从市场变化中，找到值得继续研究的机会与风险。",
  );
  assert.equal(typeof presentation.overview.todayJudgment, "string");
  assert.equal(Object.hasOwn(presentation.overview, "primaryLimitation"), false);
  assert.equal(presentation.signal.history.length, 60);
  for (const removedField of ["interpretation", "indicators", "productFocusLabel", "usableThemes", "subjects", "title"]) {
    assert.equal(Object.hasOwn(presentation.signal, removedField), false, `${removedField} must not survive as a shadow Stage 2 contract`);
  }
  assert.equal(presentation.candidates.supporting.length, 2);
  assert.equal(presentation.candidates.copy.featuredLabel, "当前焦点");
  assert.equal(presentation.candidates.copy.supportingLabel, "其他研究对象");
});

test("DEV-B projects one ordered truthful Theme Context intelligence contract", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.labels[0].amount = 900;
  workspace.market_context.detail = "Synthetic conclusion 1360 rank score rating coverage";
  workspace.conclusion.summary = "Synthetic conclusion 1360 rank score rating coverage";

  const en = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
  const expectedIds = [
    "current-position",
    "market-behavior",
    "capital-flow",
    "news-catalysts",
    "key-risks",
    "next-validation",
  ];

  assert.equal(en.signal.intelligence.title, "Theme Context");
  assert.equal(zh.signal.intelligence.title, "主题背景");
  assert.equal(en.signal.themeLabel, "Artificial Intelligence (AI)");
  assert.equal(zh.signal.themeLabel, "人工智能（AI）");
  assert.deepEqual(en.signal.intelligence.sections.map(({ id }) => id), expectedIds);
  assert.deepEqual(en.signal.intelligence.sections.map(({ label }) => label), [
    "Current Position",
    "Market Behavior",
    "Capital / Money Flow",
    "News / Catalysts",
    "Key Risks",
    "Next Validation",
  ]);
  assert.deepEqual(zh.signal.intelligence.sections.map(({ label }) => label), [
    "当前位置",
    "市场行为",
    "资金",
    "新闻与催化",
    "关键风险",
    "下一步观察",
  ]);
  assert.deepEqual(en.signal.intelligence.sections.map(({ state }) => state), [
    "AVAILABLE",
    "AVAILABLE",
    "NOT_CONNECTED",
    "NOT_CONNECTED",
    "PARTIAL",
    "PARTIAL",
  ]);
  assert.deepEqual(zh.signal.intelligence.sections.map(({ state }) => state), [
    "AVAILABLE",
    "AVAILABLE",
    "NOT_CONNECTED",
    "NOT_CONNECTED",
    "PARTIAL",
    "PARTIAL",
  ]);
  assert.deepEqual(en.signal.intelligence.sections.map(({ statusLabel }) => statusLabel), [
    "Available",
    "Available",
    "Not connected",
    "Not connected",
    "Partial",
    "Partial",
  ]);
  assert.deepEqual(zh.signal.intelligence.sections.map(({ statusLabel }) => statusLabel), [
    "可用",
    "可用",
    "尚未接入",
    "尚未接入",
    "部分信息",
    "部分信息",
  ]);
  assert.deepEqual(
    en.signal.intelligence.sections.slice(2, 4).map(({ summary }) => summary),
    [null, null],
  );
  assert.deepEqual(
    zh.signal.intelligence.sections.slice(2, 4).map(({ summary }) => summary),
    [null, null],
  );
  assert.equal(en.signal.intelligence.sections.every(({ label, statusLabel }) => label && statusLabel), true);
  assert.equal(zh.signal.intelligence.sections.every(({ label, statusLabel }) => label && statusLabel), true);
  for (const view of [en, zh]) {
    assert.equal(view.signal.intelligence.sections[0].summary?.length > 0, true);
    assert.equal(view.signal.intelligence.sections[1].summary?.length > 0, true);
    assert.equal(view.signal.intelligence.sections[4].summary?.length > 0, true);
    assert.equal(view.signal.intelligence.sections[5].summary?.length > 0, true);
  }

  const summaries = [...en.signal.intelligence.sections, ...zh.signal.intelligence.sections]
    .map(({ summary }) => summary)
    .filter(Boolean)
    .join("\n");
  assert.doesNotMatch(summaries, /\b(?:900|1360)\b|percentile|score|rank|rating|coverage|conclusion|60[- ]?day|60日/i);
  assert.doesNotMatch(JSON.stringify(zh.signal.intelligence), /Current Position|Market Behavior|Not connected|Key Risks|Next Validation/);
  assert.doesNotMatch(JSON.stringify(en.signal.intelligence), /当前位置|市场行为|尚未接入|关键风险|下一步观察/);
});

test("DEV-B intelligence fails closed unless history is exactly 60 unique finite records ending on research_date", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const mutations = [
    (workspace) => { workspace.theme_context.index_history = workspace.theme_context.index_history.slice(0, 59); },
    (workspace) => { workspace.theme_context.index_history[7].date = workspace.theme_context.index_history[8].date; },
    (workspace) => { workspace.theme_context.index_history[7].value = Number.NaN; },
    (workspace) => {
      workspace.theme_context.index_history = workspace.theme_context.index_history.map((point, index) => ({
        ...point,
        date: new Date(Date.UTC(2026, 3, 1 + index)).toISOString().slice(0, 10),
      }));
    },
  ];

  for (const mutate of mutations) {
    const workspace = a3WorkspaceFixture();
    mutate(workspace);
    const sections = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en").signal.intelligence.sections;
    assert.deepEqual(sections.map(({ state }) => state), [
      "UNAVAILABLE",
      "UNAVAILABLE",
      "NOT_CONNECTED",
      "NOT_CONNECTED",
      "UNAVAILABLE",
      "UNAVAILABLE",
    ]);
    assert.equal(sections.every(({ summary }) => summary === null), true);
  }
});

test("DEV-B removes the rejected Stage 2 shadow contract while retaining the truthful selected theme", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const zh = projectUnifiedHomePresentation(a3WorkspaceFixture(), a2ThemeRegistry, "zh");
  const en = projectUnifiedHomePresentation(a3WorkspaceFixture(), a2ThemeRegistry, "en");

  assert.equal(zh.signal.themeLabel, "人工智能（AI）");
  assert.equal(en.signal.themeLabel, "Artificial Intelligence (AI)");
  for (const signal of [zh.signal, en.signal]) {
    for (const removedField of ["interpretation", "indicators", "productFocusLabel", "usableThemes", "subjects", "title"]) {
      assert.equal(Object.hasOwn(signal, removedField), false);
    }
    for (const removedCopy of ["coverageNote", "aiTitle", "happeningLabel", "importanceLabel", "subjectsLabel", "watchNextLabel"]) {
      assert.equal(Object.hasOwn(signal.copy, removedCopy), false);
    }
  }
});

test("DEV-C projects a truthful reversible ego graph without inventing relationships", async () => {
  const graph = await import(relationshipGraphBuildPath);

  assert.equal(typeof graph.projectRelationshipGraph, "function");
  const initial = graph.projectRelationshipGraph(
    graph.RELATIONSHIP_GRAPH_PRESENTATION,
    graph.RELATIONSHIP_GRAPH_PRESENTATION.initialCenterId,
  );
  assert.equal(initial.nodes.length, 7);
  assert.equal(initial.edges.length, 6);

  const centered = graph.projectRelationshipGraph(
    graph.RELATIONSHIP_GRAPH_PRESENTATION,
    "compute-chain",
  );
  assert.deepEqual(centered.nodes.map((node) => node.id).sort(), ["ai-opportunity", "compute-chain"]);
  assert.equal(centered.edges.length, 1);
  assert.deepEqual(
    { source: centered.edges[0].source, target: centered.edges[0].target, relationship: centered.edges[0].relationship },
    { source: "ai-opportunity", target: "compute-chain", relationship: "upstream" },
  );
  assert.equal(centered.edges[0].value.amount, 0.86);
});

test("DEV-C v2 fails closed when presentation capability or provenance is not connected", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const demo = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  for (const presentation of [
    Object.freeze({ ...demo, capability: "NOT_CONNECTED" }),
    Object.freeze({ ...demo, provenance: Object.freeze({ ...demo.provenance, status: "NOT_CONNECTED" }) }),
  ]) {
    const projection = graph.projectRelationshipGraph(presentation, presentation.initialCenterId);
    assert.equal(projection.centerId, null);
    assert.deepEqual(projection.nodes, []);
    assert.deepEqual(projection.edges, []);
  }

  const invalidInitial = Object.freeze({ ...demo, initialCenterId: "missing-center" });
  const projection = graph.projectRelationshipGraph(invalidInitial, "missing-center");
  assert.equal(projection.centerId, demo.nodes[0].id);
  assert.ok(projection.nodes.some((node) => node.id === projection.centerId));
});

test("DEV-C v3 resolves presentation and child truth through a conservative capability lattice", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const demo = graph.RELATIONSHIP_GRAPH_PRESENTATION;

  assert.equal(graph.resolveRelationshipCapability("AVAILABLE", "PROTOTYPE"), "PROTOTYPE");
  assert.equal(graph.resolveRelationshipCapability("AVAILABLE", "PARTIAL"), "PARTIAL");
  assert.equal(graph.resolveRelationshipCapability("PARTIAL", "PROTOTYPE"), "PROTOTYPE");
  assert.equal(graph.resolveRelationshipCapability("PROTOTYPE", "NOT_CONNECTED"), "NOT_CONNECTED");

  const presentation = Object.freeze({
    ...demo,
    prototype: false,
    capability: "PARTIAL",
    provenance: Object.freeze({ status: "AVAILABLE", label: Object.freeze({ zh: "部分数据", en: "Partial data" }) }),
    nodes: Object.freeze(demo.nodes.map((node, index) => Object.freeze({
      ...node,
      prototype: index === 1,
      capability: index === 1 ? "PROTOTYPE" : "AVAILABLE",
    }))),
  });
  const render = graph.buildRelationshipGraphRenderModel(presentation, presentation.initialCenterId, "en");
  assert.equal(render.truth.capability, "PARTIAL");
  assert.equal(render.nodes.find((node) => node.id === presentation.nodes[1].id).effectiveCapability, "PROTOTYPE");
  assert.equal(render.edges.find((edge) => edge.target === presentation.nodes[1].id).effectiveCapability, "PROTOTYPE");
});

test("DEV-C v3 selects a connected fallback and returns truthful empty state without valid relationships", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const labels = (value) => Object.freeze({ zh: value, en: value });
  const nodes = Object.freeze([
    Object.freeze({ id: "isolated", label: labels("Isolated"), type: "theme", prototype: false, capability: "AVAILABLE" }),
    Object.freeze({ id: "a", label: labels("A"), type: "company", prototype: false, capability: "AVAILABLE" }),
    Object.freeze({ id: "b", label: labels("B"), type: "company", prototype: false, capability: "AVAILABLE" }),
  ]);
  const connected = Object.freeze({
    nodes,
    edges: Object.freeze([Object.freeze({
      id: "a-b",
      source: "a",
      target: "b",
      relationship: "supplier",
      value: Object.freeze({ amount: 0.75, metric: "coefficient", scale: "coefficient", unit: "0-1", direction: "source-to-target" }),
      provenance: Object.freeze({ status: "AVAILABLE", label: labels("Supplier") }),
    })]),
    initialCenterId: "isolated",
    prototype: false,
    capability: "AVAILABLE",
    provenance: Object.freeze({ status: "AVAILABLE", label: labels("Available") }),
  });
  const fallback = graph.projectRelationshipGraph(connected, "isolated");
  assert.equal(fallback.centerId, "a");
  assert.deepEqual(fallback.nodes.map((node) => node.id), ["a", "b"]);
  assert.deepEqual(fallback.edges.map((edge) => edge.id), ["a-b"]);

  const unavailable = graph.projectRelationshipGraph(Object.freeze({ ...connected, edges: Object.freeze([]) }), "isolated");
  assert.equal(unavailable.centerId, null);
  assert.deepEqual(unavailable.nodes, []);
  assert.deepEqual(unavailable.edges, []);
});

test("DEV-C v3 preserves every incident coefficient after a multi-edge recenter", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const presentation = largeRelationshipPresentation(5);
  const recentered = graph.buildRelationshipGraphRenderModel(presentation, "large-node-2", "en");
  assert.equal(recentered.edges.length, 1);

  const labels = (value) => Object.freeze({ zh: value, en: value });
  const bridge = Object.freeze({
    ...presentation,
    edges: Object.freeze([
      Object.freeze({ ...presentation.edges[0], id: "bridge-0-2", source: "large-node-0", target: "large-node-2" }),
      Object.freeze({ ...presentation.edges[1], id: "bridge-2-3", source: "large-node-2", target: "large-node-3", value: Object.freeze({ ...presentation.edges[1].value, amount: 0.62 }) }),
      Object.freeze({ ...presentation.edges[2], id: "bridge-4-2", source: "large-node-4", target: "large-node-2", value: Object.freeze({ ...presentation.edges[2].value, amount: 0.41 }), provenance: Object.freeze({ status: "AVAILABLE", label: labels("Customer") }) }),
    ]),
  });
  const model = graph.buildRelationshipGraphRenderModel(bridge, "large-node-2", "en");
  assert.equal(model.edges.length, 3);
  assert.deepEqual(model.edges.map((edge) => edge.compactValue).sort(), ["0.20", "0.41", "0.62"]);
  assert.deepEqual(model.edges.map((edge) => [edge.source, edge.target]), [
    ["large-node-0", "large-node-2"],
    ["large-node-2", "large-node-3"],
    ["large-node-4", "large-node-2"],
  ]);
});

function largeRelationshipPresentation(size) {
  const nodes = Array.from({ length: size }, (_, index) => Object.freeze({
    id: `large-node-${index}`,
    label: Object.freeze({ zh: `节点 ${index}`, en: `Node ${index}` }),
    type: index === 0 ? "theme" : "company",
    prototype: false,
    capability: "AVAILABLE",
  }));
  const edges = nodes.slice(1).map((node, index) => Object.freeze({
    id: `large-edge-${index}`,
    source: nodes[0].id,
    target: node.id,
    relationship: "supplier",
    value: Object.freeze({ amount: (index + 1) / size, metric: "supply-chain", scale: "coefficient", unit: "0-1", direction: "source-to-target" }),
    provenance: Object.freeze({ status: "AVAILABLE", label: Object.freeze({ zh: "供应链", en: "Supply chain" }) }),
  }));
  return Object.freeze({
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    initialCenterId: nodes[0].id,
    prototype: false,
    capability: "AVAILABLE",
    provenance: Object.freeze({ status: "AVAILABLE", label: Object.freeze({ zh: "可用数据", en: "Available data" }) }),
  });
}

function assertFrameContainment(graph, presentation, dimensions, fromCenterId, toCenterId) {
  const size = graph.relationshipGraphNodeSize(dimensions, presentation.nodes.length);
  for (const sample of [0, 0.1, 0.19, 0.205, 0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1]) {
    const frame = graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, sample, dimensions);
    const rectangles = frame.nodes.map((node) => {
      const position = frame.positions.get(node.id);
      assert.ok(position, `${node.id} must have a position at ${sample}`);
      const rect = {
        id: node.id,
        left: position.x * dimensions.width - size.width / 2,
        right: position.x * dimensions.width + size.width / 2,
        top: position.y * dimensions.height - size.height / 2,
        bottom: position.y * dimensions.height + size.height / 2,
      };
      assert.ok(rect.left >= -0.01 && rect.right <= dimensions.width + 0.01, `${node.id} horizontal clipping at ${sample}`);
      assert.ok(rect.top >= -0.01 && rect.bottom <= dimensions.height + 0.01, `${node.id} vertical clipping at ${sample}`);
      return rect;
    });
    for (let left = 0; left < rectangles.length; left += 1) {
      for (let right = left + 1; right < rectangles.length; right += 1) {
        const a = rectangles[left];
        const b = rectangles[right];
        const clearance = Math.hypot(
          Math.max(0, a.left - b.right, b.left - a.right),
          Math.max(0, a.top - b.bottom, b.top - a.bottom),
        );
        assert.ok(clearance >= 11.99, `${a.id}/${b.id} clearance ${clearance} at ${sample}`);
      }
    }
  }
}

test("DEV-C v2 adaptively contains 13 and 20 node fixtures on desktop and narrow viewports", async () => {
  const graph = await import(relationshipGraphBuildPath);
  for (const count of [13, 20]) {
    const presentation = largeRelationshipPresentation(count);
    const projection = graph.projectRelationshipGraph(presentation, presentation.initialCenterId);
    assert.equal(projection.edges.length, count - 1);
    const render = graph.buildRelationshipGraphRenderModel(presentation, presentation.initialCenterId, "en");
    assert.equal(render.edges.filter((edge) => edge.compactValue !== null).length, count - 1);
    for (const dimensions of [
      Object.freeze({ width: 760, height: 440 }),
      Object.freeze({ width: 390, height: 432 }),
      Object.freeze({ width: 354, height: 432 }),
    ]) {
      for (const target of [presentation.nodes[Math.floor(count / 2)].id, presentation.nodes.at(-1).id]) {
        assertFrameContainment(graph, presentation, dimensions, presentation.initialCenterId, target);
        assertFrameContainment(graph, presentation, dimensions, target, presentation.initialCenterId);
      }
    }
  }
});

test("DEV-C v2 replacement during motion settles and preserves later activation and Back", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const demo = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  const root = graph.createRelationshipGraphState(demo);
  const moving = graph.relationshipGraphReducer(root, { type: "activate", nodeId: "compute-chain", presentation: demo });
  assert.ok(moving.transition);

  const replacement = Object.freeze({
    ...demo,
    nodes: Object.freeze(demo.nodes.filter((node) => node.id !== "compute-chain")),
    edges: Object.freeze(demo.edges.filter((edge) => edge.source !== "compute-chain" && edge.target !== "compute-chain")),
  });
  const replaced = graph.relationshipGraphReducer(moving, { type: "replace", presentation: replacement });
  assert.equal(replaced.transition, null);
  assert.equal(replaced.centerId, replacement.initialCenterId);
  assert.deepEqual(replaced.history, []);

  const activated = graph.relationshipGraphReducer(replaced, { type: "activate", nodeId: "supplier-company", presentation: replacement });
  assert.equal(activated.centerId, "supplier-company");
  assert.deepEqual(activated.history, [replacement.initialCenterId]);
  const restored = graph.relationshipGraphReducer(activated, { type: "back", presentation: replacement });
  assert.equal(restored.centerId, replacement.initialCenterId);
  assert.deepEqual(restored.history, []);
});

test("DEV-C remediation supports a larger real-data-shaped fixture without fixed layout slots", async () => {
  const graph = await import(relationshipGraphBuildPath);
  assert.equal(typeof graph.layoutRelationshipGraph, "function");
  const nodes = Array.from({ length: 11 }, (_, index) => Object.freeze({
    id: `node-${index}`,
    label: Object.freeze({ zh: `节点 ${index}`, en: `Node ${index}` }),
    type: index === 0 ? "theme" : "company",
    prototype: false,
    capability: "AVAILABLE",
  }));
  const edges = nodes.slice(1).map((node, index) => Object.freeze({
    id: `edge-${index}`,
    source: "node-0",
    target: node.id,
    relationship: "supplier",
    value: Object.freeze({ amount: index + 1, metric: "supply-chain", scale: "count", unit: "relationships", direction: "source-to-target" }),
    provenance: Object.freeze({ status: "AVAILABLE", label: Object.freeze({ zh: "供应链", en: "Supply chain" }) }),
  }));
  const presentation = Object.freeze({
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    initialCenterId: "node-0",
    prototype: false,
    capability: "AVAILABLE",
    provenance: Object.freeze({ status: "AVAILABLE", label: Object.freeze({ zh: "真实数据", en: "Available data" }) }),
  });

  const dimensions = Object.freeze({ width: 672, height: 440 });
  const layout = graph.layoutRelationshipGraph(presentation, "node-0", dimensions);
  const nodeSize = graph.relationshipGraphNodeSize(dimensions, nodes.length);
  assert.equal(layout.size, 11);
  for (const node of nodes) {
    const position = layout.get(node.id);
    assert.ok(position, `missing position for ${node.id}`);
    assert.ok(position.x >= 0.08 && position.x <= 0.92);
    assert.ok(position.y >= 0.08 && position.y <= 0.88);
  }
  const rectangles = nodes.map((node) => {
    const position = layout.get(node.id);
    return Object.freeze({
      id: node.id,
      left: position.x * dimensions.width - nodeSize.width / 2,
      right: position.x * dimensions.width + nodeSize.width / 2,
      top: position.y * dimensions.height - nodeSize.height / 2,
      bottom: position.y * dimensions.height + nodeSize.height / 2,
    });
  });
  for (let left = 0; left < rectangles.length; left += 1) {
    for (let right = left + 1; right < rectangles.length; right += 1) {
      const a = rectangles[left];
      const b = rectangles[right];
      const clearance = Math.hypot(
        Math.max(0, a.left - b.right, b.left - a.right),
        Math.max(0, a.top - b.bottom, b.top - a.bottom),
      );
      assert.ok(clearance >= 12, `${a.id}/${b.id} clearance ${clearance}`);
    }
  }
});

test("DEV-C remediation preserves twelve-pixel node clearance in the narrow graph viewport", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const presentation = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  const dimensions = Object.freeze({ width: 354, height: 432 });
  const layout = graph.layoutRelationshipGraph(presentation, presentation.initialCenterId, dimensions);
  const { width: nodeWidth, height: nodeHeight } = graph.relationshipGraphNodeSize(dimensions, presentation.nodes.length);
  const rectangles = presentation.nodes.map((node) => {
    const position = layout.get(node.id);
    return Object.freeze({
      id: node.id,
      left: position.x * dimensions.width - nodeWidth / 2,
      right: position.x * dimensions.width + nodeWidth / 2,
      top: position.y * dimensions.height - nodeHeight / 2,
      bottom: position.y * dimensions.height + nodeHeight / 2,
    });
  });

  for (let left = 0; left < rectangles.length; left += 1) {
    for (let right = left + 1; right < rectangles.length; right += 1) {
      const a = rectangles[left];
      const b = rectangles[right];
      const clearance = Math.hypot(
        Math.max(0, a.left - b.right, b.left - a.right),
        Math.max(0, a.top - b.bottom, b.top - a.bottom),
      );
      assert.ok(clearance >= 12, `${a.id}/${b.id} clearance ${clearance}`);
    }
  }
});

test("DEV-C remediation reconciles replacement state and updates history atomically", async () => {
  const graph = await import(relationshipGraphBuildPath);
  assert.equal(typeof graph.createRelationshipGraphState, "function");
  assert.equal(typeof graph.relationshipGraphReducer, "function");
  assert.equal(typeof graph.reconcileRelationshipGraphState, "function");
  const demo = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  const root = graph.createRelationshipGraphState(demo);
  const selected = graph.relationshipGraphReducer(root, { type: "activate", nodeId: "compute-chain", presentation: demo });
  assert.equal(selected.centerId, "compute-chain");
  assert.deepEqual(selected.history, [demo.initialCenterId]);

  const duplicate = graph.relationshipGraphReducer(selected, { type: "activate", nodeId: "compute-chain", presentation: demo });
  assert.deepEqual(duplicate, selected);
  const restored = graph.relationshipGraphReducer(selected, { type: "back", presentation: demo });
  assert.equal(restored.centerId, demo.initialCenterId);
  assert.deepEqual(restored.history, []);

  const replacement = Object.freeze({ ...demo, nodes: Object.freeze(demo.nodes.filter((node) => node.id !== "compute-chain")) });
  const reconciled = graph.reconcileRelationshipGraphState(replacement, selected);
  assert.equal(reconciled.centerId, replacement.initialCenterId);
  assert.deepEqual(reconciled.history, []);
});

test("DEV-C remediation produces observable intermediate coordinates and immediate reduced motion", async () => {
  const graph = await import(relationshipGraphBuildPath);
  assert.equal(typeof graph.buildRelationshipGraphTransitionFrame, "function");
  assert.equal(typeof graph.resolveRelationshipGraphTransitionProgress, "function");
  const presentation = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  const before = graph.buildRelationshipGraphTransitionFrame(presentation, presentation.initialCenterId, "supplier-company", 0);
  const middle = graph.buildRelationshipGraphTransitionFrame(presentation, presentation.initialCenterId, "supplier-company", 0.5);
  const settled = graph.buildRelationshipGraphTransitionFrame(presentation, presentation.initialCenterId, "supplier-company", 1);
  const id = "supplier-company";
  assert.notDeepEqual(middle.positions.get(id), before.positions.get(id));
  assert.notDeepEqual(middle.positions.get(id), settled.positions.get(id));
  assert.ok(middle.positions.get(id).x < before.positions.get(id).x);
  assert.ok(middle.positions.get(id).x > settled.positions.get(id).x);
  assert.ok(middle.positions.get(id).y < before.positions.get(id).y);
  assert.ok(middle.positions.get(id).y > settled.positions.get(id).y);
  assert.deepEqual(graph.resolveRelationshipGraphTransitionProgress(true, 0.25), 1);
});

test("DEV-C remediation keeps recentering nodes clear enough for attached labels throughout motion", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const presentation = graph.RELATIONSHIP_GRAPH_PRESENTATION;
  const dimensions = Object.freeze({ width: 672, height: 440 });
  const fromCenterId = presentation.initialCenterId;
  const toCenterId = "compute-chain";

  for (let step = 0; step <= 20; step += 1) {
    const progress = step / 20;
    const frame = graph.buildRelationshipGraphTransitionFrame(
      presentation,
      fromCenterId,
      toCenterId,
      progress,
      dimensions,
    );
    const rectangles = frame.nodes.map((node) => {
      const position = frame.positions.get(node.id);
      return Object.freeze({
        id: node.id,
        left: position.x * dimensions.width - 90,
        right: position.x * dimensions.width + 90,
        top: position.y * dimensions.height - 47,
        bottom: position.y * dimensions.height + 47,
      });
    });

    for (let left = 0; left < rectangles.length; left += 1) {
      for (let right = left + 1; right < rectangles.length; right += 1) {
        const a = rectangles[left];
        const b = rectangles[right];
        const clearance = Math.hypot(
          Math.max(0, a.left - b.right, b.left - a.right),
          Math.max(0, a.top - b.bottom, b.top - a.bottom),
        );
        assert.ok(clearance >= 12, `${a.id}/${b.id} clearance ${clearance} at ${progress}`);
      }
    }
  }
});

test("DEV-C v5 plans direction-aware center swaps from graph and viewport bounds", async () => {
  const graph = await import(relationshipGraphBuildPath);
  assert.equal(typeof graph.planRelationshipGraphCenterSwap, "function");
  const presentation = Object.freeze({
    ...graph.RELATIONSHIP_GRAPH_PRESENTATION,
    nodes: Object.freeze(graph.RELATIONSHIP_GRAPH_PRESENTATION.nodes.map((node) => Object.freeze({
      ...node,
      label: Object.freeze({ zh: `${node.label.zh} · 长标签边界`, en: `${node.label.en} · long label boundary` }),
    }))),
  });

  for (const dimensions of [
    Object.freeze({ width: 760, height: 440 }),
    Object.freeze({ width: 672, height: 440 }),
    Object.freeze({ width: 390, height: 432 }),
    Object.freeze({ width: 354, height: 432 }),
  ]) {
    for (const targetId of ["compute-chain", "supplier-company", "application-chain", "related-stock"]) {
      const plan = graph.planRelationshipGraphCenterSwap(
        presentation,
        presentation.initialCenterId,
        targetId,
        dimensions,
      );
      assert.equal(plan.safeSeparation, 12);
      assert.ok(plan.selectedPath.length >= 2);
      assert.ok(plan.formerCenterPath.length >= 2);

      for (const [fromCenterId, toCenterId] of [
        [presentation.initialCenterId, targetId],
        [targetId, presentation.initialCenterId],
      ]) {
        const before = graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, 0, dimensions);
        const middle = graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, 0.5, dimensions);
        const settled = graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, 1, dimensions);
        const movingId = toCenterId;
        const start = before.positions.get(movingId);
        const current = middle.positions.get(movingId);
        const end = settled.positions.get(movingId);
        assert.ok(start && current && end);
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const progress = ((current.x - start.x) * dx + (current.y - start.y) * dy) / (dx * dx + dy * dy);
        assert.ok(progress > 0 && progress < 1, `${fromCenterId}->${toCenterId} must advance toward center`);
        const first = [0.205, 0.25, 0.33, 0.4, 0.5, 0.6]
          .map((sample) => graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, sample, dimensions).positions.get(movingId))
          .find((position) => Math.hypot(position.x - start.x, position.y - start.y) > 0.00001);
        assert.ok(first, `${fromCenterId}->${toCenterId} must produce an observable first movement`);
        const firstDot = (first.x - start.x) * dx + (first.y - start.y) * dy;
        assert.ok(firstDot > 0, `${fromCenterId}->${toCenterId} first movement must follow the actual source-to-destination direction`);

        for (const sample of [0, 0.05, 0.1, 0.19, 0.205, 0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1]) {
          const frame = graph.buildRelationshipGraphTransitionFrame(presentation, fromCenterId, toCenterId, sample, dimensions);
          const nodeSize = graph.relationshipGraphNodeSize(dimensions, presentation.nodes.length);
          const rectangles = frame.nodes.map((node) => {
            const position = frame.positions.get(node.id);
            const rect = {
              id: node.id,
              left: position.x * dimensions.width - nodeSize.width / 2,
              right: position.x * dimensions.width + nodeSize.width / 2,
              top: position.y * dimensions.height - nodeSize.height / 2,
              bottom: position.y * dimensions.height + nodeSize.height / 2,
            };
            assert.ok(rect.left >= -0.01 && rect.right <= dimensions.width + 0.01);
            assert.ok(rect.top >= -0.01 && rect.bottom <= dimensions.height + 0.01);
            return rect;
          });
          for (let left = 0; left < rectangles.length; left += 1) {
            for (let right = left + 1; right < rectangles.length; right += 1) {
              const a = rectangles[left];
              const b = rectangles[right];
              const clearance = Math.hypot(
                Math.max(0, a.left - b.right, b.left - a.right),
                Math.max(0, a.top - b.bottom, b.top - a.bottom),
              );
              assert.ok(clearance >= 11.99, `${fromCenterId}->${toCenterId} ${a.id}/${b.id} ${clearance} at ${sample}`);
            }
          }
        }
      }
    }
  }
});

test("DEV-C v5.1 preserves twelve-pixel clearance for the reviewed seven-node tree at progress 0.19", async () => {
  const graph = await import(relationshipGraphBuildPath);
  const labels = (value) => Object.freeze({ zh: `${value} 长标签`, en: `${value} long label` });
  const nodes = Object.freeze(Array.from({ length: 7 }, (_, index) => Object.freeze({
    id: `n${index}`,
    label: labels(`Node ${index}`),
    type: index === 0 ? "theme" : "company",
    prototype: false,
    capability: "AVAILABLE",
  })));
  const endpoints = Object.freeze([["n0", "n2"], ["n1", "n3"], ["n0", "n1"], ["n0", "n4"], ["n0", "n5"], ["n0", "n6"]]);
  const edges = Object.freeze(endpoints.map(([source, target], index) => Object.freeze({
    id: `e${source}-${target}`,
    source,
    target,
    relationship: "supplier",
    value: Object.freeze({ amount: 0.4 + index * 0.05, metric: "coefficient", scale: "coefficient", unit: "0-1", direction: "source-to-target" }),
    provenance: Object.freeze({ status: "AVAILABLE", label: labels(`Edge ${index + 1}`) }),
  })));
  const presentation = Object.freeze({
    nodes,
    edges,
    initialCenterId: "n0",
    prototype: false,
    capability: "AVAILABLE",
    provenance: Object.freeze({ status: "AVAILABLE", label: labels("Tree") }),
  });
  const dimensions = Object.freeze({ width: 760, height: 440 });
  const frame = graph.buildRelationshipGraphTransitionFrame(presentation, "n0", "n1", 0.19, dimensions);
  const size = graph.relationshipGraphNodeSize(dimensions, nodes.length);
  const rect = (id) => {
    const position = frame.positions.get(id);
    assert.ok(position, `${id} position must exist`);
    return {
      left: position.x * dimensions.width - size.width / 2,
      right: position.x * dimensions.width + size.width / 2,
      top: position.y * dimensions.height - size.height / 2,
      bottom: position.y * dimensions.height + size.height / 2,
    };
  };
  const a = rect("n0");
  const b = rect("n3");
  const clearance = Math.hypot(
    Math.max(0, a.left - b.right, b.left - a.right),
    Math.max(0, a.top - b.bottom, b.top - a.bottom),
  );
  assert.ok(clearance >= 12, `reviewed n0/n3 clearance must be >=12px, got ${clearance}`);
  for (const viewport of [
    Object.freeze({ width: 760, height: 440 }),
    Object.freeze({ width: 672, height: 440 }),
    Object.freeze({ width: 390, height: 432 }),
    Object.freeze({ width: 354, height: 432 }),
  ]) {
    for (const [from, to] of [["n0", "n1"], ["n1", "n0"], ["n0", "n2"], ["n2", "n0"]]) {
      assertFrameContainment(graph, presentation, viewport, from, to);
    }
  }
});

test("DEV-B projects exact mutually exclusive position and behavior summaries in both locales", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const project = (values, locale = "en") => {
    const workspace = a3WorkspaceFixture();
    workspace.theme_context.index_history = workspace.theme_context.index_history.map((point, index) => ({
      ...point,
      value: values[values.length - 1 - index],
    }));
    return projectUnifiedHomePresentation(workspace, a2ThemeRegistry, locale).signal.intelligence.sections;
  };
  const summaries = (sections) => Object.fromEntries(sections.map(({ id, summary }) => [id, summary]));

  const upper = project([...Array.from({ length: 55 }, (_, index) => 10 + index), ...Array(5).fill(100)]);
  const middle = project([...Array.from({ length: 55 }, (_, index) => index), ...Array(5).fill(30)]);
  const lower = project([...Array.from({ length: 55 }, (_, index) => 100 - index), ...Array(5).fill(1)]);
  assert.equal(summaries(upper)["current-position"], "The theme index sits in the upper part of its available-record range.");
  assert.equal(summaries(middle)["current-position"], "The theme index sits in the middle part of its available-record range.");
  assert.equal(summaries(lower)["current-position"], "The theme index sits in the lower part of its available-record range.");

  const strengthening = project([...Array(55).fill(10), ...Array(5).fill(20)]);
  const weakening = project([...Array(55).fill(20), ...Array(5).fill(10)]);
  const steady = project([...Array(40).fill(90), ...Array(20).fill(100)]);
  assert.deepEqual(
    [summaries(strengthening)["market-behavior"], summaries(weakening)["market-behavior"], summaries(steady)["market-behavior"]],
    [
      "The average theme index across the latest 5 available records is above the preceding 15, showing firmer short-window behavior.",
      "The average theme index across the latest 5 available records is below the preceding 15, showing weaker short-window behavior.",
      "The average theme index across the latest 5 and preceding 15 available records is similar, showing steady short-window behavior.",
    ],
  );
  assert.deepEqual(
    [summaries(strengthening)["key-risks"], summaries(weakening)["key-risks"], summaries(steady)["key-risks"]],
    [
      "If short-window behavior weakens and loses the current range position, the observation needs reassessment.",
      "If short-window behavior weakens further, the current range position needs reassessment.",
      "If short-window behavior weakens and loses the current range position, the observation needs reassessment.",
    ],
  );
  for (const sections of [strengthening, weakening, steady]) {
    assert.equal(summaries(sections)["next-validation"], "On the next available record, check whether short-window behavior continues and whether the range position holds.");
  }

  const zhUpper = summaries(project([...Array.from({ length: 55 }, (_, index) => 10 + index), ...Array(5).fill(100)], "zh"));
  const zhMiddle = summaries(project([...Array.from({ length: 55 }, (_, index) => index), ...Array(5).fill(30)], "zh"));
  const zhLower = summaries(project([...Array.from({ length: 55 }, (_, index) => 100 - index), ...Array(5).fill(1)], "zh"));
  assert.deepEqual(
    [zhUpper["current-position"], zhMiddle["current-position"], zhLower["current-position"]],
    ["主题指数位于可用记录区间上部。", "主题指数位于可用记录区间中部。", "主题指数位于可用记录区间下部。"],
  );
  assert.deepEqual(
    [zhUpper["market-behavior"], zhMiddle["market-behavior"], summaries(project([...Array(40).fill(90), ...Array(20).fill(100)], "zh"))["market-behavior"]],
    [
      "最近 5 个可用记录的平均主题指数高于此前 15 个可用记录，短窗口表现增强。",
      "最近 5 个可用记录的平均主题指数低于此前 15 个可用记录，短窗口表现转弱。",
      "最近 5 个与此前 15 个可用记录的平均主题指数接近，短窗口表现平稳。",
    ],
  );
  const zhStrengthening = summaries(project([...Array(55).fill(10), ...Array(5).fill(20)], "zh"));
  const zhWeakening = summaries(project([...Array(55).fill(20), ...Array(5).fill(10)], "zh"));
  const zhSteady = summaries(project([...Array(40).fill(90), ...Array(20).fill(100)], "zh"));
  assertZhNonZeroSlots({ risks: zhStrengthening["key-risks"], validation: zhStrengthening["next-validation"] }, "strengthening");
  assertZhNonZeroSlots({ risks: zhWeakening["key-risks"], validation: zhWeakening["next-validation"] }, "weakening");
  assertZhNonZeroSlots({ risks: zhSteady["key-risks"], validation: zhSteady["next-validation"] }, "steady");
});

test("DEV-B zero-span histories keep behavior while removing every unavailable range-position claim in ZH and EN", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.index_history = workspace.theme_context.index_history.map((point) => ({
    ...point,
    value: 100,
    change_pct: 0,
  }));
  const en = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en").signal.intelligence.sections;
  const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh").signal.intelligence.sections;
  const compact = (sections) => sections.map(({ id, state, summary }) => ({ id, state, summary }));
  assert.deepEqual(compact(en), [
    { id: "current-position", state: "UNAVAILABLE", summary: null },
    { id: "market-behavior", state: "AVAILABLE", summary: "The average theme index across the latest 5 and preceding 15 available records is similar, showing steady short-window behavior." },
    { id: "capital-flow", state: "NOT_CONNECTED", summary: null },
    { id: "news-catalysts", state: "NOT_CONNECTED", summary: null },
    { id: "key-risks", state: "PARTIAL", summary: "A steady short-window reading can change when new observations arrive, so the behavior still needs reassessment." },
    { id: "next-validation", state: "PARTIAL", summary: "On the next available record, check whether short-window behavior remains steady or begins to change." },
  ]);
  assert.deepEqual(compact(zh), [
    { id: "current-position", state: "UNAVAILABLE", summary: null },
    { id: "market-behavior", state: "AVAILABLE", summary: "最近 5 个与此前 15 个可用记录的平均主题指数接近，短窗口表现平稳。" },
    { id: "capital-flow", state: "NOT_CONNECTED", summary: null },
    { id: "news-catalysts", state: "NOT_CONNECTED", summary: null },
    { id: "key-risks", state: "PARTIAL", summary: "短窗口表现平稳，但新增记录可能改变这一观察，仍需持续复核。" },
    { id: "next-validation", state: "PARTIAL", summary: "下一条可用记录重点观察短窗口表现是否维持平稳或开始变化。" },
  ]);
  const enSummaries = en.map(({ summary }) => summary).filter(Boolean).join(" ");
  const zhSummaries = zh.map(({ summary }) => summary).filter(Boolean).join(" ");
  assert.doesNotMatch(enSummaries, /50%|percentile|upper|middle|lower|range position|range holds?|los(?:e|es|ing) (?:the )?range/i);
  assert.doesNotMatch(zhSummaries, /50%|百分位|上部|中部|下部|区间位置|区间.{0,8}(?:保持|失去)|(?:保持|失去).{0,8}区间/);
});

test("DEV-B ignores tempting disconnected capital and news fields across the whole Stage 2 projection", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  Object.assign(workspace.theme_context, {
    capital_flow: "Institutional inflow confirmed",
    fund_flow: 987654321,
    news: "Positive news",
    catalysts: ["Policy catalyst"],
    announcement: "Corporate announcement",
  });
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const disconnected = view.signal.intelligence.sections.slice(2, 4);
  assert.deepEqual(disconnected.map(({ state, statusLabel, summary }) => ({ state, statusLabel, summary })), [
    { state: "NOT_CONNECTED", statusLabel: "Not connected", summary: null },
    { state: "NOT_CONNECTED", statusLabel: "Not connected", summary: null },
  ]);
  assert.doesNotMatch(JSON.stringify(view.signal), /Institutional inflow|987654321|Positive news|Policy catalyst|Corporate announcement/);
});

test("P2 selects at most five distinct valid Opportunity Pulse seeds in backend order without leaking evaluation fields", async () => {
  const { selectOpportunityPulseSeeds } = await import(opportunityPulseBuildPath);
  const input = [
    { rank: 1, code: "000001", name: " Alpha Systems ", final_score: 99, rating: "AAA" },
    { rank: 2, code: "000001", name: "Duplicate", final_score: 98, rating: "AA" },
    { rank: 3, code: "invalid", name: "Invalid code", final_score: 97, rating: "AA" },
    { rank: 4, code: "000002", name: "Beta Networks", final_score: 96, rating: "A" },
    { rank: 5, code: "000003", name: " ", final_score: 95, rating: "A" },
    { rank: 6, code: "000004", name: "Delta Devices", final_score: 94, rating: "B" },
    { rank: 7, code: "000005", name: "Epsilon Vision", final_score: 93, rating: "B" },
    { rank: 8, code: "000006", name: "Must be capped", final_score: 92, rating: "C" },
  ];
  const before = structuredClone(input);

  const seeds = selectOpportunityPulseSeeds(input);

  assert.deepEqual(seeds, [
    { code: "000001", name: "Alpha Systems" },
    { code: "000002", name: "Beta Networks" },
    { code: "000004", name: "Delta Devices" },
    { code: "000005", name: "Epsilon Vision" },
    { code: "000006", name: "Must be capped" },
  ]);
  assert.deepEqual(input, before);
  assert.doesNotMatch(JSON.stringify(seeds), /rank|score|rating|status|recommendation/i);
});

test("A1 projects only exact-date code/theme/finite Opportunity Pulse evidence to canonical locale links", async () => {
  const { projectOpportunityPulseItem } = await import(opportunityPulseBuildPath);
  const seed = { code: "000001", name: "Alpha Systems" };
  const evidence = {
    code: "000001",
    name: "Evidence-owned name",
    theme: "AI",
    priceDate: "2026-08-26",
    changePct: 1.235,
  };
  const context = { theme: "AI", researchDate: "2026-08-26", locale: "zh" };

  assert.deepEqual(projectOpportunityPulseItem(seed, evidence, context), {
    code: "000001",
    name: "Alpha Systems",
    themeLabel: "AI",
    changePct: 1.235,
    href: "/stocks/000001?theme=AI&date=2026-08-26&lang=zh#evidence-summary",
  });
  assert.equal(projectOpportunityPulseItem(seed, { ...evidence, code: "000002" }, context), null);
  assert.equal(projectOpportunityPulseItem(seed, { ...evidence, theme: "Robotics" }, context), null);
  assert.equal(projectOpportunityPulseItem(seed, { ...evidence, priceDate: "2026-08-27" }, context), null);
  assert.equal(projectOpportunityPulseItem(seed, { ...evidence, changePct: Number.NaN }, context), null);
  assert.equal(projectOpportunityPulseItem(seed, { ...evidence, changePct: Number.POSITIVE_INFINITY }, context), null);
  assert.equal(
    projectOpportunityPulseItem(seed, evidence, { ...context, locale: "en" })?.href,
    "/stocks/000001?theme=AI&date=2026-08-26&lang=en#evidence-summary",
  );
});

function opportunityPulseData({
  code,
  name = `Company ${code}`,
  theme = "AI",
  researchDate = "2026-08-26",
  priceDate = researchDate,
  changePct = 0,
  hasPrice = true,
}) {
  return {
    state: "data",
    data: {
      research_date: researchDate,
      selected_company: {
        subject: { code, name, theme },
        price: hasPrice ? { date: priceDate, change_pct: changePct } : null,
      },
    },
    empty: null,
  };
}

test("A1 request identity is value-semantic so an equivalent parent rerender does not start duplicate requests", async () => {
  const { buildOpportunityPulseRequestIdentity } = await import(opportunityPulseBuildPath);
  const first = {
    theme: "AI",
    researchDate: "2026-08-26",
    locale: "zh",
    seeds: [{ code: "000001", name: "Alpha" }, { code: "000002", name: "Beta" }],
  };
  const equivalentRerender = structuredClone(first);

  assert.equal(buildOpportunityPulseRequestIdentity(first), buildOpportunityPulseRequestIdentity(equivalentRerender));
  assert.notEqual(buildOpportunityPulseRequestIdentity(first), buildOpportunityPulseRequestIdentity({ ...first, researchDate: "2026-08-27" }));
  assert.notEqual(buildOpportunityPulseRequestIdentity(first), buildOpportunityPulseRequestIdentity({ ...first, seeds: [{ code: "000001", name: "Renamed" }] }));
});

test("P2 loader fails closed when fewer than three exact subjects survive mixed outcomes", async () => {
  const { loadOpportunityPulseItems } = await import(opportunityPulseBuildPath);
  const requests = [];
  const signal = new AbortController().signal;
  const input = {
    theme: "AI",
    researchDate: "2026-08-26",
    locale: "en",
    seeds: [
      { code: "000001", name: "Alpha" },
      { code: "000002", name: "Beta" },
      { code: "000003", name: "Gamma" },
    ],
  };
  const fetchEvidence = async (request) => {
    requests.push(request);
    if (request.code === "000002") throw new Error("isolated failure");
    return opportunityPulseData({ code: request.code, changePct: request.code === "000001" ? 1.2 : -0.5 });
  };

  const items = await loadOpportunityPulseItems(input, signal, fetchEvidence);

  assert.deepEqual(requests.map(({ theme, date, code, signal: seenSignal }) => ({ theme, date, code, sameSignal: seenSignal === signal })), [
    { theme: "AI", date: "2026-08-26", code: "000001", sameSignal: true },
    { theme: "AI", date: "2026-08-26", code: "000002", sameSignal: true },
    { theme: "AI", date: "2026-08-26", code: "000003", sameSignal: true },
  ]);
  assert.deepEqual(items, []);
});

test("P2 Pulse returns three to five exact configured subjects and distinguishes transport failure", async () => {
  const { loadOpportunityPulseResult } = await import(opportunityPulseBuildPath);
  const request = {
    theme: "AI",
    researchDate: "2026-08-26",
    locale: "zh",
    seeds: Array.from({ length: 6 }, (_, index) => ({
      code: `00000${index + 1}`,
      name: `Company ${index + 1}`,
    })),
  };

  const populated = await loadOpportunityPulseResult(
    request,
    new AbortController().signal,
    async ({ code }) => opportunityPulseData({ code, changePct: Number(code) / 100 }),
  );
  assert.equal(populated.kind, "settled");
  assert.deepEqual(populated.items.map((item) => item.code), ["000001", "000002", "000003", "000004", "000005"]);

  const insufficient = await loadOpportunityPulseResult(
    { ...request, seeds: request.seeds.slice(0, 2) },
    new AbortController().signal,
    async ({ code }) => opportunityPulseData({ code }),
  );
  assert.deepEqual(insufficient, { kind: "settled", items: [] });

  const failed = await loadOpportunityPulseResult(
    { ...request, seeds: request.seeds.slice(0, 3) },
    new AbortController().signal,
    async () => { throw new Error("transport unavailable"); },
  );
  assert.deepEqual(failed, { kind: "error", items: [] });
});

test("A1 loader fails closed for code, theme, research date, price date, non-finite, and missing-price evidence", async () => {
  const { loadOpportunityPulseItems } = await import(opportunityPulseBuildPath);
  const cases = [
    { seed: { code: "000001", name: "Code mismatch" }, response: opportunityPulseData({ code: "999999" }) },
    { seed: { code: "000002", name: "Theme mismatch" }, response: opportunityPulseData({ code: "000002", theme: "Robotics" }) },
    { seed: { code: "000003", name: "Research date mismatch" }, response: opportunityPulseData({ code: "000003", researchDate: "2026-08-25" }) },
    { seed: { code: "000004", name: "Price date mismatch" }, response: opportunityPulseData({ code: "000004", priceDate: "2026-08-25" }) },
    { seed: { code: "000005", name: "Non finite" }, response: opportunityPulseData({ code: "000005", changePct: Number.NaN }) },
    { seed: { code: "000006", name: "Missing price" }, response: opportunityPulseData({ code: "000006", hasPrice: false }) },
  ];

  for (const { seed, response } of cases) {
    const input = { theme: "AI", researchDate: "2026-08-26", locale: "zh", seeds: [seed] };
    assert.deepEqual(await loadOpportunityPulseItems(input, new AbortController().signal, async () => response), []);
  }
});

test("P2 request completion never commits after abort or stale ownership", async () => {
  const { completeOpportunityPulseRequest } = await import(opportunityPulseBuildPath);
  const input = { theme: "AI", researchDate: "2026-08-26", locale: "en", seeds: [{ code: "000001", name: "Alpha" }] };
  const abortedController = new AbortController();
  const committed = [];
  let resolveFetch;
  const delayedFetch = () => new Promise((resolvePromise) => { resolveFetch = resolvePromise; });

  const abortedRun = completeOpportunityPulseRequest(input, abortedController.signal, delayedFetch, () => true, (items) => committed.push(items));
  await Promise.resolve();
  abortedController.abort();
  resolveFetch(opportunityPulseData({ code: "000001", changePct: 1 }));
  await abortedRun;
  await completeOpportunityPulseRequest(input, new AbortController().signal, async () => opportunityPulseData({ code: "000001", changePct: 1 }), () => false, (items) => committed.push(items));

  assert.deepEqual(committed, []);
});

test("P2 Pulse DOM renders three to five allowed facts with explicit configured-scope states", async () => {
  const require = createRequire(import.meta.url);
  const cssSource = resolve("src/components/homepage-jawad/jawad-homepage.module.css");
  const cssBuild = resolve(".test-build/unified-product/components/homepage-jawad/jawad-homepage.module.css");
  copyFileSync(cssSource, cssBuild);
  require.extensions[".css"] = (module) => { module.exports = new Proxy({}, { get: (_, key) => String(key) }); };
  const Module = require("node:module");
  const resolveFilename = Module._resolveFilename;
  Module._resolveFilename = function resolveUnifiedProductAlias(request, parent, isMain, options) {
    const resolvedRequest = request.startsWith("@/")
      ? resolve(".test-build/unified-product", request.slice(2))
      : request;
    return resolveFilename.call(this, resolvedRequest, parent, isMain, options);
  };
  const { OpportunityPulseView } = await import(opportunityPulseComponentBuildPath).finally(() => {
    Module._resolveFilename = resolveFilename;
  });
  const items = Array.from({ length: 5 }, (_, index) => ({
    code: `00000${index + 1}`,
    name: `Company ${index + 1}`,
    themeLabel: "AI",
    changePct: index === 0 ? 1.236 : -0.5,
    href: `/stocks/00000${index + 1}?theme=AI&date=2026-08-26&lang=en#evidence-summary`,
  }));

  const html = renderToStaticMarkup(React.createElement(OpportunityPulseView, { locale: "en", state: { kind: "settled", items } }));

  assert.equal((html.match(/<li/g) ?? []).length, 5);
  assert.match(html, /\+1\.24%/);
  assert.match(html, /-0\.50%/);
  assert.match(html, /Company 1/);
  assert.match(html, />AI</);
  assert.match(html, /\/stocks\/000001\?theme=AI&amp;date=2026-08-26&amp;lang=en#evidence-summary/);
  assert.doesNotMatch(html, /rank|score|rating|status|recommendation|BUY|SELL/i);
  assert.match(html, /Company 5/);
  const pulseSource = read(opportunityPulseComponentPath);
  assert.match(pulseSource, /data-opportunity-pulse-scope/);
  assert.match(pulseSource, /当前配置研究范围|configured research scope/i);
  const loadingHtml = renderToStaticMarkup(React.createElement(OpportunityPulseView, { locale: "zh", state: { kind: "loading" } }));
  const emptyHtml = renderToStaticMarkup(React.createElement(OpportunityPulseView, { locale: "zh", state: { kind: "settled", items: [] } }));
  const errorHtml = renderToStaticMarkup(React.createElement(OpportunityPulseView, { locale: "zh", state: { kind: "error", items: [] } }));
  assert.match(loadingHtml, /role="status"/);
  assert.match(emptyHtml, /当前配置研究范围/);
  assert.match(errorHtml, /role="alert"/);
  assert.doesNotMatch(`${html}${loadingHtml}${emptyHtml}${errorHtml}`, /全市场|实时|live market|full market/i);
});

test("keeps one Canvas/controller and excludes graph navigation, extra scroll systems, and forbidden visual vocabulary", () => {
  const scene = read(scenePath);
  const homepage = read(homepagePath);
  const controller = read(controllerPath);
  const ownedSource = `${scene}\n${homepage}\n${controller}`;

  assert.equal((ownedSource.match(/<Canvas\b/g) ?? []).length, 1);
  assert.equal((homepage.match(/<JawadStageController>/g) ?? []).length, 1);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.equal((controller.match(/scrollTrigger:\s*\{/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /onClick|onPointerDown|<a\b|<Link\b|href=|navigate|router\./i);
  assert.doesNotMatch(ownedSource, /architecture diagram|\bHUD\b|network edge|particle system|particle cloud|fetch\(|axios|useGLTF|https?:\/\//i);
});

test("A3 limits Homepage chart ownership to the bounded Theme Explorer lightweight-charts owner", () => {
  const sourceExtensions = ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"];
  const resolveSource = (specifier, importer) => {
    const base = specifier.startsWith("@/")
      ? resolve("src", specifier.slice(2))
      : specifier.startsWith(".")
        ? resolve(dirname(importer), specifier)
        : null;
    return base === null
      ? null
      : sourceExtensions.map((extension) => `${base}${extension}`).find(existsSync) ?? null;
  };
  const pending = [resolve("src/app/page.tsx")];
  const visited = new Set();
  const forbidden = [];

  while (pending.length > 0) {
    const file = pending.shift();
    if (!file || visited.has(file)) continue;
    visited.add(file);
    const ast = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      let specifier = null;
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        specifier = node.moduleSpecifier.text;
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0])) {
        specifier = node.arguments[0].text;
      }
      if (specifier === "lightweight-charts" || specifier === "recharts") forbidden.push({ file, specifier });
      if (specifier) {
        const dependency = resolveSource(specifier, file);
        if (dependency) pending.push(dependency);
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }

  assert.equal(forbidden.length, 1);
  assert.equal(forbidden[0]?.specifier, "lightweight-charts");
  assert.match(forbidden[0]?.file ?? "", /research-visualizations[\\/]theme-strength-chart\.tsx$/);
  assert.ok(visited.size > 1, "the audit must traverse the real Homepage dependency graph");
});

test("A2 renders an unlabelled brand anchor with frame-driven reversible rotation", () => {
  const scene = read(scenePath);

  assert.doesNotMatch(scene, /RESEARCH_GRAPH_NODES|data-research-graph-node|data-research-graph-label|ResearchGraphNodes/);
  assert.match(scene, /group\.rotation\.set\(/);
  assert.match(scene, /interpolateStageValue\([\s\S]*rotation/);
  assert.doesNotMatch(scene, /useState/);
  const frameBodies = scene.match(/useFrame\([\s\S]*?\n\s*\}\);/g) ?? [];
  assert.equal(frameBodies.some((body) => /\bsetState\(/.test(body)), false);
});

test("A2 damps the sphere toward the authoritative stage pose without adding autonomous rotation", () => {
  const scene = read(scenePath);
  const anchorStart = scene.indexOf("function AnimatedAnchor");
  const worldStart = scene.indexOf("function AnimatedWorld", anchorStart);
  const staticAnchorStart = scene.indexOf("function StaticAnchor", worldStart);

  assert.notEqual(anchorStart, -1);
  assert.notEqual(worldStart, -1);
  assert.notEqual(staticAnchorStart, -1);

  const animatedAnchor = scene.slice(anchorStart, worldStart);
  const animatedWorld = scene.slice(worldStart, staticAnchorStart);
  const targetFrame = animatedWorld.match(/const target:\s*JawadSphereFrame\s*=\s*\{([\s\S]*?)\n\s*\};/);

  assert.doesNotMatch(animatedAnchor, /useFrame|getElapsedTime|\.rotation\.[xy]/);
  assert.match(animatedAnchor, /rotationIntensity=\{0\}/);
  assert.ok(targetFrame, "AnimatedWorld must retain an authoritative stage target frame");
  assert.match(targetFrame[1], /rotation:[\s\S]*interpolateStageValue/);
  assert.doesNotMatch(targetFrame[1], /elapsed/);
  assert.match(animatedWorld, /resolveJawadSphereFrame\(\s*frameRef\.current,\s*target,\s*delta,\s*getJawadStageProgressMode\(\),\s*\)/);
  assert.match(scene, /resolveJawadSphereFrame[\s\S]*getJawadStageProgressMode/);
  assert.match(animatedWorld, /group\.rotation\.set\(\.\.\.frame\.rotation\)/);
  assert.match(animatedWorld, /group\.position\.set\(frame\.position\[0\] \+ frame\.pointer\[0\]/);
});

test("P7 desktop Theme pose keeps the sphere and Theme state visibly present", () => {
  const scene = read(scenePath);
  const focusPose = scene.match(
    /const DESKTOP_STAGE_POSES = \{[\s\S]*?focus: \{ position: \[([^\]]+)\], rotation: \[([^\]]+)\], scale: ([\d.]+), camera: \[([^\]]+)\], lookAt: \[([^\]]+)\] \}/,
  );
  assert.ok(focusPose, "desktop Focus pose must remain a literal audited stage pose");

  const tuple = (source) => source.split(",").map((value) => Number(value.trim()));
  const position = tuple(focusPose[1]);
  const rotation = tuple(focusPose[2]);
  const scale = Number(focusPose[3]);
  const cameraPosition = tuple(focusPose[4]);
  const lookAt = tuple(focusPose[5]);
  const viewport = Object.freeze({ width: 1440, height: 900 });

  const camera = new THREE.PerspectiveCamera(55, viewport.width / viewport.height, 0.1, 100);
  camera.position.set(...cameraPosition);
  camera.lookAt(...lookAt);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const world = new THREE.Group();
  world.position.set(...position);
  world.rotation.set(...rotation);
  world.scale.setScalar(scale);
  world.updateMatrixWorld(true);

  const project = (point) => {
    const projected = point.clone().project(camera);
    return [
      (projected.x * 0.5 + 0.5) * viewport.width,
      (projected.y * -0.5 + 0.5) * viewport.height,
    ];
  };
  const sphereCenter = new THREE.Vector3(...position);
  const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(1.5 * scale);
  const [centerX, centerY] = project(sphereCenter);
  const [sphereLeft] = project(sphereCenter.clone().sub(cameraRight));
  const [sphereRight] = project(sphereCenter.clone().add(cameraRight));
  const projectedRadius = (sphereRight - sphereLeft) / 2;
  const visibleSphereRatio = projectedCircleViewportRatio(centerX, centerY, projectedRadius, viewport);
  assert.ok(visibleSphereRatio >= 0.8, `expected the persistent sphere to remain substantially visible, got ${visibleSphereRatio}`);
  assert.ok(centerX >= 0 && centerX <= viewport.width, `expected sphere center inside the viewport, got x=${centerX}`);
  assert.ok(centerY >= 0 && centerY <= viewport.height, `expected sphere center inside the viewport, got y=${centerY}`);
});

test("P7 mobile Theme pose keeps the sphere and Theme state visibly present", () => {
  const scene = read(scenePath);
  const focusPose = scene.match(
    /const MOBILE_STAGE_POSES = \{[\s\S]*?focus: \{ position: \[([^\]]+)\], rotation: \[([^\]]+)\], scale: ([\d.]+), camera: \[([^\]]+)\], lookAt: \[([^\]]+)\] \}/,
  );
  assert.ok(focusPose, "mobile Focus pose must remain a literal audited stage pose");

  const tuple = (source) => source.split(",").map((value) => Number(value.trim()));
  const position = tuple(focusPose[1]);
  const rotation = tuple(focusPose[2]);
  const scale = Number(focusPose[3]);
  const cameraPosition = tuple(focusPose[4]);
  const lookAt = tuple(focusPose[5]);
  const viewport = Object.freeze({ width: 390, height: 844 });

  const camera = new THREE.PerspectiveCamera(55, viewport.width / viewport.height, 0.1, 100);
  camera.position.set(...cameraPosition);
  camera.lookAt(...lookAt);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const world = new THREE.Group();
  world.position.set(...position);
  world.rotation.set(...rotation);
  world.scale.setScalar(scale);
  world.updateMatrixWorld(true);

  const project = (point) => {
    const projected = point.clone().project(camera);
    return [
      (projected.x * 0.5 + 0.5) * viewport.width,
      (projected.y * -0.5 + 0.5) * viewport.height,
    ];
  };
  const sphereCenter = new THREE.Vector3(...position);
  const radius = 1.5 * scale;
  const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(radius);
  const [sphereLeft] = project(sphereCenter.clone().sub(cameraRight));
  const [sphereRight] = project(sphereCenter.clone().add(cameraRight));
  const [centerX, centerY] = project(sphereCenter);
  const projectedRadius = (sphereRight - sphereLeft) / 2;
  const visibleSphereRatio = projectedCircleViewportRatio(centerX, centerY, projectedRadius, viewport);
  assert.ok(visibleSphereRatio >= 0.8, `expected the persistent sphere to remain substantially visible, got ${visibleSphereRatio}`);
  assert.ok(centerX >= 0 && centerX <= viewport.width, `expected sphere center inside the viewport, got x=${centerX}`);
  assert.ok(centerY >= 0 && centerY <= viewport.height, `expected sphere center inside the viewport, got y=${centerY}`);
});

test("A2 keeps only the sphere inside the animated anchor transform hierarchy", () => {
  const scene = read(scenePath);

  assert.match(
    scene,
    /function AnimatedAnchor[\s\S]*?<Float[\s\S]*?<group>[\s\S]*?<OrganicSphere\s*\/>[\s\S]*?<\/group>[\s\S]*?<\/Float>/,
  );
  assert.match(scene, /function OrganicSphere\(\)[\s\S]*?<Icosahedron args=\{\[1\.5, 6\]\}[\s\S]*?<MeshDistortMaterial[\s\S]*?distort=\{0\.38\}[\s\S]*?speed=\{0\}/);
  assert.equal((scene.match(/function OrganicSphere\(/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /ResearchGraphNodes|research-graph-nodes|<Html\b/);
});

test("uses the authoritative stage pose for the motion-free unlabelled scene", () => {
  const scene = read(scenePath);

  assert.match(scene, /function ReducedMotionWorld[\s\S]*?useSyncExternalStore\(\s*subscribeToJawadStageProgress,\s*getJawadActiveStageSnapshot/);
  const animatedWorld = scene.slice(scene.indexOf("function AnimatedWorld"), scene.indexOf("function StaticAnchor"));
  assert.match(animatedWorld, /getJawadStageProgress\(\)/);
  assert.doesNotMatch(animatedWorld, /useSyncExternalStore/);
  assert.match(scene, /stageProgress === 0[\s\S]*?"hero"[\s\S]*?stageProgress === 1[\s\S]*?"focus"[\s\S]*?"evidence"/);
  assert.doesNotMatch(scene, /fixedNodeId|ResearchGraphNodes|data-research-graph-label/);
});

test("uses one mobile authority for world poses after retiring sphere labels", () => {
  const scene = read(scenePath);

  assert.doesNotMatch(scene, /MOBILE_LABEL_BREAKPOINT|size\.width <=/);
  assert.match(scene, /const mobile = useMobileWorld\(\)/);
  assert.match(scene, /const poses = mobile \? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES/);
  assert.doesNotMatch(scene, /calculatePosition|ResearchGraphNodes|research-graph-nodes/);
});

test("A2 carries no stale sphere-label visual cache", () => {
  const scene = read(scenePath);

  assert.doesNotMatch(scene, /lastActiveNodeId|activeNodeId|markerMaterials|haloMaterials|nodeScales|labels\.current/);
});

test("A2 retires the graph semantics source and label-only styling", () => {
  const styles = read(stylesPath);

  assert.equal(existsSync("src/components/homepage-jawad/research-graph-nodes.ts"), false);
  assert.doesNotMatch(styles, /researchGraphNode|researchGraphLabel|data-research-graph-label/);
});

test("A2 projects exact workspace and registry inputs into an immutable primary presentation", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a2WorkspaceFixture();
  const before = structuredClone(workspace);
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.overview.researchDate, "2026-08-26");
  assert.equal(view.overview.researchState.value, "CONSTRAINED");
  assert.equal(view.overview.marketState.value, "GREEN");
  assert.equal(view.overview.topObservedTheme.label, "AI infrastructure");
  assert.match(view.overview.dynamicUniverse, /changes with each snapshot/i);
  assert.deepEqual(view.overview.ctas, [
    { label: "View today's research" },
    { label: "Browse research subjects", href: "#research-subjects" },
  ]);
  assert.equal(Object.isFrozen(view), true);
  assert.deepEqual(workspace, before);
  assert.deepEqual(a2ThemeRegistry.map((theme) => theme.name), ["AI", "medical", "robotics", "semiconductor"]);

  const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
  assert.deepEqual([zh.overview.copy.contextLabel, zh.themeCopy.kicker], ["当前研究背景", "主题观察"]);
  assert.equal(Object.hasOwn(zh.signal.copy, "kicker"), false);
});

test("A2 keeps Hot Themes bounded and marks registry-only themes as limited", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const view = projectUnifiedHomePresentation(a2WorkspaceFixture(), a2ThemeRegistry, "en");

  assert.equal(view.themes.length, 3);
  assert.deepEqual(view.themes.map(({ id, state }) => [id, state]), [
    ["AI", "CONSTRAINED"],
    ["medical", "LIMITED"],
    ["robotics", "LIMITED"],
  ]);
  assert.match(view.themes[1].stateDetail, /exact-date research state is not loaded/i);
  assert.equal(
    view.themes[0].reason,
    "Exact-date research is Constrained; observed theme context includes AI infrastructure.",
  );
  assert.equal(
    view.themes[1].reason,
    "State information is limited; exact-date research has not been loaded for this theme.",
  );
  assert.equal("score" in view.themes[0], false);
  assert.equal("rank" in view.themes[0], false);
  assert.equal("coverage" in view.themes[0], false);
});

test("A2 exposes one exact 60-point theme path and exact market-state context", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a2WorkspaceFixture();
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.signal.history.length, 60);
  assert.deepEqual(view.signal.history[0], workspace.theme_context.index_history.at(-1));
  assert.deepEqual(view.signal.history.at(-1), workspace.theme_context.index_history[0]);
  assert.notStrictEqual(view.signal.history[0], workspace.theme_context.index_history.at(-1));
  assert.equal(view.signal.history.at(-1).date, workspace.research_date);
  assert.equal(view.signal.history.every((point, index, points) => index === 0 || points[index - 1].date < point.date), true);
  assert.deepEqual(view.signal.marketState, { value: "GREEN", label: "Green", date: "2026-08-26" });

  workspace.theme_context.index_history = workspace.theme_context.index_history.slice(0, 59);
  workspace.market_context.availability = "UNAVAILABLE";
  const limited = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  assert.deepEqual(limited.signal.history, []);
  assert.equal(limited.signal.marketState, null);
  assert.equal(limited.signal.state, "LIMITED");
  assert.equal(limited.signal.stateLabel, "State information is limited");
  assert.equal(limited.signal.latestValue, null);
  assert.equal(limited.signal.latestChangePct, null);
});

test("Task 2 keeps the approved overview projection inside the existing three-stage Jawad owner", () => {
  const homepage = read(homepagePath);
  const overviewStart = homepage.indexOf('data-workspace-stage="overview"');
  const overviewEnd = homepage.indexOf("</section>", overviewStart);
  const overviewStage = homepage.slice(overviewStart, overviewEnd);

  assert.ok(overviewStart >= 0 && overviewEnd > overviewStart);
  assert.equal((overviewStage.match(/<MarketOverviewStage\b/g) ?? []).length, 0);
  assert.equal((overviewStage.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((overviewStage.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(overviewStage, /<HotThemesStage\b|<MarketSignalStage\b|<CandidatesStage\b/);
  assert.equal((homepage.match(/import \{ HotThemesStage \}/g) ?? []).length, 0);
  assert.equal((homepage.match(/import \{ MarketSignalStage \}/g) ?? []).length, 1);
  assert.equal((homepage.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.deepEqual(
    [...homepage.matchAll(/data-workspace-stage="([^"]+)"/g)].map((match) => match[1]),
    ["overview", "happening", "explore"],
  );
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((homepage.match(/<JawadScene\b/g) ?? []).length, 1);
  assert.match(overviewStage, /data-product-proposition/);
  assert.match(overviewStage, /data-jawad-hero-search/);
  assert.doesNotMatch(overviewStage, /candidateHref|todayJudgment|limitation|coverage|score|rank/i);
});

test("P3 projection keeps real bounded data and non-directional reader language", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const presentation = read("src/lib/research-dashboard/unified-home-presentation.ts");
  const components = [
    read("src/components/homepage-jawad/hot-themes-stage.tsx"),
    read("src/components/homepage-jawad/market-signal-stage.tsx"),
    read("src/components/homepage-jawad/candidates-stage.tsx"),
  ].join("\n");
  const userFacingStrings = [...presentation.matchAll(/(?:"([^"\n]+)"|'([^'\n]+)')/g)]
    .map((match) => match[1] ?? match[2])
    .join("\n");

  assert.equal(view.themes.length, 3);
  assert.equal(view.signal.history.length, 60);
  assert.equal(view.candidates.featured.code, workspace.ranking.items[0].code);
  assert.deepEqual(
    view.candidates.supporting.map((item) => item.code),
    workspace.ranking.items.slice(1, 3).map((item) => item.code),
  );
  assert.equal(view.themeCopy.title, "Current areas of attention");
  assert.equal(Object.hasOwn(view.signal.copy, "title"), false);
  assert.equal(view.candidates.copy.title, "Current research subjects");
  assert.equal(view.candidates.copy.whyLabel, "Why continue");

  const readerSurface = `${JSON.stringify(view)}\n${components}\n${userFacingStrings}`;
  assert.doesNotMatch(
    readerSurface,
    /\bBUY\b|\bSELL\b|bullish|bearish|偏多|偏空|支持增强|风险升温|confidence\s*%|fundamentals/i,
  );
  assert.deepEqual(view.signal.intelligence.sections.slice(2, 4).map(({ summary }) => summary), [null, null]);
  assert.doesNotMatch(userFacingStrings, /persisted|pipeline|provenance|availability|backend order|coverage|source identifiers?/i);
});

test("P3 degraded signal and unrelated themes stay explicit and fail closed", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.index_history = workspace.theme_context.index_history.slice(0, 59);
  workspace.market_context.availability = "UNAVAILABLE";
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const zhView = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");

  assert.deepEqual(view.signal.history, []);
  assert.equal(view.signal.marketState, null);
  assert.equal(view.signal.state, "LIMITED");
  assert.equal(view.signal.stateLabel, "State information is limited");
  assert.equal(view.overview.todayJudgment, "Artificial Intelligence does not have 60 available theme-strength observations.");
  assert.equal(zhView.overview.todayJudgment, "Artificial Intelligence暂无 60 个可用的主题强度历史点。");
  assert.doesNotMatch(
    [view.overview.todayJudgment, zhView.overview.todayJudgment].join("\n"),
    /60\s*日|60-day|exactly 60 days/i,
  );
  assert.equal(Object.hasOwn(view.signal, "interpretation"), false);
  assert.equal(Object.hasOwn(view.signal, "indicators"), false);
  assert.deepEqual(view.signal.intelligence.sections.map(({ state }) => state), [
    "UNAVAILABLE", "UNAVAILABLE", "NOT_CONNECTED", "NOT_CONNECTED", "UNAVAILABLE", "UNAVAILABLE",
  ]);
  assert.doesNotMatch(
    view.overview.todayJudgment,
    /stable|flat|risen|declined|improving|softened/i,
  );
  assert.doesNotMatch(
    zhView.overview.todayJudgment,
    /平稳|抬升|回落|改善/,
  );
  assert.match(signal, /signal\.history\.length === 60[\s\S]*ThemeExplorerChart[\s\S]*signal\.stateLabel/);
  assert.doesNotMatch(JSON.stringify(view.signal), /direction|bullish|bearish|buy|sell/i);
  assert.deepEqual(
    view.themes.slice(1).map(({ state, stateLabel, reason }) => ({ state, stateLabel, reason })),
    ["medical", "robotics"].map(() => ({
      state: "LIMITED",
      stateLabel: "State information is limited",
      reason: "State information is limited; exact-date research has not been loaded for this theme.",
    })),
  );
  assert.equal(view.themes.slice(1).some((theme) => /Constrained|AI infrastructure/.test(theme.reason)), false);

  const mismatchedContext = a3WorkspaceFixture();
  mismatchedContext.theme_context.date = "2026-08-25";
  const mismatched = projectUnifiedHomePresentation(mismatchedContext, a2ThemeRegistry, "en");
  assert.deepEqual(mismatched.signal.history, []);
  assert.equal(mismatched.signal.state, "LIMITED");
  assert.equal(mismatched.themes[0].reason, "Exact-date research is Constrained.");
  assert.doesNotMatch(mismatched.themes[0].reason, /AI infrastructure/);
});

test("A3 normalizes the provider DESC history to ASC and fails closed at the single data-truth boundary", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const source = structuredClone(workspace.theme_context.index_history);
  const projected = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(source[0].date, workspace.research_date);
  assert.equal(source.every((point, index, points) => index === 0 || points[index - 1].date > point.date), true);
  assert.deepEqual(projected.signal.history, source.toReversed());
  assert.deepEqual(workspace.theme_context.index_history, source);

  const shuffled = a3WorkspaceFixture();
  [shuffled.theme_context.index_history[10], shuffled.theme_context.index_history[40]] = [
    shuffled.theme_context.index_history[40],
    shuffled.theme_context.index_history[10],
  ];
  const normalized = projectUnifiedHomePresentation(shuffled, a2ThemeRegistry, "en");
  assert.equal(normalized.signal.history.every((point, index, points) => index === 0 || points[index - 1].date < point.date), true);
  assert.equal(normalized.signal.history.at(-1).date, shuffled.research_date);

  const invalidCases = [
    (candidate) => { candidate.theme_context.index_history[10].date = candidate.theme_context.index_history[11].date; },
    (candidate) => { candidate.theme_context.index_history[10].date = "2026-02-30"; },
    (candidate) => { candidate.theme_context.index_history[0].date = "2026-08-25"; },
    (candidate) => { candidate.theme_context.date = "2026-08-25"; },
  ];
  for (const mutate of invalidCases) {
    const candidate = a3WorkspaceFixture();
    mutate(candidate);
    const limited = projectUnifiedHomePresentation(candidate, a2ThemeRegistry, "en");
    assert.deepEqual(limited.signal.history, []);
    assert.equal(limited.signal.state, "LIMITED");
  }
});

test("A3 projects the valid Theme Context and supporting chart label through the existing homepage locale", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
  const en = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const stage = read("src/components/homepage-jawad/market-signal-stage.tsx");

  assert.equal(zh.signal.themeLabel, "人工智能（AI）");
  assert.equal(zh.signal.intelligence.title, "主题背景");
  assert.equal(zh.signal.copy.chartLabel, "人工智能（AI）主题指数 · 60 个可用记录");
  assert.equal(zh.signal.locale, "zh");
  assert.equal(en.signal.themeLabel, "Artificial Intelligence (AI)");
  assert.equal(en.signal.intelligence.title, "Theme Context");
  assert.equal(en.signal.copy.chartLabel, "Artificial Intelligence (AI) theme index · 60 available records");
  assert.equal(en.signal.locale, "en");
  assert.equal(Object.hasOwn(zh.signal, "usableThemes"), false);
  assert.equal(Object.hasOwn(en.signal, "usableThemes"), false);
  assert.equal(Object.hasOwn(zh.signal, "subjects"), false);
  assert.match(stage, /signal\.intelligence\.title/);
  assert.match(stage, /signal\.copy\.chartLabel/);
  assert.match(stage, /locale=\{signal\.locale\}/);
  assert.doesNotMatch(stage, /\{signal\.themeName\} 主题强度 · 60 日/);
});

test("DEV-C keeps exact usable theme history while retiring the Stage 3 discovery projection", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);

  const invalidHistory = a3WorkspaceFixture();
  invalidHistory.theme_context.index_history = invalidHistory.theme_context.index_history.slice(0, 59);
  const noUsableTheme = projectUnifiedHomePresentation(invalidHistory, a2ThemeRegistry, "zh");
  assert.deepEqual(noUsableTheme.signal.history, []);
  assert.equal(Object.hasOwn(noUsableTheme.signal, "usableThemes"), false);
  assert.equal(Object.hasOwn(noUsableTheme.signal, "subjects"), false);

  assert.equal(Object.hasOwn(noUsableTheme, "discovery"), false);
  assert.equal(Object.hasOwn(noUsableTheme.signal, "subjects"), false);
});

test("Task 1 rejects non-finite values in an otherwise exact 60-point history", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.index_history[10].value = Number.NaN;
  workspace.theme_context.index_history[11].change_pct = Number.POSITIVE_INFINITY;
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.deepEqual(view.signal.history, []);
  assert.equal(view.signal.state, "LIMITED");
  assert.equal(view.overview.todayJudgment, "Artificial Intelligence does not have 60 available theme-strength observations.");
  assert.equal(Object.hasOwn(view.signal, "interpretation"), false);
  assert.equal(Object.hasOwn(view.signal, "indicators"), false);
  assert.doesNotMatch(
    view.overview.todayJudgment,
    /stable|flat|risen|declined|improving|softened/i,
  );
});

test("Task 1 preserves valid FLAT overview semantics without inventing a range position", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.index_history = workspace.theme_context.index_history.map((point, index) => ({
    ...point,
    value: 100,
    change_pct: index === 0 ? null : 0,
  }));
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.signal.history.length, 60);
  assert.equal(view.signal.state, "OBSERVED");
  assert.equal(view.overview.todayJudgment, "Artificial Intelligence theme strength is stable while the system waits for a clearer change.");
  assert.deepEqual(view.signal.intelligence.sections.slice(0, 2).map(({ state, summary }) => ({ state, summary })), [
    { state: "UNAVAILABLE", summary: null },
    { state: "AVAILABLE", summary: "The average theme index across the latest 5 and preceding 15 available records is similar, showing steady short-window behavior." },
  ]);
  assert.equal(Object.hasOwn(view.signal, "interpretation"), false);
  assert.equal(Object.hasOwn(view.signal, "indicators"), false);
});

test("P3 signal projection keeps source dates independent while Stage 2 omits the old footer", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.date = "2026-08-26";
  workspace.market_context.date = "2026-08-25";
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");

  assert.equal(view.signal.date, "2026-08-26");
  assert.equal(view.signal.marketState?.date, "2026-08-25");
  assert.equal(view.signal.marketState?.label, "Green");
  assert.notEqual(view.signal.date, view.signal.marketState?.date);
  assert.equal(Object.hasOwn(view.signal.copy, "historyDateLabel"), false);
  assert.equal(Object.hasOwn(view.signal.copy, "marketStateDateLabel"), false);
  assert.match(signal, /const hasHistory = signal\.history\.length === 60/);
  assert.equal((signal.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-indicator/g) ?? []).length, 0);
  assert.equal((signal.match(/data-ai-section/g) ?? []).length, 0);
  assert.match(signal, /signal\.intelligence\.sections\.map/);
  assert.doesNotMatch(signal, /signal\.copy\.(?:historyDateLabel|marketStateDateLabel)|signal\.(?:date|marketState)/);
  assert.doesNotMatch(signal, /marketSignalFooter/);
});

test("P3 signal never fabricates Stage 2 visuals when exact theme history is absent", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context = null;
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");

  assert.equal(view.signal.state, "LIMITED");
  assert.deepEqual(view.signal.history, []);
  assert.equal(view.signal.date, null);
  assert.equal(view.signal.marketState?.date, "2026-08-26");
  assert.equal(view.signal.marketState?.label, "Green");
  assert.deepEqual(view.signal.intelligence.sections.map(({ state }) => state), [
    "UNAVAILABLE", "UNAVAILABLE", "NOT_CONNECTED", "NOT_CONNECTED", "UNAVAILABLE", "UNAVAILABLE",
  ]);
  assert.match(signal, /const hasHistory = signal\.history\.length === 60/);
  assert.match(signal, /\{hasHistory \? \([\s\S]*<ThemeExplorerChart[\s\S]*:\s*\([\s\S]*signal\.stateLabel/);
  assert.match(signal, /data-theme-context-intelligence/);
  assert.match(signal, /section\.summary \? \([\s\S]*<dd>\{section\.summary\}<\/dd>/);
});

test("P3 overview excludes observed theme context from another research date", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.theme_context.date = "2026-08-25";
  workspace.market_context.date = "2026-08-24";
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.overview.researchDate, "2026-08-26");
  assert.equal(view.overview.topObservedTheme, null);
  assert.equal(view.overview.items.some((item) => item.kind === "OBSERVED_THEME"), false);
  assert.deepEqual(view.signal.history, []);
  assert.equal(view.signal.date, null);
  assert.equal(view.signal.state, "LIMITED");
  assert.equal(Object.hasOwn(view.signal.copy, "historyDateLabel"), false);
  assert.equal(view.signal.marketState?.date, "2026-08-24");
  assert.equal(Object.hasOwn(view.signal.copy, "marketStateDateLabel"), false);
});

test("P3 supporting candidate accessible names contain the localized visible action", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const en = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
  const candidates = read("src/components/homepage-jawad/candidates-stage.tsx");

  assert.equal(`${en.candidates.copy.candidateActionLabel}: ${en.candidates.supporting[0].name}`, "View research subject: Beta Networks");
  assert.equal(`${zh.candidates.copy.candidateActionLabel}: ${zh.candidates.supporting[0].name}`, "查看研究对象: Beta Networks");
  assert.match(candidates, /aria-label=\{`\$\{presentation\.copy\.candidateActionLabel\}: \$\{candidate\.name\}`\}/);
  assert.doesNotMatch(candidates, /aria-label=\{candidate\.name\}/);
});

test("P3 native exploration and responsive surfaces preserve P2 search and mobile completion", () => {
  const homepage = read(homepagePath);
  const candidates = read("src/components/homepage-jawad/candidates-stage.tsx");
  const styles = read(stylesPath);
  const mobileStart = styles.indexOf("@media (max-width: 47.99rem)");
  const nextMedia = styles.indexOf("@media", mobileStart + 1);
  const mobile = styles.slice(mobileStart, nextMedia);

  assert.match(homepage, /<ConfiguredResearchSearch/);
  assert.match(candidates, /presentation\.supporting\.slice\(0, 2\)/);
  assert.match(candidates, /<Link href=\{featured\.href\}/);
  assert.match(candidates, /<Link href=\{candidate\.href\}/);
  assert.match(candidates, /<Link href=\{presentation\.fullResearchHref\}/);
  assert.match(styles, /\.root\s*\{[^}]*overflow-x:\s*clip/);
  assert.match(mobile, /\.a2MarketComposition\s*\{[^}]*position:\s*relative/);
  const openMarketOwner = mobile.match(
    /\.a2MarketComposition:has\(\.configuredSearchPanel:not\(\[hidden\]\)\)\s*\{([^}]*)\}/,
  );
  assert.ok(openMarketOwner, "P3 context must not cover the open P2 search popup");
  const openMarketLayer = openMarketOwner[1].match(/z-index:\s*(-?\d+)/);
  assert.ok(openMarketLayer && Number(openMarketLayer[1]) > 0);
  const mobileContext = mobile.match(/\.a2ContextComposition\s*\{([^}]*)\}/);
  assert.ok(mobileContext);
  assert.match(mobileContext[1], /grid-template-columns:\s*1fr/);
  assert.match(mobileContext[1], /min-width:\s*0/);
  assert.match(mobile, /\.hotThemesSurface\s*\{[^}]*min-width:\s*0/);
  assert.doesNotMatch(mobile, /\.marketSignalSurface\b/);
  assert.match(styles, /\.exploreComposition\s*\{[\s\S]*?grid-template-areas:[\s\S]*?"focus other"[\s\S]*?"actions actions"/);
  assert.match(styles, /\.currentFocusSurface\s*\{[^}]*border-left:\s*1px solid rgba\(46, 230, 214, 0\.5\)/);
  assert.doesNotMatch(styles.match(/\.currentFocusSurface\s*\{([^}]*)\}/)?.[1] ?? "", /background:|box-shadow:/);
  assert.match(styles, /\.researchObjectRow\s*\{[^}]*border-top:\s*1px solid rgba\(255, 255, 255, 0\.09\)/);
  assert.match(styles, /\.researchObjectLink,[\s\S]*\.viewAllResearchLink\s*\{[^}]*min-height:\s*44px/);
  assert.match(mobile, /\.exploreComposition\s*\{[\s\S]*?"focus"[\s\S]*?"other"[\s\S]*?"actions"[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(mobile, /\.researchObjectRow\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  const chart = read("src/components/homepage-jawad/theme-explorer-chart.tsx");
  const sharedChart = read("src/components/research-visualizations/theme-strength-chart.tsx");
  assert.match(chart, /<ThemeStrengthChart[\s\S]*active=\{activeStage >= 1\}/);
  assert.match(sharedChart, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(sharedChart, /if \(reducedMotion\)[\s\S]*clipPath = "none"[\s\S]*opacity = "1"/);
});

test("A2 keeps primary surfaces natural-language, claim-safe, mobile, and motion-safe", () => {
  const componentPaths = [
    "src/components/homepage-jawad/market-overview-stage.tsx",
    "src/components/homepage-jawad/hot-themes-stage.tsx",
    "src/components/homepage-jawad/market-signal-stage.tsx",
    "src/components/homepage-jawad/theme-context-visual.tsx",
  ];
  const components = componentPaths.map(read).join("\n");
  const presentation = read("src/lib/research-dashboard/unified-home-presentation.ts");
  const styles = read(stylesPath);
  const userFacingStrings = [...presentation.matchAll(/(?:"([^"\n]+)"|'([^'\n]+)')/g)]
    .map((match) => match[1] ?? match[2])
    .join("\n");

  assert.doesNotMatch(components, /\bscore\b|coverage|ranking|audit|provenance|availability|source[_ -]?id/i);
  assert.doesNotMatch(userFacingStrings, /institutional flow|资金流入|资金流出|news found|sentiment|fundamentals|analyst rating|confidence\s*%|whole-market breadth|live scanning|real[- ]?time/i);
  assert.match(styles, /\.a2MarketComposition\s*\{/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)[\s\S]*\.a2MarketComposition/);
  assert.doesNotMatch(styles, /\.themeContextPath|jawad-theme-path-reveal/);
  assert.match(components, /ThemeExplorerChart/);
});

test("A2 homepage-v2 remains only the typed projection seam", () => {
  const integration = read("src/components/research-dashboard/homepage-v2.tsx");

  assert.match(integration, /import \{ projectUnifiedHomePresentation \} from "@\/lib\/research-dashboard\/unified-home-presentation"/);
  assert.equal((integration.match(/projectUnifiedHomePresentation\(/g) ?? []).length, 1);
  assert.match(integration, /unifiedPresentation=\{unifiedPresentation\}/);
  assert.doesNotMatch(integration, /MarketOverviewStage|HotThemesStage|MarketSignalStage|ThemeContextVisual/);
  assert.doesNotMatch(integration, /fetch\(|axios|useEffect|<svg|<canvas/);
});

test("A2 native signal anchor is position-only so reverse scrolling restores ordinary content", () => {
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");
  const styles = read(stylesPath);
  const controller = read(controllerPath);

  assert.match(signal, /id="market-signal-context"[^>]*tabIndex=\{-1\}/);
  assert.doesNotMatch(signal, /onClick|onFocus|useEffect|setTimeout|scrollIntoView/);
  assert.doesNotMatch(styles, /\.marketSignalSurface|\.marketSignalFooter|\.marketSignalLimited|\.marketSignalTheme/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.equal((controller.match(/scrollTrigger:\s*\{/g) ?? []).length, 1);
});

test("DEV-B keeps the accepted Stage 2 owner and removes every retired shadow selector", () => {
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");
  const styles = read(stylesPath);
  assert.match(signal, /id="theme-strength"[^>]*className=\{styles\.themeStrengthRegion\}/);
  assert.match(signal, /data-theme-context-intelligence/);
  assert.doesNotMatch(signal, /marketSignalSurface|marketSignalFooter|marketSignalLimited|marketSignalTheme/);
  assert.doesNotMatch(styles, /\.marketSignalSurface|\.marketSignalFooter|\.marketSignalLimited|\.marketSignalTheme/);
});

test("A2 mobile Reduced Motion retains final surfaces without retired graph-label overrides", () => {
  const styles = read(stylesPath);
  const reducedMobile = styles.match(/@media \(max-width: 47\.99rem\) and \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(reducedMobile, "mobile Reduced Motion must own a specifically scoped override");
  assert.match(reducedMobile[1], /\.focusSurface/);
  assert.match(reducedMobile[1], /\.evidenceSurface/);
  assert.doesNotMatch(reducedMobile[1], /researchGraphNode|researchGraphLabel|data-research-graph-label/);
});

test("A2 desktop surfaces occupy distinct upper and lower vertical bands", () => {
  const styles = read(stylesPath);
  const desktopBand = styles.match(/@media \(min-width: 48rem\)\s*\{([\s\S]*?)\n\}/);

  assert.ok(desktopBand, "A2 must own an explicit desktop-only alignment rule");
  assert.match(desktopBand[1], /\.marketOverviewSurface\s*\{[\s\S]*align-self:\s*start/);
  assert.match(styles, /\.a2ContextComposition\s*\{[\s\S]*position:\s*absolute[\s\S]*bottom:\s*-[\d.]+rem/);
  assert.doesNotMatch(desktopBand[1], /(?:top|margin-top):\s*-?\d+px/);

  const mobileBand = styles.match(/@media \(max-width: 47\.99rem\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(mobileBand);
  assert.doesNotMatch(mobileBand[1], /\.marketOverviewSurface\s*\{[\s\S]*align-self:\s*start/);
});

test("A2 primary universe language and Hot Themes never turn snapshot counts into product boundaries", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const view = projectUnifiedHomePresentation(a2WorkspaceFixture(), a2ThemeRegistry, "en");
  const zh = projectUnifiedHomePresentation(a2WorkspaceFixture(), a2ThemeRegistry, "zh");
  const themes = read("src/components/homepage-jawad/hot-themes-stage.tsx");

  assert.match(view.overview.dynamicUniverse, /research (?:universe|scope).*(?:forms|changes).*snapshot/i);
  assert.doesNotMatch(view.overview.dynamicUniverse, /\d|configured?|configuration|loaded/i);
  assert.doesNotMatch(zh.overview.dynamicUniverse, /\d|配置|载入|加载/);
  assert.equal("observedSubjects" in view.themes[0], false);
  assert.doesNotMatch(themes, /observedSubjects|stock_count|universe_size|configured?|configuration|coverage/i);
});

test("P6 copy identifies the market research system and keeps current-focus navigation snapshot-safe", async () => {
  const { getHomepageCopy } = await import(homepageLocaleBuildPath);
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const en = projectUnifiedHomePresentation(a2WorkspaceFixture(), a2ThemeRegistry, "en");
  const zh = projectUnifiedHomePresentation(a2WorkspaceFixture(), a2ThemeRegistry, "zh");
  const zhCopy = getHomepageCopy("zh");
  const enCopy = getHomepageCopy("en");

  assert.equal(
    zhCopy.product.proposition,
    "从市场变化中，找到值得继续研究的机会与风险。",
  );
  assert.equal(enCopy.product.systemLabel, "AI Market Research System");
  assert.match(enCopy.product.proposition, /market change/i);
  assert.match(enCopy.product.proposition, /opportunit/i);
  assert.match(enCopy.product.proposition, /risk/i);
  assert.deepEqual(
    [zhCopy.nav.currentFocus, zhCopy.nav.researchSubjects, zhCopy.nav.researchEvidence, zhCopy.nav.search],
    ["当前焦点", "研究对象", "研究证据", "搜索"],
  );
  assert.deepEqual(
    [enCopy.nav.currentFocus, enCopy.nav.researchSubjects, enCopy.nav.researchEvidence, enCopy.nav.search],
    ["Current Focus", "Research Subjects", "Research Evidence", "Search"],
  );
  assert.equal(new Set([zhCopy.nav.currentFocus, zhCopy.nav.researchSubjects, zhCopy.nav.researchEvidence, zhCopy.nav.search]).size, 4);
  assert.equal(new Set([enCopy.nav.currentFocus, enCopy.nav.researchSubjects, enCopy.nav.researchEvidence, enCopy.nav.search]).size, 4);
  assert.deepEqual(en.overview.ctas, [
    { label: "View today's research" },
    { label: "Browse research subjects", href: "#research-subjects" },
  ]);
  assert.deepEqual(zh.overview.ctas, [
    { label: "查看今日研究" },
    { label: "浏览研究对象", href: "#research-subjects" },
  ]);
  assert.equal(en.overview.items.length, 3);
  assert.deepEqual(en.overview.items.map((item) => item.kind), [
    "RESEARCH_STATE",
    "MARKET_STATE",
    "OBSERVED_THEME",
  ]);
  assert.equal(en.overview.items.every(Object.isFrozen), true);

  const limitedWorkspace = a2WorkspaceFixture();
  limitedWorkspace.market_context.availability = "UNAVAILABLE";
  limitedWorkspace.theme_context.labels = [];
  const limited = projectUnifiedHomePresentation(limitedWorkspace, a2ThemeRegistry, "en");
  assert.deepEqual(limited.overview.items.map((item) => item.kind), ["RESEARCH_STATE"]);
  assert.equal(limited.overview.items.length <= 3, true);
  assert.doesNotMatch(JSON.stringify(limited.overview.items), /unknown|placeholder|unavailable/i);
});

test("A2 preserves primary route, stage, rail, scene, and Search focus ownership", () => {
  const navigation = read("src/lib/research-dashboard/navigation.ts");
  const homepageContract = read("src/lib/research-dashboard/homepage.ts");
  const homepage = read(homepagePath);
  const scene = read(scenePath);
  const rail = read(stageRailPath);

  assert.match(navigation, /HOME_PRIMARY_SECTION_CONTRACT[\s\S]*currentFocus:\s*"current-focus"[\s\S]*researchSubjects:\s*"research-subjects"[\s\S]*researchEvidence:\s*"research-evidence"[\s\S]*search:\s*"configured-research-search"/);
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /RESEARCH_GRAPH_NODES|ResearchGraphNodes/);
  assert.match(rail, /#research-network[\s\S]*#theme-strength[\s\S]*#research-subjects/);
  assert.match(homepageContract, /coordinateHomepageSearchIntent/);
  assert.match(homepageContract, /focusHomepageSearchTarget/);
  assert.match(homepageContract, /coordinateHomepageGenericFocus/);
  assert.match(homepageContract, /HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID\s*=\s*"configured-research-search-input"/);
});

test("A3 projects one featured and at most two supporting candidates from item-owned factor summaries", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const before = structuredClone(workspace);
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.candidates.featured.code, "000001");
  assert.equal(view.candidates.supporting.length, 2);
  assert.deepEqual(view.candidates.supporting.map((candidate) => candidate.code), ["000002", "000003"]);
  assert.match(view.candidates.featured.reason, /technical/i);
  assert.match(view.candidates.supporting[0].reason, /relationship/i);
  assert.match(view.candidates.supporting[1].reason, /value/i);
  assert.doesNotMatch(
    [view.candidates.featured, ...view.candidates.supporting].map((candidate) => candidate.reason).join("\n"),
    /\bfactor\b|因子|\d|score|rank|rating|contribution|condition|unavailable/i,
  );
  assert.equal(view.candidates.fullResearchHref, "/themes/AI/ranking?date=2026-08-26&lang=en");
  assert.equal(view.candidates.featured.href, "/stocks/000001?theme=AI&date=2026-08-26&lang=en#evidence-summary");
  assert.deepEqual(workspace, before);
  assert.equal(Object.isFrozen(view.candidates), true);
  assert.equal(Object.isFrozen(view.candidates.supporting), true);

  workspace.selected_company.evidence_summary[0].text = "SELECTED COMPANY SENTINEL";
  const adversarial = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  assert.doesNotMatch(
    [adversarial.candidates.featured, ...adversarial.candidates.supporting].map((candidate) => candidate.reason).join("\n"),
    /SELECTED COMPANY SENTINEL/,
  );

  workspace.ranking.items[1].factor_summary = factorSummaries("overlap", 0.9);
  const changed = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  assert.equal(changed.candidates.featured.reason, adversarial.candidates.featured.reason);
  assert.notEqual(changed.candidates.supporting[0].reason, adversarial.candidates.supporting[0].reason);
  assert.equal(changed.candidates.supporting[1].reason, adversarial.candidates.supporting[1].reason);
});

test("A3 Current Focus and Evidence teaser preserve exact matching projection facts and canonical routes", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");

  assert.equal(view.focus.judgment, "The current research identifies candidates, but key evidence remains incomplete.");
  assert.equal(view.focus.strongestEvidence, "Recorded support is available for the current research focus.");
  assert.equal(view.focus.primaryLimitation, "This snapshot includes recorded evidence limitations.");
  assert.equal(view.focus.verificationState, "CONSTRAINED");
  assert.equal(view.focus.verificationLabel, "Constrained");
  assert.equal(view.evidence.verificationState, "CONSTRAINED");
  assert.equal(view.evidence.verificationLabel, "Constrained");
  assert.equal(view.evidence.strongestEvidence, view.focus.strongestEvidence);
  assert.equal(view.evidence.primaryLimitation, view.focus.primaryLimitation);
  assert.deepEqual(view.evidence.actions, {
    primary: {
      label: "Continue evidence review",
      href: "/stocks/000001?theme=AI&date=2026-08-26&lang=en#evidence-summary",
    },
    secondary: {
      label: "View the full research set",
      href: "/themes/AI/ranking?date=2026-08-26&lang=en",
    },
  });
  assert.equal(
    [view.evidence.actions.primary, view.evidence.actions.secondary]
      .filter(Boolean)
      .every(({ label }) => /[A-Za-z]/.test(label) && !/click|submit|go/i.test(label)),
    true,
  );
  const primaryNarrative = [
    view.focus.judgment,
    view.focus.strongestEvidence,
    view.focus.primaryLimitation,
    view.evidence.strongestEvidence,
    view.evidence.primaryLimitation,
  ].filter(Boolean).join("\n");
  assert.doesNotMatch(primaryNarrative, /RAW .* SENTINEL|\b(?:score|rank|rating|condition|contribution|factor|source|id)\b|\d/i);

  workspace.selected_company.subject.code = "999999";
  workspace.conclusion.summary = "MISMATCH CONCLUSION SENTINEL score 100";
  const mismatch = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  assert.equal(mismatch.focus.judgment, null);
  assert.equal(mismatch.focus.strongestEvidence, null);
  assert.equal(mismatch.focus.primaryLimitation, null);
  assert.equal(mismatch.evidence.strongestEvidence, null);
  assert.equal(mismatch.evidence.primaryLimitation, null);
  assert.doesNotMatch(JSON.stringify(mismatch.focus) + JSON.stringify(mismatch.evidence), /MISMATCH CONCLUSION SENTINEL/);
});

test("P4 projects conclusion-first Focus actions and one sanitized latest timeline teaser", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.selected_company.timeline = [
    { id: "future-price-secret", date: "2026-08-27", type: "PRICE", title: "FUTURE RAW TITLE", facts: [], source_refs: ["future-source"] },
    { id: "latest-rule-secret", date: "2026-08-26", type: "RULE_EVENT", title: "RAW ENGINEERING RULE TITLE", facts: [{ name: "secret", value: 91, unit: "%" }], source_refs: ["source-secret"] },
    { id: "older-price-secret", date: "2026-08-24", type: "PRICE", title: "RAW PRICE TITLE", facts: [], source_refs: ["source-price"] },
  ];
  const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  const focus = read("src/components/homepage-jawad/jawad-focus-reveal.tsx");
  const evidence = read("src/components/homepage-jawad/evidence-stage.tsx");

  assert.deepEqual(view.focus.actions, {
    primary: { label: "View full research", href: "/stocks/000001?theme=AI&date=2026-08-26&lang=en" },
    secondary: { label: "View other research subjects", href: "#evidence-overview" },
  });
  assert.deepEqual(view.evidence.timelineTeaser, { date: "2026-08-26", label: "Research condition record" });
  assert.deepEqual(Object.keys(view.evidence.timelineTeaser).sort(), ["date", "label"]);
  assert.doesNotMatch(JSON.stringify(view.evidence.timelineTeaser), /latest-rule-secret|RAW|secret|source|91|RULE_EVENT/);
  assert.deepEqual(view.evidence.actions, {
    primary: {
      label: "Continue evidence review",
      href: "/stocks/000001?theme=AI&date=2026-08-26&lang=en#evidence-summary",
    },
    secondary: {
      label: "View the full research set",
      href: "/themes/AI/ranking?date=2026-08-26&lang=en",
    },
  });

  const focusOrder = [
    focus.indexOf("presentation.candidateName"),
    focus.indexOf("data-focus-research-judgment"),
    focus.indexOf("data-focus-strongest-evidence"),
    focus.indexOf("data-focus-primary-limitation"),
    focus.indexOf("a3VerificationState"),
    focus.indexOf("data-focus-actions"),
  ];
  assert.equal(focusOrder.every((position, index) => position >= 0 && (index === 0 || position > focusOrder[index - 1])), true);
  assert.match(focus, /<Link href=\{presentation\.actions\.primary\.href\}/);
  assert.match(focus, /<Link href=\{presentation\.actions\.secondary\.href\}/);

  const evidenceOrder = [
    evidence.indexOf("evidenceStatus"),
    evidence.indexOf("data-evidence-supporting-evidence"),
    evidence.indexOf("data-evidence-limitation"),
    evidence.indexOf("data-evidence-timeline"),
    evidence.indexOf("a3EvidenceActions"),
  ];
  assert.equal(evidenceOrder.every((position, index) => position >= 0 && (index === 0 || position > evidenceOrder[index - 1])), true);
  assert.match(evidence, /presentation\.actions\.primary/);
  assert.match(evidence, /data-evidence-research-action/);
  assert.match(evidence, /<Link href=\{presentation\.actions\.secondary\.href\} className=\{styles\.a3FullResearchLink\}>/);
  assert.doesNotMatch(evidence, /presentation\.ctas|\.map\(\(cta,\s*index\)|index === 0/);
  assert.doesNotMatch(`${focus}\n${evidence}`, /onClick|router\.|navigate\(|useEffect|useState/);
});

test("P4 Focus and Evidence fail closed for identity href and evidence ownership gaps", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.selected_company.timeline = [
    { id: "owned", date: "2026-08-26", type: "THEME", title: "RAW THEME TITLE", facts: [], source_refs: ["source-owned"] },
  ];

  workspace.selected_company.subject.code = "999999";
  const mismatch = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
  assert.equal(mismatch.focus.judgment, null);
  assert.equal(mismatch.focus.strongestEvidence, null);
  assert.equal(mismatch.focus.primaryLimitation, null);
  assert.equal(mismatch.focus.verificationState, null);
  assert.equal(mismatch.focus.verificationLabel, null);
  assert.equal(mismatch.evidence.timelineTeaser, null);
  assert.equal(mismatch.evidence.verificationState, null);
  assert.equal(mismatch.evidence.verificationLabel, null);
  assert.equal(mismatch.focus.copy.judgmentUnavailable, "No matching candidate judgment is available for this snapshot.");
  assert.equal(mismatch.focus.copy.verificationUnavailable, "No matching verification state is available for this candidate.");
  assert.equal(mismatch.evidence.copy.verificationUnavailable, "No matching verification state is available for this candidate.");
  assert.equal(mismatch.evidence.actions.primary, null);
  assert.deepEqual(mismatch.evidence.actions.secondary, {
    label: "View the full research set",
    href: "/themes/AI/ranking?date=2026-08-26&lang=en",
  });

  const empty = a3WorkspaceFixture();
  empty.selected_company.timeline = [];
  empty.selected_company.evidence_summary = [];
  const emptyView = projectUnifiedHomePresentation(empty, a2ThemeRegistry, "en");
  assert.equal(emptyView.focus.strongestEvidence, null);
  assert.equal(emptyView.focus.primaryLimitation, "No primary limitation recorded for this snapshot");
  assert.equal(emptyView.evidence.timelineTeaser, null);
  assert.equal(emptyView.evidence.copy.supportUnavailable, "No matching supporting evidence is available for this candidate.");
  assert.equal(emptyView.evidence.copy.limitationUnavailable, "No matching limitation is available for this candidate.");
  assert.equal(emptyView.evidence.copy.timelineUnavailable, "No matching research trail is available for this candidate.");

  const invalid = a3WorkspaceFixture();
  invalid.ranking.items[0].code = "invalid-code";
  invalid.selected_company.subject.code = "invalid-code";
  invalid.selected_company.timeline = [];
  const invalidView = projectUnifiedHomePresentation(invalid, a2ThemeRegistry, "en");
  assert.equal(invalidView.focus.candidateHref, null);
  assert.equal(invalidView.focus.actions.primary, null);
  assert.equal(invalidView.focus.judgment, null);
  assert.equal(invalidView.focus.strongestEvidence, null);
  assert.equal(invalidView.focus.primaryLimitation, null);
  assert.equal(invalidView.focus.verificationState, null);
  assert.equal(invalidView.focus.verificationLabel, null);
  assert.equal(invalidView.evidence.strongestEvidence, null);
  assert.equal(invalidView.evidence.primaryLimitation, null);
  assert.equal(invalidView.evidence.timelineTeaser, null);
  assert.equal(invalidView.evidence.verificationState, null);
  assert.equal(invalidView.evidence.verificationLabel, null);
  assert.equal(invalidView.evidence.actions.primary, null);
  assert.deepEqual(invalidView.evidence.actions.secondary, {
    label: "View the full research set",
    href: "/themes/AI/ranking?date=2026-08-26&lang=en",
  });

  const focus = read("src/components/homepage-jawad/jawad-focus-reveal.tsx");
  const evidence = read("src/components/homepage-jawad/evidence-stage.tsx");
  assert.match(focus, /presentation\.judgment \?\? presentation\.copy\.judgmentUnavailable/);
  assert.match(focus, /presentation\.strongestEvidence \?\? presentation\.copy\.supportUnavailable/);
  assert.match(focus, /presentation\.primaryLimitation \?\? presentation\.copy\.limitationUnavailable/);
  assert.match(focus, /presentation\.verificationLabel \?\? presentation\.copy\.verificationUnavailable/);
  assert.match(evidence, /presentation\.strongestEvidence \?\? presentation\.copy\.supportUnavailable/);
  assert.match(evidence, /presentation\.primaryLimitation \?\? presentation\.copy\.limitationUnavailable/);
  assert.match(evidence, /presentation\.verificationLabel \?\? presentation\.copy\.verificationUnavailable/);
  assert.match(evidence, /presentation\.timelineTeaser \?/);

  const invalidZhView = projectUnifiedHomePresentation(invalid, a2ThemeRegistry, "zh");
  assert.equal(invalidZhView.focus.verificationState, null);
  assert.equal(invalidZhView.focus.verificationLabel, null);
  assert.equal(invalidZhView.evidence.verificationState, null);
  assert.equal(invalidZhView.evidence.verificationLabel, null);
  assert.equal(invalidZhView.focus.copy.verificationUnavailable, "该候选暂无匹配的核验状态。");
  assert.equal(invalidZhView.evidence.copy.verificationUnavailable, "该候选暂无匹配的核验状态。");
});

test("P4 localizes sanitized timeline types and preserves every research completeness state", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const types = [
    ["PRICE", "Price record", "价格记录"],
    ["SCORE", "Score record", "评分记录"],
    ["THEME", "Theme record", "主题记录"],
    ["RULE_EVENT", "Research condition record", "研究条件记录"],
  ];

  for (const [type, enLabel, zhLabel] of types) {
    const workspace = a3WorkspaceFixture();
    workspace.selected_company.timeline = [
      { id: `secret-${type}`, date: "2026-08-26", type, title: "RAW TITLE", facts: [], source_refs: ["secret-source"] },
      { id: "invalid-date", date: "not-a-date", type: "PRICE", title: "INVALID", facts: [], source_refs: [] },
    ];
    assert.deepEqual(projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en").evidence.timelineTeaser, { date: "2026-08-26", label: enLabel });
    assert.deepEqual(projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh").evidence.timelineTeaser, { date: "2026-08-26", label: zhLabel });
  }

  const stateLabels = {
    COMPLETE: { en: "Complete", zh: "研究完整" },
    CONSTRAINED: { en: "Constrained", zh: "研究受限" },
    INSUFFICIENT: { en: "Insufficient", zh: "证据不足" },
  };
  for (const [state, labels] of Object.entries(stateLabels)) {
    const workspace = a3WorkspaceFixture();
    workspace.research_state = state;
    workspace.conclusion.status = state;
    workspace.selected_company.timeline = [];
    for (const locale of ["en", "zh"]) {
      const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, locale);
      assert.equal(view.focus.verificationState, state);
      assert.equal(view.focus.verificationLabel, labels[locale]);
      assert.equal(view.evidence.timelineTeaser, null);
    }
  }
});

test("B1 unified candidate, Focus, and Evidence entries preserve the selected locale", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();

  for (const locale of ["zh", "en"]) {
    const view = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, locale);
    const expected = `/stocks/000001?theme=AI&date=2026-08-26&lang=${locale}#evidence-summary`;
    const expectedOpening = `/stocks/000001?theme=AI&date=2026-08-26&lang=${locale}`;
    assert.equal(view.candidates.featured.href, expected);
    assert.equal(view.candidates.supporting[0].href, `/stocks/000002?theme=AI&date=2026-08-26&lang=${locale}#evidence-summary`);
    assert.equal(view.focus.candidateHref, expectedOpening);
    assert.equal(view.evidence.actions.primary.href, expected);
  }
});

test("B5 top-route builder preserves canonical query ordering while hash destinations stay byte-identical", async () => {
  const navigation = await import("../.test-build/unified-product/lib/research-dashboard/navigation.js");
  assert.equal(
    navigation.buildStockDetailTopHref({ code: "00 2049", theme: "AI / Core", date: "2026-08-26", lang: "zh" }),
    "/stocks/00%202049?theme=AI+%2F+Core&date=2026-08-26&lang=zh",
  );
  assert.equal(
    navigation.buildStockDetailHref({ code: "00 2049", theme: "AI / Core", date: "2026-08-26", lang: "zh" }),
    "/stocks/00%202049?theme=AI+%2F+Core&date=2026-08-26&lang=zh#evidence-summary",
  );
  assert.throws(
    () => navigation.buildStockDetailTopHref({ code: "002049", theme: "AI", date: "2026-08-26", lang: "zh-CN" }),
    /lang/i,
  );
});

test("B5 reuses the A3 candidate-owned reason boundary without changing Homepage projection", async () => {
  const { projectUnifiedCandidateReason, projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  const before = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en").candidates;

  assert.equal(
    projectUnifiedCandidateReason(factorSummaries("technical", 0.8), "en"),
    "Recorded technical observations make this candidate worth further review.",
  );
  assert.equal(
    projectUnifiedCandidateReason(factorSummaries("overlap", 0.8), "zh"),
    "已记录的重合观察，使该候选值得继续查看。",
  );
  assert.deepEqual(projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en").candidates, before);
});

test("B5 projects at most five related candidates in backend order with canonical locale routes", async () => {
  const { projectWorkspaceRelatedCandidates } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.selected_company.subject.code = "000003";
  workspace.selected_company.subject.name = "Gamma Robotics";
  workspace.ranking.items.push(
    { rank: 5, code: "000005", name: "Epsilon Vision", final_score: 66, rating: "B", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("value", 0.2) },
    { rank: 6, code: "000006", name: "Zeta Controls", final_score: 61, rating: "B", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("technical", 0.1) },
    { rank: 7, code: "invalid", name: "Must not render", final_score: 58, rating: "C", rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE", factor_summary: factorSummaries("correlation", 0.1) },
  );
  const before = structuredClone(workspace);
  const view = projectWorkspaceRelatedCandidates(workspace, "zh");

  assert.equal(view.state, "available");
  assert.equal(view.availableCount, 5);
  assert.deepEqual(view.items.map((item) => item.code), ["000001", "000002", "000004", "000005", "000006"]);
  assert.equal(new Set(view.items.map((item) => item.code)).size, 5);
  assert.equal(view.items.some((item) => item.code === "000003"), false);
  assert.deepEqual(
    view.items.map((item) => item.href),
    view.items.map((item) => `/stocks/${item.code}?theme=AI&date=2026-08-26&lang=zh#evidence-summary`),
  );
  assert.equal(view.items.every((item) => item.state === "recorded"), true);
  assert.equal(view.items.every((item) => !("reason" in item)), true);
  assert.doesNotMatch(JSON.stringify(view), /88|82|70|66|61|AAA|\brank\b|\bscore\b|recommend|top pick|推荐|首选/i);
  assert.deepEqual(workspace, before);
  assert.equal(Object.isFrozen(view), true);
  assert.equal(Object.isFrozen(view.items), true);
  assert.equal(view.items.every(Object.isFrozen), true);
  const mismatchedTheme = structuredClone(workspace);
  mismatchedTheme.selected_company.subject.theme = "robotics";
  assert.deepEqual(projectWorkspaceRelatedCandidates(mismatchedTheme, "zh"), {
    state: "unavailable", availableCount: 0, items: [],
  });
});

test("B5 fails closed when fewer than three valid related candidates exist", async () => {
  const { projectWorkspaceRelatedCandidates } = await import(unifiedPresentationBuildPath);
  const workspace = a3WorkspaceFixture();
  workspace.ranking.items = [
    workspace.ranking.items[0],
    workspace.ranking.items[1],
    workspace.ranking.items[2],
  ];
  const limited = projectWorkspaceRelatedCandidates(workspace, "en");
  assert.equal(limited.state, "limited");
  assert.equal(limited.availableCount, 2);
  assert.deepEqual(limited.items.map((item) => item.code), ["000002", "000003"]);

  workspace.ranking.items = [workspace.ranking.items[0], { ...workspace.ranking.items[1], code: "invalid" }];
  const unavailable = projectWorkspaceRelatedCandidates(workspace, "en");
  assert.equal(unavailable.state, "unavailable");
  assert.equal(unavailable.availableCount, 0);
  assert.deepEqual(unavailable.items, []);
});

test("A6 opening frame orders identity, K-line, Volume, and AI dock while owned hashes are stable", async () => {
  const {
    WORKSPACE_ENTRANCE_DURATION_MS,
    resolveWorkspaceEntranceFrame,
    resolveWorkspaceEntranceMode,
  } = await import(workspacePresentationBuildPath);
  assert.ok(WORKSPACE_ENTRANCE_DURATION_MS >= 800 && WORKSPACE_ENTRANCE_DURATION_MS <= 1300);
  assert.deepEqual(resolveWorkspaceEntranceFrame(0, false), {
    progress: 0, state: "initial", identityProgress: 0, klineProgress: 0, volumeProgress: 0, dockProgress: 0,
  });
  const identity = resolveWorkspaceEntranceFrame(0.1, false);
  assert.ok(identity.identityProgress > 0 && identity.klineProgress === 0 && identity.volumeProgress === 0 && identity.dockProgress === 0);
  const kline = resolveWorkspaceEntranceFrame(0.3, false);
  assert.equal(kline.identityProgress, 1);
  assert.ok(kline.klineProgress > 0 && kline.volumeProgress === 0 && kline.dockProgress === 0);
  const volume = resolveWorkspaceEntranceFrame(0.65, false);
  assert.equal(volume.klineProgress, 1);
  assert.ok(volume.volumeProgress > 0 && volume.dockProgress === 0);
  const dock = resolveWorkspaceEntranceFrame(0.85, false);
  assert.equal(dock.volumeProgress, 1);
  assert.ok(dock.dockProgress > 0 && dock.dockProgress < 1);
  assert.deepEqual(resolveWorkspaceEntranceFrame(Number.NaN, false), resolveWorkspaceEntranceFrame(0, false));
  assert.deepEqual(resolveWorkspaceEntranceFrame(0, true), resolveWorkspaceEntranceFrame(1, false));
  assert.equal(resolveWorkspaceEntranceMode("", false), "sequence");
  assert.equal(resolveWorkspaceEntranceMode("#evidence-summary", false), "stable");
  assert.equal(resolveWorkspaceEntranceMode("#price-activity", false), "stable");
  assert.equal(resolveWorkspaceEntranceMode("#raw-evidence", false), "stable");
  assert.equal(resolveWorkspaceEntranceMode("#not-owned", false), "sequence");
  assert.equal(resolveWorkspaceEntranceMode("", true), "stable");
});

test("B5 opening completion absorbs only cleanup AbortError and never writes a stale final state", async () => {
  const { completeWorkspaceEntrance } = await import(workspacePresentationBuildPath);
  let cancelled = false;
  let finalWrites = 0;
  const pending = Promise.withResolvers();
  const completion = completeWorkspaceEntrance(
    [pending.promise],
    () => cancelled,
    () => { finalWrites += 1; },
  );
  cancelled = true;
  pending.reject(new DOMException("The user aborted a request.", "AbortError"));
  await completion;
  assert.equal(finalWrites, 0);

  await completeWorkspaceEntrance([Promise.resolve()], () => false, () => { finalWrites += 1; });
  assert.equal(finalWrites, 1);
  await assert.rejects(
    completeWorkspaceEntrance([Promise.reject(new Error("unexpected"))], () => true, () => {}),
    /unexpected/,
  );
  await assert.rejects(
    completeWorkspaceEntrance(
      [Promise.reject(new DOMException("not cleanup", "AbortError"))],
      () => false,
      () => {},
    ),
    /not cleanup/,
  );
});

test("A3 reuses the existing reader-facing briefing boundary instead of exposing raw audit prose", () => {
  const presentation = read("src/lib/research-dashboard/unified-home-presentation.ts");

  assert.match(presentation, /import \{ projectHomepageBriefing \} from "\.\/home-presentation"/);
  assert.match(presentation, /evidenceOwned[\s\S]*projectHomepageBriefing\(workspace, locale\)/);
  assert.doesNotMatch(presentation, /function (?:containsHomepageAuditDetail|projectHomepageBriefingSupport|projectHomepageBriefingLimitation)/);
  assert.doesNotMatch(presentation, /judgment:\s*workspace\.conclusion\?\.summary/);
  assert.doesNotMatch(presentation, /strongestEvidence\s*=\s*summaries\.find/);
});

test("Task 3 composes one happening signal owner without adding a world or controller", () => {
  const homepage = read(homepagePath);
  const signal = read("src/components/homepage-jawad/market-signal-stage.tsx");
  const visual = read("src/components/homepage-jawad/theme-explorer-chart.tsx");
  const sharedVisual = read("src/components/research-visualizations/theme-strength-chart.tsx");
  const controller = read(controllerPath);
  const styles = read(stylesPath);
  const ownedSource = [homepage, signal, visual].join("\n");
  const happeningStart = homepage.indexOf('data-workspace-stage="happening"');
  const happeningEnd = homepage.indexOf("</section>", happeningStart);
  const happeningStage = homepage.slice(happeningStart, happeningEnd);

  assert.ok(happeningStart >= 0 && happeningEnd > happeningStart);
  assert.equal((happeningStage.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.doesNotMatch(happeningStage, /<(?:CandidatesStage|JawadFocusReveal|EvidenceStage)\b/);
  assert.equal((signal.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-context-section/g) ?? []).length, 1);
  assert.equal((signal.match(/data-theme-indicator/g) ?? []).length, 0);
  assert.match(signal, /signal\.intelligence\.sections\.map\(/);
  assert.equal((sharedVisual.match(/createSeriesMarkers\(/g) ?? []).length, 1);
  assert.equal((ownedSource.match(/<Canvas\b/g) ?? []).length, 0);
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.doesNotMatch(ownedSource, /ScrollTrigger|gsap\.timeline|useLayoutEffect|onClick|router\.|navigate\(/);
  assert.equal((visual.match(/<ThemeStrengthChart\b/g) ?? []).length, 1, "the Homepage wrapper must stay thin");
  assert.doesNotMatch(signal, /RankingTable|rankingPreview|\.ranking\.items\.map|primaryLimitation|volatility/i);
  assert.doesNotMatch(happeningStage, /primaryLimitation|volatility/i);
  assert.match(styles, /\.happeningComposition\s*\{[\s\S]*grid-template-areas:[\s\S]*chart[\s\S]*intelligence/);
  assert.match(styles, /@media \(max-width: 47\.99rem\)[\s\S]*\.happeningComposition\s*\{[\s\S]*"chart"[\s\S]*"intelligence"/);
  assert.match(sharedVisual, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(sharedVisual, /chart\.unsubscribeCrosshairMove[\s\S]*resizeObserver\.disconnect\(\)[\s\S]*chart\.remove\(\)/);
});

test("P5 position aliases belong to the four real surfaces without adding stages or motion owners", () => {
  const homepage = read(homepagePath);
  const candidates = read("src/components/homepage-jawad/candidates-stage.tsx");
  const focus = read("src/components/homepage-jawad/jawad-focus-reveal.tsx");
  const evidence = read("src/components/homepage-jawad/evidence-stage.tsx");
  const search = read("src/components/research-dashboard/configured-research-search.tsx");
  const combined = `${homepage}\n${candidates}\n${focus}\n${evidence}\n${search}`;

  assert.match(candidates, /id="research-subjects"[\s\S]*data-a3-candidates-stage/);
  assert.match(focus, /id="current-focus"[\s\S]*data-jawad-focus-surface/);
  assert.match(evidence, /id="research-evidence"[\s\S]*data-jawad-evidence-surface/);
  assert.match(search, /targetId\s*=\s*"configured-research-search"/);
  assert.match(search, /id=\{targetId\}/);
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((combined.match(/<Canvas\b/g) ?? []).length, 0);
  assert.doesNotMatch(combined, /gsap\.timeline|ScrollTrigger|new ResizeObserver|setTimeout/);
});

test("A3 stable glass surfaces isolate readable content from the wireframe at every motion mode", () => {
  const styles = read(stylesPath);

  for (const className of ["a3CandidatesSurface", "a3FocusSurface", "a3EvidenceSurface"]) {
    const rule = styles.match(new RegExp(`\\.${className}\\s*\\{([\\s\\S]*?)\\}`));
    assert.ok(rule, `${className} must own a stable reading surface`);
    const background = rule[1].match(/background:\s*rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
    assert.ok(background, `${className} must own an opaque background`);
    assert.ok(Number(background[1]) >= 0.9, `${className} background must prevent wireframe bleed-through`);
    assert.match(rule[1], /isolation:\s*isolate/);
    assert.match(rule[1], /box-shadow:/);
  }

  const responsiveRules = styles.match(/@media \((?:max-width: 47\.99rem|prefers-reduced-motion: reduce)\)\s*\{[\s\S]*?\n\}/g) ?? [];
  const responsiveA3 = responsiveRules.filter((rule) => /\.a3(?:Candidates|Focus|Evidence)Surface/.test(rule)).join("\n");
  assert.doesNotMatch(responsiveA3, /background:\s*(?:transparent|rgba\([^)]*,\s*0(?:\.\d+)?\))|opacity:\s*(?:0|0\.\d+)/);
});

test("A4 projects every A1-A3 state in the selected Homepage language without raw primary leakage", async () => {
  const { projectUnifiedHomePresentation } = await import(unifiedPresentationBuildPath);

  for (const state of ["COMPLETE", "CONSTRAINED", "INSUFFICIENT"]) {
    const workspace = a3WorkspaceFixture();
    workspace.research_state = state;
    workspace.conclusion.status = state;
    const zh = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "zh");
    const en = projectUnifiedHomePresentation(workspace, a2ThemeRegistry, "en");
    const zhCopy = [
      zh.overview.researchState.label,
      zh.overview.dynamicUniverse,
      ...zh.overview.ctas.map(({ label }) => label),
      ...zh.themes.map(({ stateLabel, stateDetail }) => `${stateLabel} ${stateDetail ?? ""}`),
      zh.signal.stateLabel,
      zh.candidates.copy.kicker,
      zh.candidates.copy.title,
      zh.candidates.featured?.reason ?? "",
      zh.focus.copy.kicker,
      zh.focus.copy.judgmentLabel,
      zh.focus.verificationLabel,
      zh.evidence.copy.kicker,
      zh.evidence.copy.title,
      ...[zh.evidence.actions.primary?.label, zh.evidence.actions.secondary.label].filter(Boolean),
    ].join("\n");
    const enCopy = [
      en.overview.researchState.label,
      en.overview.dynamicUniverse,
      ...en.overview.ctas.map(({ label }) => label),
      ...en.themes.map(({ stateLabel, stateDetail }) => `${stateLabel} ${stateDetail ?? ""}`),
      en.signal.stateLabel,
      en.candidates.copy.kicker,
      en.candidates.copy.title,
      en.candidates.featured?.reason ?? "",
      en.focus.copy.kicker,
      en.focus.copy.judgmentLabel,
      en.focus.verificationLabel,
      en.evidence.copy.kicker,
      en.evidence.copy.title,
      ...[en.evidence.actions.primary?.label, en.evidence.actions.secondary.label].filter(Boolean),
    ].join("\n");

    assert.match(zhCopy, /[\u3400-\u9fff]/);
    assert.doesNotMatch(zhCopy, /\b(?:score|rank|rating|factor|source|availability|audit|unavailable|limited|complete|constrained|insufficient)\b/i);
    assert.match(enCopy, /[A-Za-z]/);
    assert.doesNotMatch(enCopy, /[\u3400-\u9fff]|RAW .* SENTINEL|\b(?:score|rank|rating|factor|source|availability|audit)\b/i);
  }

  const overview = read("src/components/homepage-jawad/market-overview-stage.tsx");
  assert.doesNotMatch(overview, /observedSubjects|stock_count|universe_size/);
});

test("A2 passes one locale authority to the stage rail while the sphere remains unlabelled", () => {
  const integration = read("src/components/research-dashboard/homepage-v2.tsx");
  const homepage = read(homepagePath);
  const scene = read(scenePath);
  const rail = read(stageRailPath);

  assert.match(integration, /<JawadHomepage[\s\S]*locale=\{locale\}/);
  assert.match(homepage, /locale:\s*HomepageLocale/);
  assert.match(homepage, /<JawadScene\s*\/>/);
  assert.match(homepage, /<JawadStageRail locale=\{locale\}\s*\/>/);
  assert.match(rail, /stage\[locale\]/);
  assert.doesNotMatch(scene, /HomepageLocale|ResearchGraphNodes|data-research-graph-label/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
});

test("P1 integrates stable stage targets without weakening the single-world responsive contract", async () => {
  const motion = await loadStageProgressModule();
  const controller = read(controllerPath);
  const scene = read(scenePath);

  assert.equal(typeof motion.resolveJawadStageMotion, "function");
  assert.equal(typeof motion.resolveJawadAnchorTarget, "function");
  assert.equal(motion.resolveJawadAnchorTarget("#research-network"), 0);
  assert.equal(motion.resolveJawadAnchorTarget("#market-context"), 1);
  assert.equal(motion.resolveJawadAnchorTarget("#theme-strength"), 1);
  assert.equal(motion.resolveJawadAnchorTarget("#research-subjects"), 2);
  assert.equal(motion.resolveJawadAnchorTarget("#current-focus"), 2);
  for (const retiredAnchor of ["#signals", "#evidence", "#research-outputs", "#system-proof"]) {
    assert.equal(motion.resolveJawadAnchorTarget(retiredAnchor), null);
  }
  assert.equal(motion.resolveJawadStageMotion(0.75).easedProgress, 1);

  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /ResearchGraphNodes|data-research-graph-label/);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.equal((controller.match(/scrollTrigger:\s*\{/g) ?? []).length, 1);
  assert.match(controller, /ScrollTrigger\.addEventListener\("scrollEnd"/);
  assert.match(controller, /ScrollTrigger\.removeEventListener\("scrollEnd"/);
  assert.match(controller, /resolveJawadAnchorTarget\(window\.location\.hash\)/);
  assert.match(controller, /HOMEPAGE_LINK_FOCUS_EVENT/);
  assert.match(controller, /resolveJawadAnchorTarget\(`#\$\{targetId\}`\)/);
  assert.match(controller, /resolveJawadStageScrollTarget\(target, instance\.start, instance\.end\)/);
  assert.match(controller, /instance\.scroll\(targetScroll\)/);
  assert.match(controller, /instance\.update\(\)/);
  assert.match(controller, /const settleStageAtTarget = \(target: 0 \| 1 \| 2\) => \{[\s\S]*stage\.progress = target;[\s\S]*setJawadStageProgress\(target, "stable"\);[\s\S]*applyStageFrame\(target\);/);
  assert.match(controller, /const settleAnchorAtCurrentRange[\s\S]*settleStageAtTarget\(target\);[\s\S]*instance\.scroll\(targetScroll\);[\s\S]*instance\.update\(\);[\s\S]*timeline\.progress\(resolveJawadAnchorPlayheadProgress\(ownership\), false\);[\s\S]*settleStageAtTarget\(target\);/);
  assert.match(controller, /resolveJawadAnchorOwnershipAfterRawSample[\s\S]*anchorOwnership = null;[\s\S]*queueMicrotask\(announceStageSettled\)/);
  assert.match(scene, /resolveJawadSphereMotion\(getJawadStageProgress\(\)\)/);
  assert.doesNotMatch(scene, /resolveResearchGraphStage|ResearchGraphNodes|data-research-graph-label/);
  assert.doesNotMatch(controller, /setTimeout|setInterval|useState|router\.|navigate\(/);
  assert.doesNotMatch(scene, /postprocessing|EffectComposer|Bloom|setState|requestAnimationFrame/);
});

test("A4 gives 390 and 360 distinct mobile compositions with complete touch and overflow guards", () => {
  const styles = read(stylesPath);
  const mobile390Start = styles.indexOf("@media (max-width: 24.375rem)");
  const mobile360Start = styles.indexOf("@media (max-width: 22.5rem)");
  const reducedMotionStart = styles.indexOf("@media (prefers-reduced-motion: reduce)");
  const mobile390 = mobile390Start >= 0 && mobile360Start > mobile390Start
    ? styles.slice(mobile390Start, mobile360Start)
    : null;
  const mobile360 = mobile360Start >= 0 && reducedMotionStart > mobile360Start
    ? styles.slice(mobile360Start, reducedMotionStart)
    : null;

  assert.ok(mobile390, "390px needs an explicit composition band");
  assert.ok(mobile360, "360px needs an explicit composition band");
  assert.match(mobile390, /\.a2ContextComposition\s*\{[\s\S]*grid-template-columns:\s*1fr/);
  assert.match(mobile360, /\.a2ContextComposition\s*\{[\s\S]*grid-template-columns:\s*1fr/);
  assert.match(mobile360, /\.heroActions\s*\{[\s\S]*align-items:\s*stretch/);
  assert.match(mobile360, /\.heroActions > \*\s*\{[\s\S]*box-sizing:\s*border-box[\s\S]*width:\s*100%/);
  assert.match(styles, /\.root\s*\{[\s\S]*overflow-x:\s*clip/);

  for (const selector of ["cta", "secondaryCta", "a3CandidateLink", "a3SupportingLink", "a3FullResearchLink"]) {
    const rule = styles.match(new RegExp(`\\.${selector}(?:,|\\s*\\{)([\\s\\S]*?)\\}`));
    assert.ok(rule, `${selector} must own a touch target`);
    assert.match(rule[0], /min-height:\s*44px/);
    assert.match(rule[0], /min-width:\s*44px/);
  }
  assert.match(styles, /\.requestPanel button\s*\{[\s\S]*min-height:\s*44px[\s\S]*min-width:\s*44px/);
  assert.match(styles, /\.cta:focus-visible,[\s\S]*\.requestPanel button:focus-visible/);
  assert.match(styles, /\.secondaryCta:focus-visible/);
  assert.match(styles, /\.a3CandidateLink:focus-visible,[\s\S]*\.a3SupportingLink:focus-visible,[\s\S]*\.a3FullResearchLink:focus-visible/);
});

test("A4 keeps same-tab breakpoint, coarse pointer, Reduced Motion, focus, routes, and anchors declarative", () => {
  const scene = read(scenePath);
  const homepage = read(homepagePath);
  const controller = read(controllerPath);
  const client = read("src/components/research-dashboard/research-system-client.tsx");
  const systemProof = read("src/components/research-dashboard/system-proof-section.tsx");

  assert.match(scene, /subscribeToMobileWorld[\s\S]*addEventListener\("change", onStoreChange\)[\s\S]*removeEventListener\("change", onStoreChange\)/);
  assert.match(scene, /useSyncExternalStore\(subscribeToMobileWorld, getMobileWorldSnapshot/);
  assert.match(scene, /matchMedia\("\(pointer: coarse\)"\)\.matches \|\| reducedMotion/);
  assert.match(scene, /document\.addEventListener\("visibilitychange", onStoreChange\)[\s\S]*document\.removeEventListener\("visibilitychange", onStoreChange\)/);
  assert.match(scene, /frameloop=\{resolveJawadSceneFrameloop\(reducedMotion, visibilityState\)\}/);
  assert.match(controller, /gsap\.matchMedia\(\)/);
  assert.match(controller, /invalidateOnRefresh:\s*true/);
  assert.doesNotMatch(controller, /if \(reduceMotion\)[\s\S]*?setJawadStageProgress\(2\)/);
  assert.match(controller, /if \(reduceMotion\)[\s\S]*?ScrollTrigger\.create\([\s\S]*?resolveJawadStageProgressFromScroll/);
  assert.match(homepage, /id="research-workspace-heading" tabIndex=\{-1\}/);
  assert.match(client, /target\?\.focus\(\{ preventScroll:\s*true \}\)/);
  for (const anchor of ["research-network", "market-context", "research-state", "evidence-overview", "signals", "research-outputs"]) {
    assert.match(homepage, new RegExp(`id=["']${anchor}["']`));
  }
  assert.match(systemProof, /id="system-proof"/);
  assert.doesNotMatch(homepage, /id="system-proof"/);
  assert.doesNotMatch(homepage, /onClick=|router\.|navigate\(/);
});

test("A4 reduces mobile scene work and amplitude without adding a canvas, loop, or controller", () => {
  const scene = read(scenePath);
  const controller = read(controllerPath);

  assert.match(scene, /const DESKTOP_STAR_COUNT = 2200/);
  assert.match(scene, /const MOBILE_STAR_COUNT = (?:[6-9]\d\d|1[01]\d\d)/);
  assert.match(scene, /const count = mobile \? MOBILE_STAR_COUNT : DESKTOP_STAR_COUNT/);
  assert.match(scene, /createStarPositions\(count\)/);
  assert.match(scene, /dpr=\{mobile \? \[1, 1\.5\] : \[1, 2\]\}/);
  assert.match(scene, /speed=\{mobile \? 0\.[\d]+ : 1\.4\}/);
  assert.match(scene, /rotationIntensity=\{0\}/);
  assert.match(scene, /floatIntensity=\{mobile \? 0\.[\d]+ : 1\.2\}/);
  assert.doesNotMatch(scene, /octahedronGeometry|sphereGeometry|data-research-graph-label/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.ok((scene.match(/useFrame\(/g) ?? []).length <= 4);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /postprocessing|EffectComposer|Bloom|setState|requestAnimationFrame/);
});
