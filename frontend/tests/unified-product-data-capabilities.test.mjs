import assert from "node:assert/strict";
import test from "node:test";
import dataCapabilities from "../.test-build/unified-product/lib/research-dashboard/data-capabilities.js";
import relationshipGraph from "../.test-build/unified-product/lib/research-dashboard/relationship-graph.js";

const {
  CAPABILITY_STATUS,
  PRODUCTION_PRESENTATION_CAPABILITIES,
  canRenderCapability,
  resolvePresentationCapability,
} = dataCapabilities;

const {
  RELATIONSHIP_GRAPH_PRESENTATION,
  buildRelationshipGraphRenderModel,
  describeRelationshipGraphPresentation,
  formatRelationshipAmount,
  formatRelationshipValue,
  projectRelationshipGraph,
  resolveRelationshipNeighborhoodState,
} = relationshipGraph;

test("V3 derives truthful prototype disclosure and metric-aware values", () => {
  assert.equal(RELATIONSHIP_GRAPH_PRESENTATION.capability, "PROTOTYPE");
  assert.equal(RELATIONSHIP_GRAPH_PRESENTATION.provenance.status, "PROTOTYPE");

  const prototypeTruth = describeRelationshipGraphPresentation(RELATIONSHIP_GRAPH_PRESENTATION, "en");
  assert.equal(prototypeTruth.eyebrow, "Prototype relationship data");
  assert.match(prototypeTruth.disclaimer, /prototype/i);
  assert.match(prototypeTruth.disclaimer, /not (?:real|production) research/i);
  assert.equal(prototypeTruth.footer, null);

  for (const capability of ["AVAILABLE", "PARTIAL", "NOT_CONNECTED"]) {
    const presentation = Object.freeze({
      ...RELATIONSHIP_GRAPH_PRESENTATION,
      prototype: false,
      capability,
      provenance: Object.freeze({
        status: capability,
        label: Object.freeze({ zh: `来源 ${capability}`, en: `Source ${capability}` }),
      }),
    });
    const truth = describeRelationshipGraphPresentation(presentation, "en");
    assert.match(truth.disclaimer, new RegExp(`Source ${capability}`));
    assert.doesNotMatch(`${truth.eyebrow} ${truth.disclaimer} ${truth.footer}`, /Prototype|Demo Relationships/i);
  }

  assert.equal(formatRelationshipValue(Object.freeze({ amount: 0.86, metric: "coefficient", scale: "coefficient", unit: "0–1", direction: "source-to-target" }), "en"), "Coefficient 0.86 · 0–1 · →");
  assert.equal(formatRelationshipValue(Object.freeze({ amount: 1250000, metric: "capital-flow", scale: "absolute", unit: "CNY", direction: "target-to-source" }), "en"), "Capital flow 1,250,000 · absolute · CNY · ←");
  assert.equal(formatRelationshipValue(Object.freeze({ amount: 3.4, metric: "lead-lag", scale: "days", unit: "day", direction: "undirected" }), "zh"), "领先滞后 3.4 · days · day · ↔");
  assert.equal(formatRelationshipAmount(Object.freeze({ amount: 0.86, metric: "coefficient", scale: "coefficient", unit: "0–1", direction: "source-to-target" }), "en"), "0.86");
});

test("V3 neighborhood authority is exact for every prototype center and stable state", () => {
  assert.equal(typeof resolveRelationshipNeighborhoodState, "function");
  const nodeIds = RELATIONSHIP_GRAPH_PRESENTATION.nodes.map(({ id }) => id);
  const edgeIds = RELATIONSHIP_GRAPH_PRESENTATION.edges.map(({ id }) => id);
  assert.equal(nodeIds.length, 7);

  for (const activeNodeId of nodeIds) {
    const incidentEdgeIds = RELATIONSHIP_GRAPH_PRESENTATION.edges
      .filter(({ source, target }) => source === activeNodeId || target === activeNodeId)
      .map(({ id }) => id)
      .sort();
    const neighborIds = RELATIONSHIP_GRAPH_PRESENTATION.edges
      .filter(({ source, target }) => source === activeNodeId || target === activeNodeId)
      .map(({ source, target }) => source === activeNodeId ? target : source)
      .sort();
    const state = resolveRelationshipNeighborhoodState(RELATIONSHIP_GRAPH_PRESENTATION, activeNodeId);

    assert.equal(state.activeNodeId, activeNodeId);
    assert.deepEqual(state.neighborNodeIds.slice().sort(), neighborIds);
    assert.deepEqual(state.activeEdgeIds.slice().sort(), incidentEdgeIds);
    assert.deepEqual(state.dimmedNodeIds.slice().sort(), nodeIds.filter((id) => id !== activeNodeId && !neighborIds.includes(id)).sort());
    assert.deepEqual(state.dimmedEdgeIds.slice().sort(), edgeIds.filter((id) => !incidentEdgeIds.includes(id)).sort());
    assert.equal(state.visibleCoefficientCount, incidentEdgeIds.length);
  }

  assert.deepEqual(resolveRelationshipNeighborhoodState(RELATIONSHIP_GRAPH_PRESENTATION, null), {
    activeNodeId: null,
    neighborNodeIds: [],
    activeEdgeIds: [],
    dimmedNodeIds: [],
    dimmedEdgeIds: [],
    visibleCoefficientCount: 0,
  });
});

test("DEV-C I1 renders injected production truth and fails closed for disconnected relationships", () => {
  const presentation = Object.freeze({
    nodes: Object.freeze([
      Object.freeze({ id: "root", label: Object.freeze({ zh: "根", en: "Root" }), type: "theme", prototype: false, capability: "AVAILABLE" }),
      Object.freeze({ id: "partial", label: Object.freeze({ zh: "部分", en: "Partial" }), type: "company", prototype: false, capability: "PARTIAL" }),
      Object.freeze({ id: "offline", label: Object.freeze({ zh: "未连接", en: "Offline" }), type: "stock", prototype: false, capability: "NOT_CONNECTED" }),
    ]),
    edges: Object.freeze([
      Object.freeze({ id: "usable", source: "root", target: "partial", relationship: "supplier", value: Object.freeze({ amount: 1250000, metric: "capital-flow", scale: "absolute", unit: "CNY", direction: "target-to-source" }), provenance: Object.freeze({ status: "PARTIAL", label: Object.freeze({ zh: "申报来源", en: "Filed source" }) }) }),
      Object.freeze({ id: "offline-edge", source: "root", target: "offline", relationship: "same-theme-stock", value: Object.freeze({ amount: 0.9, metric: "correlation", scale: "coefficient", unit: "0–1", direction: "undirected" }), provenance: Object.freeze({ status: "NOT_CONNECTED", label: Object.freeze({ zh: "未连接来源", en: "Disconnected source" }) }) }),
    ]),
    initialCenterId: "root",
    prototype: false,
    capability: "PARTIAL",
    provenance: Object.freeze({ status: "PARTIAL", label: Object.freeze({ zh: "生产来源", en: "Production source" }) }),
  });

  const projection = projectRelationshipGraph(presentation, "root");
  assert.deepEqual(projection.nodes.map((node) => node.id), ["root", "partial"]);
  assert.deepEqual(projection.edges.map((edge) => edge.id), ["usable"]);

  const renderModel = buildRelationshipGraphRenderModel(presentation, "root", "en");
  assert.equal(renderModel.truth.eyebrow, "Partial Relationships");
  assert.match(renderModel.truth.disclaimer, /Production source/);
  assert.deepEqual(renderModel.nodes.map((node) => node.id), ["root", "partial"]);
  assert.deepEqual(renderModel.edges.map((edge) => ({ id: edge.id, semanticValue: edge.semanticValue })), [
    { id: "usable", semanticValue: "Capital flow 1,250,000 · absolute · CNY · ←" },
  ]);
  assert.doesNotMatch(JSON.stringify(renderModel), /Offline|Disconnected source/);
});

const EXPECTED_CAPABILITIES = Object.freeze({
  AVAILABLE_NOW: Object.freeze([
    "themeRegistry",
    "themeResearchState",
    "themeRelativeState",
    "themeContext",
    "themeHistory",
    "themeLabels",
    "marketContext",
    "marketStateHistory",
    "candidateRanking",
    "currentFocus",
    "ohlcvActivity",
    "scoreExplanation",
    "evidenceSummary",
    "researchTimeline",
    "themeConcepts",
    "ownedOutputs",
    "researchConditionEvaluations",
    "configuredUniverseSearch",
  ]),
  PARTIAL: Object.freeze([
    "hotThemes",
    "supportingCandidateRationale",
    "evidenceRelationshipGraph",
    "themeBreadth",
    "freshness",
    "priceTechnicalState",
    "valuationScale",
    "persistedSignalHistory",
  ]),
  UNAVAILABLE: Object.freeze([
    "fundFlow",
    "capitalFlow",
    "institutionalFlow",
    "northboundFlow",
    "news",
    "newsSentiment",
    "socialSentiment",
    "eventSentiment",
    "fundamentals",
    "financialStatements",
    "valuationMultiples",
    "analystRatings",
    "analystTargets",
    "modelConfidence",
    "wholeMarketBreadth",
    "realTimeMarketScan",
    "wholeMarketCoverage",
    "orderBook",
    "tickStream",
    "liveMonitoring",
    "causalEvidenceGraph",
    "weightedRelationshipStrength",
    "directionalResearchSignal",
    "currentSubjectDirectionalSignal",
  ]),
});

test("declares exactly the audited closed capability set and statuses", () => {
  assert.deepEqual(CAPABILITY_STATUS, {
    AVAILABLE_NOW: "AVAILABLE_NOW",
    PARTIAL: "PARTIAL",
    UNAVAILABLE: "UNAVAILABLE",
  });

  const sortPairs = (pairs) =>
    [...pairs].sort(([leftCapability, leftStatus], [rightCapability, rightStatus]) =>
      leftCapability.localeCompare(rightCapability) ||
      leftStatus.localeCompare(rightStatus),
    );
  const expectedPairs = Object.entries(EXPECTED_CAPABILITIES).flatMap(
    ([status, capabilities]) =>
      capabilities.map((capability) => [capability, status]),
  );
  const declaredPairs = PRODUCTION_PRESENTATION_CAPABILITIES.map(
    ({ capability, status }) => [capability, status],
  );

  assert.deepEqual(sortPairs(declaredPairs), sortPairs(expectedPairs));
  assert.equal(PRODUCTION_PRESENTATION_CAPABILITIES.length, expectedPairs.length);
  assert.equal(
    new Set(
      PRODUCTION_PRESENTATION_CAPABILITIES.map(({ capability }) => capability),
    ).size,
    PRODUCTION_PRESENTATION_CAPABILITIES.length,
  );
});

test("resolves every audited capability without upgrading partial data", () => {
  for (const [status, capabilities] of Object.entries(EXPECTED_CAPABILITIES)) {
    for (const capability of capabilities) {
      const resolution = resolvePresentationCapability(capability);
      assert.deepEqual(resolution, {
        capability,
        status,
        known: true,
        availableNow: status === CAPABILITY_STATUS.AVAILABLE_NOW,
      });
    }
  }
});

test("fails closed for unknown capability strings", () => {
  assert.deepEqual(resolvePresentationCapability("inventedLiveSignal"), {
    capability: "inventedLiveSignal",
    status: CAPABILITY_STATUS.UNAVAILABLE,
    known: false,
    availableNow: false,
  });
  assert.equal(canRenderCapability("inventedLiveSignal"), false);
  assert.equal(
    canRenderCapability("inventedLiveSignal", { allowPartial: true }),
    false,
  );
});

test("requires explicit partial opt-in and always denies prohibited capabilities", () => {
  for (const capability of EXPECTED_CAPABILITIES.AVAILABLE_NOW) {
    assert.equal(canRenderCapability(capability), true);
  }

  for (const capability of EXPECTED_CAPABILITIES.PARTIAL) {
    assert.equal(canRenderCapability(capability), false);
    assert.equal(canRenderCapability(capability, { allowPartial: true }), true);
    assert.equal(resolvePresentationCapability(capability).availableNow, false);
  }

  for (const capability of EXPECTED_CAPABILITIES.UNAVAILABLE) {
    assert.equal(canRenderCapability(capability), false);
    assert.equal(canRenderCapability(capability, { allowPartial: true }), false);
  }
});

test("separates persisted signal history from current directional claims", () => {
  assert.equal(canRenderCapability("researchConditionEvaluations"), true);

  assert.deepEqual(resolvePresentationCapability("persistedSignalHistory"), {
    capability: "persistedSignalHistory",
    status: CAPABILITY_STATUS.PARTIAL,
    known: true,
    availableNow: false,
  });
  assert.equal(canRenderCapability("persistedSignalHistory"), false);
  assert.equal(
    canRenderCapability("persistedSignalHistory", { allowPartial: true }),
    true,
  );

  for (const capability of [
    "directionalResearchSignal",
    "currentSubjectDirectionalSignal",
  ]) {
    assert.deepEqual(resolvePresentationCapability(capability), {
      capability,
      status: CAPABILITY_STATUS.UNAVAILABLE,
      known: true,
      availableNow: false,
    });
    assert.equal(canRenderCapability(capability), false);
    assert.equal(canRenderCapability(capability, { allowPartial: true }), false);
  }
});

test("exports immutable declarations and never mutates caller options", () => {
  const options = Object.freeze({ allowPartial: true });
  const before = structuredClone(options);

  assert.equal(canRenderCapability("hotThemes", options), true);
  assert.deepEqual(options, before);
  assert.equal(Object.isFrozen(CAPABILITY_STATUS), true);
  assert.equal(Object.isFrozen(PRODUCTION_PRESENTATION_CAPABILITIES), true);
  assert.equal(
    PRODUCTION_PRESENTATION_CAPABILITIES.every(Object.isFrozen),
    true,
  );
  assert.throws(
    () => PRODUCTION_PRESENTATION_CAPABILITIES.push({}),
    TypeError,
  );
  assert.throws(
    () => {
      PRODUCTION_PRESENTATION_CAPABILITIES[0].status =
        CAPABILITY_STATUS.UNAVAILABLE;
    },
    TypeError,
  );
});
