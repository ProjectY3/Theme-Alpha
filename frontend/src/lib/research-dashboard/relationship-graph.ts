import type { HomepageLocale } from "./homepage-locale";

export type RelationshipNodeType = "theme" | "company" | "stock" | "industry-chain" | "industry";
export type RelationshipCapability = "AVAILABLE" | "PARTIAL" | "NOT_CONNECTED" | "PROTOTYPE";
export type RelationshipProvenanceStatus = "AVAILABLE" | "PARTIAL" | "NOT_CONNECTED" | "PROTOTYPE";
export type RelationshipMetric =
  | "coefficient"
  | "supply-chain"
  | "theme-industry"
  | "correlation"
  | "lead-lag"
  | "capital-flow"
  | "news-cooccurrence"
  | "co-movement"
  | "relationship-score";
export type RelationshipType =
  | "upstream"
  | "downstream"
  | "supplier"
  | "customer"
  | "same-theme-stock"
  | "high-related-stock"
  | "stock-relationship"
  | "research-membership"
  | "industry-membership";

export type LocalizedLabel = Readonly<Record<HomepageLocale, string>>;

export type RelationshipNode = Readonly<{
  id: string;
  label: LocalizedLabel;
  visualLabel?: LocalizedLabel;
  type: RelationshipNodeType;
  prototype: boolean;
  capability: RelationshipCapability;
}>;

export type RelationshipEdge = Readonly<{
  id: string;
  source: string;
  target: string;
  relationship: RelationshipType;
  value?: RelationshipValue;
  provenance: Readonly<{
    status: RelationshipProvenanceStatus;
    label: LocalizedLabel;
  }>;
}>;

export type RelationshipValue = Readonly<{
  amount: number;
  metric: RelationshipMetric;
  scale: string;
  unit: string;
  direction: "source-to-target" | "target-to-source" | "undirected";
}>;

export type RelationshipGraphPresentation = Readonly<{
  preserveIsolatedSubject?: boolean;
  nodes: readonly RelationshipNode[];
  edges: readonly RelationshipEdge[];
  initialCenterId: string;
  prototype: boolean;
  capability: RelationshipCapability;
  provenance: Readonly<{
    status: RelationshipProvenanceStatus;
    label: LocalizedLabel;
  }>;
}>;

export type RelationshipVisualState = "active" | "neighbor" | "dim" | "idle";

export type RelationshipNeighborhoodState = Readonly<{
  activeNodeId: string | null;
  neighborNodeIds: readonly string[];
  activeEdgeIds: readonly string[];
  dimmedNodeIds: readonly string[];
  dimmedEdgeIds: readonly string[];
  visibleCoefficientCount: number;
}>;

export const RELATIONSHIP_GRAPH_NODES: readonly RelationshipNode[] = Object.freeze([
  Object.freeze({
    id: "ai-opportunity",
    label: Object.freeze({ zh: "AI 机会主题", en: "AI Opportunity" }),
    type: "theme" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "compute-chain",
    label: Object.freeze({ zh: "算力产业链", en: "Compute Chain" }),
    type: "industry-chain" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "application-chain",
    label: Object.freeze({ zh: "应用产业链", en: "Application Chain" }),
    type: "industry-chain" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "supplier-company",
    label: Object.freeze({ zh: "供应公司样例", en: "Supplier Company" }),
    type: "company" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "customer-company",
    label: Object.freeze({ zh: "客户公司样例", en: "Customer Company" }),
    type: "company" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "same-theme-stock",
    label: Object.freeze({ zh: "同主题股票 A", en: "Theme Stock A" }),
    type: "stock" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
  Object.freeze({
    id: "related-stock",
    label: Object.freeze({ zh: "高关联股票 B", en: "Related Stock B" }),
    type: "stock" as const,
    prototype: true as const,
    capability: "PROTOTYPE" as const,
  }),
]);

function prototypeEdge(
  id: string,
  target: string,
  relationship: RelationshipType,
  coefficient: number,
  zh: string,
  en: string,
): RelationshipEdge {
  return Object.freeze({
    id,
    source: "ai-opportunity",
    target,
    relationship,
    value: Object.freeze({
      amount: coefficient,
      metric: "coefficient" as const,
      scale: "coefficient" as const,
      unit: "0–1" as const,
      direction: "source-to-target" as const,
    }),
    provenance: Object.freeze({
      status: "PROTOTYPE" as const,
      label: Object.freeze({ zh, en }),
    }),
  });
}

export const RELATIONSHIP_GRAPH_EDGES: readonly RelationshipEdge[] = Object.freeze([
  prototypeEdge("edge-upstream", "compute-chain", "upstream", 0.86, "上游", "Upstream"),
  prototypeEdge("edge-downstream", "application-chain", "downstream", 0.79, "下游", "Downstream"),
  prototypeEdge("edge-supplier", "supplier-company", "supplier", 0.73, "供应商", "Supplier"),
  prototypeEdge("edge-customer", "customer-company", "customer", 0.68, "客户", "Customer"),
  prototypeEdge("edge-theme-stock", "same-theme-stock", "same-theme-stock", 0.82, "同主题股票", "Same-theme stock"),
  prototypeEdge("edge-related-stock", "related-stock", "high-related-stock", 0.76, "高关联股票", "High-related stock"),
]);

export const RELATIONSHIP_GRAPH_COPY = Object.freeze({
  zh: Object.freeze({
    eyebrow: "原型关系数据",
    title: "关联因子图谱",
    question: "这个机会和哪些股票、公司、产业链和主题有关？",
    disclaimer: "仅用于交互原型，不代表真实或生产研究结论。",
    coefficient: "原型系数",
    back: "返回上一中心",
    center: "当前中心",
    centerChanged: "图谱中心已更新",
    select: "设为图谱中心",
    graphInstructions: "使用 Tab 聚焦节点，按回车或空格将其设为中心。关系不会被删除或移动。",
    graphKeyboardDisabled: "节点键盘重新居中不可用。",
    activeRelationships: "当前中心关系",
    types: Object.freeze({ theme: "主题", company: "公司", stock: "股票", "industry-chain": "产业链", industry: "行业" }),
  }),
  en: Object.freeze({
    eyebrow: "Prototype relationship data",
    title: "RELATIONSHIP GRAPH",
    question: "Which stocks, companies, industry chains, and themes relate to this opportunity?",
    disclaimer: "Interaction prototype only. These are not real research or production research findings.",
    coefficient: "Prototype coefficient",
    back: "Return to previous center",
    center: "Current center",
    centerChanged: "Graph center updated",
    select: "Set as graph center",
    graphInstructions: "Use Tab to focus a node, then press Enter or Space to set it as the center. Relationships cannot be deleted or moved.",
    graphKeyboardDisabled: "Keyboard recentering is unavailable for graph nodes.",
    activeRelationships: "Current-center relationships",
    types: Object.freeze({ theme: "Theme", company: "Company", stock: "Stock", "industry-chain": "Industry chain", industry: "Industry" }),
  }),
});

export const RELATIONSHIP_GRAPH_INITIAL_CENTER = "ai-opportunity";

export const RELATIONSHIP_GRAPH_PRESENTATION: RelationshipGraphPresentation = Object.freeze({
  nodes: RELATIONSHIP_GRAPH_NODES,
  edges: RELATIONSHIP_GRAPH_EDGES,
  initialCenterId: RELATIONSHIP_GRAPH_INITIAL_CENTER,
  prototype: true,
  capability: "PROTOTYPE",
  provenance: Object.freeze({
    status: "PROTOTYPE",
    label: Object.freeze({ zh: "关系与系数仅用于交互原型", en: "Prototype relationships and coefficients" }),
  }),
});

const RELATIONSHIP_CAPABILITY_COPY = Object.freeze({
  zh: Object.freeze({
    AVAILABLE: Object.freeze({ eyebrow: "已连接关系", disclaimer: "已连接数据，按来源范围展示。", footer: "能力状态：可用" }),
    PARTIAL: Object.freeze({ eyebrow: "部分关系", disclaimer: "仅展示当前已连接的部分数据。", footer: "能力状态：部分可用" }),
    NOT_CONNECTED: Object.freeze({ eyebrow: "关系数据未连接", disclaimer: "当前没有可验证的关系数据。", footer: "能力状态：未连接" }),
  }),
  en: Object.freeze({
    AVAILABLE: Object.freeze({ eyebrow: "Available Relationships", disclaimer: "Connected data shown within its stated provenance.", footer: "Capability: Available" }),
    PARTIAL: Object.freeze({ eyebrow: "Partial Relationships", disclaimer: "Only the currently connected subset is shown.", footer: "Capability: Partial" }),
    NOT_CONNECTED: Object.freeze({ eyebrow: "Relationships Not Connected", disclaimer: "No verifiable relationship data is currently connected.", footer: "Capability: Not connected" }),
  }),
});

const RELATIONSHIP_METRIC_LABELS = Object.freeze({
  zh: Object.freeze({
    coefficient: "系数", "supply-chain": "供应链", "theme-industry": "主题行业", correlation: "相关性",
    "lead-lag": "领先滞后", "capital-flow": "资金流", "news-cooccurrence": "新闻共现", "co-movement": "联动",
    "relationship-score": "关联分",
  }),
  en: Object.freeze({
    coefficient: "Coefficient", "supply-chain": "Supply chain", "theme-industry": "Theme industry", correlation: "Correlation",
    "lead-lag": "Lead-lag", "capital-flow": "Capital flow", "news-cooccurrence": "News co-occurrence", "co-movement": "Co-movement",
    "relationship-score": "Relationship score",
  }),
});

const RELATIONSHIP_CAPABILITY_PRIORITY: Readonly<Record<RelationshipCapability, number>> = Object.freeze({
  AVAILABLE: 0,
  PARTIAL: 1,
  PROTOTYPE: 2,
  NOT_CONNECTED: 3,
});

export function resolveRelationshipCapability(
  ...capabilities: readonly RelationshipCapability[]
): RelationshipCapability {
  return capabilities.reduce<RelationshipCapability>(
    (resolved, capability) => (
      RELATIONSHIP_CAPABILITY_PRIORITY[capability] > RELATIONSHIP_CAPABILITY_PRIORITY[resolved]
        ? capability
        : resolved
    ),
    "AVAILABLE",
  );
}

function relationshipNodeCapability(
  presentationCapability: RelationshipCapability,
  node: RelationshipNode,
) {
  return resolveRelationshipCapability(
    presentationCapability,
    node.capability,
    node.prototype ? "PROTOTYPE" : "AVAILABLE",
  );
}

function relationshipEdgeCapability(
  presentationCapability: RelationshipCapability,
  edge: RelationshipEdge,
  nodeCapabilities: ReadonlyMap<string, RelationshipCapability>,
) {
  return resolveRelationshipCapability(
    presentationCapability,
    edge.provenance.status,
    nodeCapabilities.get(edge.source) ?? "NOT_CONNECTED",
    nodeCapabilities.get(edge.target) ?? "NOT_CONNECTED",
  );
}

export function describeRelationshipGraphPresentation(
  presentation: RelationshipGraphPresentation,
  locale: HomepageLocale,
) {
  const copy = RELATIONSHIP_GRAPH_COPY[locale];
  const effectiveCapability = resolveRelationshipCapability(
    presentation.capability,
    presentation.provenance.status,
    presentation.prototype ? "PROTOTYPE" : "AVAILABLE",
  );
  if (effectiveCapability === "PROTOTYPE") {
    return Object.freeze({
      eyebrow: copy.eyebrow,
      disclaimer: copy.disclaimer,
      footer: null,
      capability: effectiveCapability,
    });
  }
  const capability = RELATIONSHIP_CAPABILITY_COPY[locale][effectiveCapability];
  return Object.freeze({
    eyebrow: capability.eyebrow,
    disclaimer: `${presentation.provenance.label[locale]} · ${capability.disclaimer}`,
    footer: capability.footer,
    capability: effectiveCapability,
  });
}

export function resolveRelationshipNeighborhoodState(
  presentation: RelationshipGraphPresentation,
  activeNodeId: string | null,
): RelationshipNeighborhoodState {
  const validNodeIds = new Set(presentation.nodes.map(({ id }) => id));
  if (!activeNodeId || !validNodeIds.has(activeNodeId)) {
    return Object.freeze({
      activeNodeId: null,
      neighborNodeIds: Object.freeze([]),
      activeEdgeIds: Object.freeze([]),
      dimmedNodeIds: Object.freeze([]),
      dimmedEdgeIds: Object.freeze([]),
      visibleCoefficientCount: 0,
    });
  }

  const incidentEdges = presentation.edges.filter(({ source, target }) => (
    source === activeNodeId || target === activeNodeId
  ));
  const neighborNodeIds = incidentEdges.map(({ source, target }) => (
    source === activeNodeId ? target : source
  ));
  const activeEdgeIds = incidentEdges.map(({ id }) => id);
  const neighborIds = new Set(neighborNodeIds);
  const activeIds = new Set(activeEdgeIds);

  return Object.freeze({
    activeNodeId,
    neighborNodeIds: Object.freeze(neighborNodeIds),
    activeEdgeIds: Object.freeze(activeEdgeIds),
    dimmedNodeIds: Object.freeze(presentation.nodes
      .map(({ id }) => id)
      .filter((id) => id !== activeNodeId && !neighborIds.has(id))),
    dimmedEdgeIds: Object.freeze(presentation.edges
      .map(({ id }) => id)
      .filter((id) => !activeIds.has(id))),
    visibleCoefficientCount: activeEdgeIds.length,
  });
}

export function formatRelationshipAmount(value: RelationshipValue | undefined, locale: HomepageLocale) {
  if (!value || !Number.isFinite(value.amount)) return null;
  return value.scale === "coefficient"
    ? value.amount.toFixed(2)
    : new Intl.NumberFormat(locale === "zh" ? "zh-CN" : "en-US", { maximumFractionDigits: 4 }).format(value.amount);
}

export function formatRelationshipValue(value: RelationshipValue | undefined, locale: HomepageLocale) {
  const amount = formatRelationshipAmount(value, locale);
  if (!value || amount === null) return null;
  const direction = value.direction === "source-to-target" ? "→" : value.direction === "target-to-source" ? "←" : "↔";
  const scale = value.scale && value.scale !== value.metric ? value.scale : null;
  return [
    `${RELATIONSHIP_METRIC_LABELS[locale][value.metric]} ${amount}`,
    scale,
    value.unit || null,
    direction,
  ].filter(Boolean).join(" · ");
}

export function formatRelationshipCapabilityStatus(
  capability: RelationshipCapability,
  locale: HomepageLocale,
) {
  if (capability === "PROTOTYPE") return locale === "zh" ? "原型" : "Prototype";
  if (capability === "PARTIAL") return locale === "zh" ? "部分" : "Partial";
  return null;
}

export function projectRelationshipGraph(
  presentation: RelationshipGraphPresentation,
  centerId: string,
) {
  const presentationCapability = resolveRelationshipCapability(
    presentation.capability,
    presentation.provenance.status,
    presentation.prototype ? "PROTOTYPE" : "AVAILABLE",
  );
  if (presentationCapability === "NOT_CONNECTED") {
    const subject = presentation.nodes[0];
    if (presentation.preserveIsolatedSubject === true && presentation.nodes.length === 1
      && presentation.edges.length === 0 && subject?.type === "stock"
      && subject.id === presentation.initialCenterId && subject.capability === "NOT_CONNECTED") {
      return Object.freeze({ centerId: subject.id, nodes: Object.freeze([subject]), edges: Object.freeze([]) });
    }
    return Object.freeze({ centerId: null, nodes: Object.freeze([]), edges: Object.freeze([]) });
  }
  const nodeCapabilities = new Map(presentation.nodes.map((node) => [
    node.id,
    relationshipNodeCapability(presentationCapability, node),
  ]));
  const nodesWithData = presentation.nodes.filter((node) => nodeCapabilities.get(node.id) !== "NOT_CONNECTED");
  const nodeIdsWithData = new Set(nodesWithData.map((node) => node.id));
  const edgesWithData = presentation.edges.filter((edge) => (
    relationshipEdgeCapability(presentationCapability, edge, nodeCapabilities) !== "NOT_CONNECTED"
    && nodeIdsWithData.has(edge.source)
    && nodeIdsWithData.has(edge.target)
  ));
  if (edgesWithData.length === 0) {
    if (nodesWithData.length === 1) {
      return Object.freeze({
        centerId: nodesWithData[0]!.id,
        nodes: Object.freeze([nodesWithData[0]!]),
        edges: Object.freeze([]),
      });
    }
    return Object.freeze({ centerId: null, nodes: Object.freeze([]), edges: Object.freeze([]) });
  }
  const connectedNodeIds = new Set(edgesWithData.flatMap((edge) => [edge.source, edge.target]));
  const centerExists = connectedNodeIds.has(centerId);
  const initialCenterExists = connectedNodeIds.has(presentation.initialCenterId);
  const firstConnectedId = nodesWithData.find((node) => connectedNodeIds.has(node.id))?.id ?? null;
  const resolvedCenterId = centerExists
    ? centerId
    : initialCenterExists
      ? presentation.initialCenterId
      : firstConnectedId;
  if (!resolvedCenterId) {
    return Object.freeze({ centerId: null, nodes: Object.freeze([]), edges: Object.freeze([]) });
  }
  const resolvedInitialCenterId = initialCenterExists ? presentation.initialCenterId : firstConnectedId;
  const edges = resolvedCenterId === resolvedInitialCenterId
    ? edgesWithData
    : edgesWithData.filter(
      (edge) => edge.source === resolvedCenterId || edge.target === resolvedCenterId,
    );
  const visibleNodeIds = resolvedCenterId === resolvedInitialCenterId
    ? connectedNodeIds
    : new Set([resolvedCenterId, ...edges.flatMap((edge) => [edge.source, edge.target])]);
  const nodes = nodesWithData.filter((node) => visibleNodeIds.has(node.id));

  return Object.freeze({ centerId: resolvedCenterId, nodes, edges });
}

export function buildRelationshipGraphRenderModel(
  presentation: RelationshipGraphPresentation,
  centerId: string | null,
  locale: HomepageLocale,
) {
  const projection = projectRelationshipGraph(presentation, centerId ?? "");
  const presentationCapability = resolveRelationshipCapability(
    presentation.capability,
    presentation.provenance.status,
    presentation.prototype ? "PROTOTYPE" : "AVAILABLE",
  );
  const nodeCapabilities = new Map(presentation.nodes.map((node) => [
    node.id,
    relationshipNodeCapability(presentationCapability, node),
  ]));
  return Object.freeze({
    truth: describeRelationshipGraphPresentation(presentation, locale),
    nodes: Object.freeze(projection.nodes.map((node) => Object.freeze({
      ...node,
      effectiveCapability: nodeCapabilities.get(node.id) ?? "NOT_CONNECTED",
    }))),
    edges: Object.freeze(projection.edges.map((edge) => Object.freeze({
      ...edge,
      effectiveCapability: relationshipEdgeCapability(presentationCapability, edge, nodeCapabilities),
      semanticValue: formatRelationshipValue(edge.value, locale),
      compactValue: formatRelationshipAmount(edge.value, locale),
    }))),
  });
}

export type RelationshipGraphPosition = Readonly<{ x: number; y: number }>;

export type RelationshipGraphState = Readonly<{
  centerId: string | null;
  history: readonly string[];
  transition: Readonly<{ fromCenterId: string; toCenterId: string; sequence: number }> | null;
  announcementCenterId: string | null;
}>;

export type RelationshipGraphAction =
  | Readonly<{ type: "activate"; nodeId: string; presentation: RelationshipGraphPresentation }>
  | Readonly<{ type: "back"; presentation: RelationshipGraphPresentation }>
  | Readonly<{ type: "replace"; presentation: RelationshipGraphPresentation }>;

export function createRelationshipGraphState(
  presentation: RelationshipGraphPresentation,
): RelationshipGraphState {
  const centerId = projectRelationshipGraph(presentation, presentation.initialCenterId).centerId;
  return Object.freeze({
    centerId,
    history: Object.freeze([]),
    transition: null,
    announcementCenterId: null,
  });
}

export function reconcileRelationshipGraphState(
  presentation: RelationshipGraphPresentation,
  state: RelationshipGraphState,
): RelationshipGraphState {
  const root = createRelationshipGraphState(presentation);
  const validIds = new Set(projectRelationshipGraph(presentation, root.centerId ?? "").nodes.map((node) => node.id));
  if (!state.centerId || !validIds.has(state.centerId)) {
    return root;
  }
  const history = state.history.filter((nodeId) => validIds.has(nodeId));
  const transitionIsValid = !state.transition
    || (validIds.has(state.transition.fromCenterId) && validIds.has(state.transition.toCenterId));
  if (history.length === state.history.length && transitionIsValid) return state;
  return Object.freeze({ ...state, history: Object.freeze(history), transition: null });
}

export function relationshipGraphReducer(
  state: RelationshipGraphState,
  action: RelationshipGraphAction,
): RelationshipGraphState {
  const current = reconcileRelationshipGraphState(action.presentation, state);
  if (action.type === "replace") {
    if (!current.transition) return current;
    return Object.freeze({ ...current, transition: null });
  }

  if (action.type === "back") {
    const previous = current.history.at(-1);
    const fromCenterId = current.centerId;
    if (!previous || !fromCenterId) return current;
    return Object.freeze({
      centerId: previous,
      history: Object.freeze(current.history.slice(0, -1)),
      transition: Object.freeze({
        fromCenterId,
        toCenterId: previous,
        sequence: (current.transition?.sequence ?? 0) + 1,
      }),
      announcementCenterId: previous,
    });
  }

  const targetExists = projectRelationshipGraph(action.presentation, action.nodeId).centerId === action.nodeId;
  const fromCenterId = current.centerId;
  if (!fromCenterId || !targetExists || action.nodeId === fromCenterId) return current;
  return Object.freeze({
    centerId: action.nodeId,
    history: Object.freeze([...current.history, fromCenterId]),
    transition: Object.freeze({
      fromCenterId,
      toCenterId: action.nodeId,
      sequence: (current.transition?.sequence ?? 0) + 1,
    }),
    announcementCenterId: action.nodeId,
  });
}

type RelationshipGraphGrid = Readonly<{
  columns: number;
  rows: number;
  width: number;
  height: number;
}>;

function resolveRelationshipGraphGrid(
  dimensions: Readonly<{ width: number; height: number }>,
  nodeCount: number,
): RelationshipGraphGrid {
  const clearance = 12;
  const padding = 12;
  let best: RelationshipGraphGrid | null = null;
  let bestArea = -1;
  for (let columns = 1; columns <= Math.max(1, nodeCount); columns += 1) {
    const rows = Math.ceil(Math.max(1, nodeCount) / columns);
    const width = Math.min(180, (dimensions.width - padding * 2 - clearance * (columns - 1)) / columns);
    const height = Math.min(94, (dimensions.height - padding * 2 - clearance * (rows - 1)) / rows);
    if (width < 44 || height < 44) continue;
    const area = width * height;
    if (area > bestArea) {
      bestArea = area;
      best = Object.freeze({ columns, rows, width, height });
    }
  }
  return best ?? Object.freeze({
    columns: Math.max(1, Math.ceil(Math.sqrt(Math.max(1, nodeCount)))),
    rows: Math.max(1, Math.ceil(Math.max(1, nodeCount) / Math.max(1, Math.ceil(Math.sqrt(Math.max(1, nodeCount)))))),
    width: 44,
    height: 44,
  });
}

export function relationshipGraphNodeSize(
  dimensions: Readonly<{ width: number; height: number }>,
  nodeCount = 7,
) {
  if (nodeCount > 7) {
    const grid = resolveRelationshipGraphGrid(dimensions, nodeCount);
    return Object.freeze({ width: grid.width, height: grid.height });
  }
  return Object.freeze({
    width: Math.min(180, dimensions.width * (dimensions.width < 480 ? 0.26 : 0.28)),
    height: 94,
  });
}

export function layoutRelationshipGraph(
  presentation: RelationshipGraphPresentation,
  centerId: string,
  dimensions: Readonly<{ width: number; height: number }> = Object.freeze({ width: 760, height: 440 }),
) {
  const projection = projectRelationshipGraph(presentation, centerId);
  const peripheral = projection.nodes.filter((node) => node.id !== projection.centerId);
  const positions = new Map<string, RelationshipGraphPosition>();
  if (!projection.centerId) return positions;
  positions.set(projection.centerId, Object.freeze({ x: 0.5, y: 0.48 }));

  if (peripheral.length === 1) {
    if (presentation.nodes.length > 7) {
      const { width: nodeWidth } = relationshipGraphNodeSize(dimensions, presentation.nodes.length);
      const padding = 12;
      const leftX = (padding + nodeWidth / 2) / dimensions.width;
      const rightX = 1 - leftX;
      positions.set(projection.centerId, Object.freeze({ x: leftX, y: 0.48 }));
      positions.set(peripheral[0]!.id, Object.freeze({ x: rightX, y: 0.48 }));
      return positions;
    }
    positions.set(peripheral[0]!.id, Object.freeze({ x: 0.86, y: 0.48 }));
    return positions;
  }

  if (projection.nodes.length > 7) {
    const grid = resolveRelationshipGraphGrid(dimensions, projection.nodes.length);
    const { width: nodeWidth, height: nodeHeight, columns } = grid;
    const clearance = 12;
    const rows = Math.ceil(projection.nodes.length / columns);
    const gridWidth = columns * nodeWidth + Math.max(0, columns - 1) * clearance;
    const gridHeight = rows * nodeHeight + Math.max(0, rows - 1) * clearance;
    const left = Math.max(0, (dimensions.width - gridWidth) / 2);
    const top = Math.max(0, (dimensions.height - gridHeight) / 2);
    const slots = Array.from({ length: projection.nodes.length }, (_, index) => Object.freeze({
      x: (left + (index % columns) * (nodeWidth + clearance) + nodeWidth / 2) / dimensions.width,
      y: (top + Math.floor(index / columns) * (nodeHeight + clearance) + nodeHeight / 2) / dimensions.height,
    })).sort((a, b) => (
      Math.hypot(a.x - 0.5, a.y - 0.48) - Math.hypot(b.x - 0.5, b.y - 0.48)
      || a.y - b.y
      || a.x - b.x
    ));
    [projection.nodes.find((node) => node.id === projection.centerId)!, ...peripheral].forEach((node, index) => {
      positions.set(node.id, slots[index]!);
    });
    return positions;
  }

  peripheral.forEach((node, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / Math.max(peripheral.length, 1);
    positions.set(node.id, Object.freeze({
      x: 0.5 + Math.cos(angle) * 0.36,
      y: 0.48 + Math.sin(angle) * 0.36,
    }));
  });
  return positions;
}

function clampTransitionProgress(progress: number) {
  return Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
}

export function interpolateRelationshipPosition(
  from: RelationshipGraphPosition,
  to: RelationshipGraphPosition,
  progress: number,
): RelationshipGraphPosition {
  const clamped = clampTransitionProgress(progress);
  return Object.freeze({
    x: from.x + (to.x - from.x) * clamped,
    y: from.y + (to.y - from.y) * clamped,
  });
}

type RelationshipGraphPixelPosition = Readonly<{ x: number; y: number }>;

export type RelationshipGraphCenterSwapPlan = Readonly<{
  safeSeparation: number;
  selectedPath: readonly RelationshipGraphPosition[];
  selectedApproachPath: readonly RelationshipGraphPosition[];
  selectedFinishPath: readonly RelationshipGraphPosition[];
  selectedApproachMoves: boolean;
  formerCenterPath: readonly RelationshipGraphPosition[];
  surroundingPaths: ReadonlyMap<string, readonly RelationshipGraphPosition[]>;
  surroundingWindows: ReadonlyMap<string, Readonly<{ start: number; end: number }>>;
}>;

const RELATIONSHIP_TRANSITION_SAFE_SEPARATION = 12;

function relationshipPixelPosition(
  position: RelationshipGraphPosition,
  dimensions: Readonly<{ width: number; height: number }>,
): RelationshipGraphPixelPosition {
  return Object.freeze({ x: position.x * dimensions.width, y: position.y * dimensions.height });
}

function relationshipNormalizedPosition(
  position: RelationshipGraphPixelPosition,
  dimensions: Readonly<{ width: number; height: number }>,
): RelationshipGraphPosition {
  return Object.freeze({ x: position.x / dimensions.width, y: position.y / dimensions.height });
}

function relationshipPositionDistance(a: RelationshipGraphPixelPosition, b: RelationshipGraphPixelPosition) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function relationshipTransitionRect(
  position: RelationshipGraphPixelPosition,
  nodeSize: Readonly<{ width: number; height: number }>,
) {
  return Object.freeze({
    left: position.x - nodeSize.width / 2,
    right: position.x + nodeSize.width / 2,
    top: position.y - nodeSize.height / 2,
    bottom: position.y + nodeSize.height / 2,
  });
}

function relationshipTransitionRectClearance(
  a: ReturnType<typeof relationshipTransitionRect>,
  b: ReturnType<typeof relationshipTransitionRect>,
) {
  return Math.hypot(
    Math.max(0, a.left - b.right, b.left - a.right),
    Math.max(0, a.top - b.bottom, b.top - a.bottom),
  );
}

type RelationshipTransitionObstacle = Readonly<{
  id: string;
  position: RelationshipGraphPixelPosition;
  size: Readonly<{ width: number; height: number }>;
}>;

function relationshipTransitionPositionIsSafe(
  position: RelationshipGraphPixelPosition,
  obstacles: readonly RelationshipTransitionObstacle[],
  nodeSize: Readonly<{ width: number; height: number }>,
  safeSeparation: number,
) {
  const rect = relationshipTransitionRect(position, nodeSize);
  return obstacles.every((obstacle) => relationshipTransitionRectClearance(
    rect,
    relationshipTransitionRect(obstacle.position, obstacle.size),
  ) >= safeSeparation - 0.01);
}

function relationshipTransitionSegmentIsSafe(
  from: RelationshipGraphPixelPosition,
  to: RelationshipGraphPixelPosition,
  obstacles: readonly RelationshipTransitionObstacle[],
  nodeSize: Readonly<{ width: number; height: number }>,
  safeSeparation: number,
) {
  const distance = relationshipPositionDistance(from, to);
  const samples = Math.max(40, Math.ceil(distance / 4));
  for (let sample = 0; sample <= samples; sample += 1) {
    const position = interpolateRelationshipPosition(from, to, sample / samples);
    if (!relationshipTransitionPositionIsSafe(position, obstacles, nodeSize, safeSeparation)) {
      return false;
    }
  }
  return true;
}

function relationshipTransitionPathIsSafe(
  path: readonly RelationshipGraphPixelPosition[],
  obstacles: readonly RelationshipTransitionObstacle[],
  nodeSize: Readonly<{ width: number; height: number }>,
  safeSeparation: number,
) {
  return path.slice(1).every((position, index) => relationshipTransitionSegmentIsSafe(
    path[index]!,
    position,
    obstacles,
    nodeSize,
    safeSeparation,
  ));
}

function relationshipTransitionPathLength(path: readonly RelationshipGraphPixelPosition[]) {
  return path.slice(1).reduce(
    (total, position, index) => total + relationshipPositionDistance(path[index]!, position),
    0,
  );
}

function findShortestSafeRelationshipPath(
  from: RelationshipGraphPixelPosition,
  to: RelationshipGraphPixelPosition,
  obstacles: readonly RelationshipTransitionObstacle[],
  nodeSize: Readonly<{ width: number; height: number }>,
  dimensions: Readonly<{ width: number; height: number }>,
  safeSeparation: number,
) {
  const minX = nodeSize.width / 2;
  const maxX = dimensions.width - nodeSize.width / 2;
  const minY = nodeSize.height / 2;
  const maxY = dimensions.height - nodeSize.height / 2;
  const xLanes = new Set([minX, maxX]);
  const yLanes = new Set([minY, maxY]);
  for (const obstacle of obstacles) {
    const halfWidth = (nodeSize.width + obstacle.size.width) / 2 + safeSeparation;
    const halfHeight = (nodeSize.height + obstacle.size.height) / 2 + safeSeparation;
    xLanes.add(Math.max(minX, Math.min(maxX, obstacle.position.x - halfWidth)));
    xLanes.add(Math.max(minX, Math.min(maxX, obstacle.position.x + halfWidth)));
    yLanes.add(Math.max(minY, Math.min(maxY, obstacle.position.y - halfHeight)));
    yLanes.add(Math.max(minY, Math.min(maxY, obstacle.position.y + halfHeight)));
  }
  const candidates: RelationshipGraphPixelPosition[][] = [[from, to]];
  for (const x of xLanes) candidates.push([from, Object.freeze({ x, y: from.y }), Object.freeze({ x, y: to.y }), to]);
  for (const y of yLanes) candidates.push([from, Object.freeze({ x: from.x, y }), Object.freeze({ x: to.x, y }), to]);
  return candidates
    .filter((path) => relationshipTransitionPathIsSafe(path, obstacles, nodeSize, safeSeparation))
    .toSorted((a, b) => relationshipTransitionPathLength(a) - relationshipTransitionPathLength(b))[0] ?? null;
}

function interpolateRelationshipPath(
  path: readonly RelationshipGraphPosition[],
  progress: number,
) {
  if (path.length <= 1) return path[0]!;
  const clamped = clampTransitionProgress(progress);
  const segmentProgress = clamped * (path.length - 1);
  const segmentIndex = Math.min(path.length - 2, Math.floor(segmentProgress));
  return interpolateRelationshipPosition(
    path[segmentIndex]!,
    path[segmentIndex + 1]!,
    segmentProgress - segmentIndex,
  );
}

const relationshipCenterSwapPlanCache = new WeakMap<RelationshipGraphPresentation, Map<string, RelationshipGraphCenterSwapPlan>>();

function computeRelationshipGraphCenterSwapPlan(
  presentation: RelationshipGraphPresentation,
  fromCenterId: string,
  toCenterId: string,
  dimensions: Readonly<{ width: number; height: number }> = Object.freeze({ width: 760, height: 440 }),
): RelationshipGraphCenterSwapPlan {
  const fromPositions = layoutRelationshipGraph(presentation, fromCenterId, dimensions);
  const toPositions = layoutRelationshipGraph(presentation, toCenterId, dimensions);
  const formerStart = fromPositions.get(fromCenterId) ?? toPositions.get(fromCenterId) ?? Object.freeze({ x: 0.5, y: 0.48 });
  const formerEnd = toPositions.get(fromCenterId) ?? formerStart;
  const selectedStart = fromPositions.get(toCenterId) ?? toPositions.get(toCenterId) ?? formerStart;
  const selectedEnd = toPositions.get(toCenterId) ?? selectedStart;
  const nodeSize = relationshipGraphNodeSize(dimensions, presentation.nodes.length);
  const safeSeparation = RELATIONSHIP_TRANSITION_SAFE_SEPARATION;
  const formerStartPx = relationshipPixelPosition(formerStart, dimensions);
  const formerEndPx = relationshipPixelPosition(formerEnd, dimensions);
  const selectedStartPx = relationshipPixelPosition(selectedStart, dimensions);
  const selectedEndPx = relationshipPixelPosition(selectedEnd, dimensions);
  const sharedIds = [...fromPositions.keys()].filter((id) => toPositions.has(id));
  const surroundingIds = sharedIds.filter((id) => id !== fromCenterId && id !== toCenterId);
  const sourceObstacles = surroundingIds.map((id) => Object.freeze({
    id,
    position: relationshipPixelPosition(fromPositions.get(id)!, dimensions),
    size: nodeSize,
  }));
  const formerObstacle = Object.freeze({ id: fromCenterId, position: formerStartPx, size: nodeSize });
  // The first movement is always toward the selected destination. The node may
  // then dock at a graph/viewport-derived staging position so the former center
  // can vacate without crossing it.
  let directionStep: RelationshipGraphPixelPosition | null = null;
  for (let sample = 1; sample <= 10; sample += 1) {
    const candidate = interpolateRelationshipPosition(selectedStartPx, selectedEndPx, sample / 200);
    if (!relationshipTransitionPositionIsSafe(candidate, [formerObstacle, ...sourceObstacles], nodeSize, safeSeparation)) break;
    directionStep = candidate;
  }
  const selectedApproachMoves = directionStep !== null;
  directionStep ??= selectedStartPx;
  const minX = nodeSize.width / 2;
  const maxX = dimensions.width - nodeSize.width / 2;
  const minY = nodeSize.height / 2;
  const maxY = dimensions.height - nodeSize.height / 2;
  const stagingX = new Set([minX, maxX, selectedStartPx.x, selectedEndPx.x, formerStartPx.x, formerEndPx.x]);
  const stagingY = new Set([minY, maxY, selectedStartPx.y, selectedEndPx.y, formerStartPx.y, formerEndPx.y]);
  for (const obstacle of [formerObstacle, ...sourceObstacles]) {
    const xDistance = (nodeSize.width + obstacle.size.width) / 2 + safeSeparation;
    const yDistance = (nodeSize.height + obstacle.size.height) / 2 + safeSeparation;
    stagingX.add(Math.max(minX, Math.min(maxX, obstacle.position.x - xDistance)));
    stagingX.add(Math.max(minX, Math.min(maxX, obstacle.position.x + xDistance)));
    stagingY.add(Math.max(minY, Math.min(maxY, obstacle.position.y - yDistance)));
    stagingY.add(Math.max(minY, Math.min(maxY, obstacle.position.y + yDistance)));
  }
  const stagingCandidates = selectedApproachMoves
    ? [...stagingX].flatMap((x) => [...stagingY].map((y) => Object.freeze({ x, y })))
    : [selectedStartPx];
  const formerEndObstacle = Object.freeze({ id: fromCenterId, position: formerEndPx, size: nodeSize });
  let selectedApproachPx: RelationshipGraphPixelPosition | null = null;
  let selectedApproachPathPx: RelationshipGraphPixelPosition[] | null = null;
  let formerPathPx: RelationshipGraphPixelPosition[] | null = null;
  let selectedFinishPathPx: RelationshipGraphPixelPosition[] | null = null;
  let shortestTotal = Number.POSITIVE_INFINITY;
  for (const staging of stagingCandidates) {
    if (!relationshipTransitionPositionIsSafe(staging, [formerObstacle, formerEndObstacle, ...sourceObstacles], nodeSize, safeSeparation)) continue;
    const approachTail = selectedApproachMoves
      ? findShortestSafeRelationshipPath(directionStep, staging, [formerObstacle, ...sourceObstacles], nodeSize, dimensions, safeSeparation)
      : [selectedStartPx];
    if (!approachTail) continue;
    const approachPath = [selectedStartPx, directionStep, ...approachTail.slice(1)];
    const selectedApproachObstacle = Object.freeze({ id: toCenterId, position: staging, size: nodeSize });
    const candidateFormerPath = findShortestSafeRelationshipPath(
      formerStartPx,
      formerEndPx,
      [selectedApproachObstacle, ...sourceObstacles],
      nodeSize,
      dimensions,
      safeSeparation,
    );
    if (!candidateFormerPath) continue;
    const candidateFinishPath = findShortestSafeRelationshipPath(
      staging,
      selectedEndPx,
      [formerEndObstacle, ...sourceObstacles],
      nodeSize,
      dimensions,
      safeSeparation,
    );
    if (!candidateFinishPath) continue;
    const total = relationshipTransitionPathLength(approachPath)
      + relationshipTransitionPathLength(candidateFormerPath)
      + relationshipTransitionPathLength(candidateFinishPath);
    if (total >= shortestTotal) continue;
    shortestTotal = total;
    selectedApproachPx = staging;
    selectedApproachPathPx = approachPath;
    formerPathPx = candidateFormerPath;
    selectedFinishPathPx = candidateFinishPath;
  }
  if (!selectedApproachPx || !selectedApproachPathPx || !formerPathPx || !selectedFinishPathPx) {
    throw new Error(`No synchronously safe center-swap route exists for ${fromCenterId}->${toCenterId}`);
  }

  const surroundingPaths = new Map<string, readonly RelationshipGraphPosition[]>();
  const surroundingWindows = new Map<string, Readonly<{ start: number; end: number }>>();
  const currentPositions = new Map(surroundingIds.map((id) => [id, relationshipPixelPosition(fromPositions.get(id)!, dimensions)]));
  const remaining = new Set(surroundingIds);
  const ordered: string[] = [];
  while (remaining.size > 0) {
    let planned = false;
    for (const id of remaining) {
      const obstacles = [
        formerEndObstacle,
        Object.freeze({ id: toCenterId, position: selectedEndPx, size: nodeSize }),
        ...[...currentPositions].filter(([otherId]) => otherId !== id).map(([otherId, position]) => Object.freeze({ id: otherId, position, size: nodeSize })),
      ];
      const target = relationshipPixelPosition(toPositions.get(id)!, dimensions);
      const path = findShortestSafeRelationshipPath(currentPositions.get(id)!, target, obstacles, nodeSize, dimensions, safeSeparation);
      if (!path) continue;
      surroundingPaths.set(id, Object.freeze(path.map((position) => relationshipNormalizedPosition(position, dimensions))));
      currentPositions.set(id, target);
      remaining.delete(id);
      ordered.push(id);
      planned = true;
      break;
    }
    if (!planned) throw new Error(`No synchronously safe surrounding-node route exists for ${fromCenterId}->${toCenterId}`);
  }
  const surroundingSpan = ordered.length > 0 ? 0.36 / ordered.length : 0;
  ordered.forEach((id, index) => surroundingWindows.set(id, Object.freeze({
    start: 0.58 + index * surroundingSpan,
    end: 0.58 + (index + 1) * surroundingSpan,
  })));

  const selectedPathPx = Object.freeze([...selectedApproachPathPx, ...selectedFinishPathPx.slice(1)]);

  return Object.freeze({
    safeSeparation,
    selectedPath: Object.freeze(selectedPathPx.map((position) => relationshipNormalizedPosition(position, dimensions))),
    selectedApproachPath: Object.freeze(selectedApproachPathPx.map((position) => relationshipNormalizedPosition(position, dimensions))),
    selectedFinishPath: Object.freeze(selectedFinishPathPx.map((position) => relationshipNormalizedPosition(position, dimensions))),
    selectedApproachMoves,
    formerCenterPath: Object.freeze(formerPathPx.map((position) => relationshipNormalizedPosition(position, dimensions))),
    surroundingPaths,
    surroundingWindows,
  });
}

export function planRelationshipGraphCenterSwap(
  presentation: RelationshipGraphPresentation,
  fromCenterId: string,
  toCenterId: string,
  dimensions: Readonly<{ width: number; height: number }> = Object.freeze({ width: 760, height: 440 }),
): RelationshipGraphCenterSwapPlan {
  let presentationCache = relationshipCenterSwapPlanCache.get(presentation);
  if (!presentationCache) {
    presentationCache = new Map();
    relationshipCenterSwapPlanCache.set(presentation, presentationCache);
  }
  const key = `${fromCenterId}->${toCenterId}@${dimensions.width}x${dimensions.height}`;
  const cached = presentationCache.get(key);
  if (cached) return cached;
  const planned = computeRelationshipGraphCenterSwapPlan(presentation, fromCenterId, toCenterId, dimensions);
  presentationCache.set(key, planned);
  return planned;
}

export function resolveRelationshipGraphTransitionProgress(
  reducedMotion: boolean,
  progress: number,
) {
  return reducedMotion ? 1 : clampTransitionProgress(progress);
}

export function buildRelationshipGraphTransitionFrame(
  presentation: RelationshipGraphPresentation,
  fromCenterId: string | null,
  toCenterId: string | null,
  rawProgress: number,
  dimensions?: Readonly<{ width: number; height: number }>,
) {
  const progress = clampTransitionProgress(rawProgress);
  const fromProjection = projectRelationshipGraph(presentation, fromCenterId ?? "");
  const toProjection = projectRelationshipGraph(presentation, toCenterId ?? "");
  const fromPositions = layoutRelationshipGraph(presentation, fromProjection.centerId ?? "", dimensions);
  const toPositions = layoutRelationshipGraph(presentation, toProjection.centerId ?? "", dimensions);
  if (progress === 1) {
    return Object.freeze({
      nodes: toProjection.nodes,
      edges: toProjection.edges,
      positions: toPositions,
      nodeOpacity: new Map(toProjection.nodes.map((node) => [node.id, 1])),
      edgeOpacity: new Map(toProjection.edges.map((edge) => [edge.id, 1])),
      progress,
    });
  }

  const nodeIds = new Set([...fromProjection.nodes, ...toProjection.nodes].map((node) => node.id));
  const edgeIds = new Set([...fromProjection.edges, ...toProjection.edges].map((edge) => edge.id));
  const nodes = presentation.nodes.filter((node) => nodeIds.has(node.id));
  const edges = presentation.edges.filter((edge) => edgeIds.has(edge.id));
  const positions = new Map<string, RelationshipGraphPosition>();
  const nodeOpacity = new Map<string, number>();
  const edgeOpacity = new Map<string, number>();
  const exitEnd = 0.2;
  const nextCenterEnd = 0.8;
  const centerSwapPlan = fromProjection.centerId && toProjection.centerId
    ? planRelationshipGraphCenterSwap(
        presentation,
        fromProjection.centerId,
        toProjection.centerId,
        dimensions ?? Object.freeze({ width: 760, height: 440 }),
      )
    : null;

  for (const node of nodes) {
    const from = fromPositions.get(node.id) ?? toPositions.get(node.id)!;
    const to = toPositions.get(node.id) ?? from;
    const inFrom = fromPositions.has(node.id);
    const inTo = toPositions.has(node.id);
    const centerSwapProgress = clampTransitionProgress((progress - exitEnd) / (nextCenterEnd - exitEnd));
    if (centerSwapPlan && node.id === fromProjection.centerId && inFrom && inTo) {
      const formerStart = centerSwapPlan.selectedApproachMoves ? 0.18 : 0;
      const formerEnd = centerSwapPlan.selectedApproachMoves ? 0.38 : 0.3;
      positions.set(node.id, interpolateRelationshipPath(
        centerSwapPlan.formerCenterPath,
        clampTransitionProgress((centerSwapProgress - formerStart) / (formerEnd - formerStart)),
      ));
    } else if (centerSwapPlan && node.id === toProjection.centerId && inFrom && inTo) {
      const approachEnd = centerSwapPlan.selectedApproachMoves ? 0.18 : 0;
      const finishStart = centerSwapPlan.selectedApproachMoves ? 0.38 : 0.3;
      positions.set(node.id, centerSwapProgress < approachEnd
        ? interpolateRelationshipPath(centerSwapPlan.selectedApproachPath, centerSwapProgress / approachEnd)
        : centerSwapProgress < finishStart
          ? centerSwapPlan.selectedApproachPath.at(-1)!
          : interpolateRelationshipPath(centerSwapPlan.selectedFinishPath, clampTransitionProgress((centerSwapProgress - finishStart) / (0.58 - finishStart))));
    } else if (centerSwapPlan && inFrom && inTo && centerSwapPlan.surroundingPaths.has(node.id)) {
      const window = centerSwapPlan.surroundingWindows.get(node.id)!;
      positions.set(node.id, interpolateRelationshipPath(
        centerSwapPlan.surroundingPaths.get(node.id)!,
        clampTransitionProgress((centerSwapProgress - window.start) / (window.end - window.start)),
      ));
    } else if (inFrom && !inTo) {
      positions.set(node.id, from);
    } else if (!inFrom && inTo) {
      positions.set(node.id, to);
    } else {
      positions.set(node.id, interpolateRelationshipPosition(from, to, centerSwapProgress));
    }
    nodeOpacity.set(
      node.id,
      inFrom && inTo
        ? 1
        : inTo
          ? clampTransitionProgress((progress - nextCenterEnd) / (1 - nextCenterEnd))
          : 1 - clampTransitionProgress(progress / exitEnd),
    );
  }
  for (const edge of edges) {
    const inFrom = fromProjection.edges.some((item) => item.id === edge.id);
    const inTo = toProjection.edges.some((item) => item.id === edge.id);
    edgeOpacity.set(
      edge.id,
      inFrom && inTo
        ? 1
        : inTo
          ? clampTransitionProgress((progress - nextCenterEnd) / (1 - nextCenterEnd))
          : 1 - clampTransitionProgress(progress / exitEnd),
    );
  }

  return Object.freeze({
    nodes: nodes.filter((node) => (nodeOpacity.get(node.id) ?? 0) > 0),
    edges: edges.filter((edge) => (edgeOpacity.get(edge.id) ?? 0) > 0),
    positions,
    nodeOpacity,
    edgeOpacity,
    progress,
  });
}
