export type ResearchStage =
  | "market-data"
  | "decision-engine"
  | "evidence"
  | "research-output";

export interface ResearchNetworkNode {
  id: ResearchStage;
  stage: ResearchStage;
  label: string;
  responsibility: string;
  input: string;
  output: string;
  desktopPosition: [number, number, number];
  mobilePosition: [number, number, number];
  color: string;
  size: number;
  core?: boolean;
}

export interface ResearchNetworkTransform {
  position: [number, number, number];
  scale: number;
}

export interface ResearchNetworkConnection {
  from: ResearchStage;
  to: ResearchStage;
  primary: true;
}

export const DESKTOP_RESEARCH_NETWORK_TRANSFORM: ResearchNetworkTransform = {
  position: [1.1, 0, 0],
  scale: 1,
};

export const COMPACT_RESEARCH_NETWORK_TRANSFORM: ResearchNetworkTransform = {
  position: [-0.76, 3.35, 0],
  scale: 0.54,
};

export const TALL_RESEARCH_NETWORK_TRANSFORM: ResearchNetworkTransform = {
  position: [-0.76, 3.55, 0],
  scale: 0.54,
};

export const RESEARCH_NETWORK_NODES: readonly ResearchNetworkNode[] = [
  {
    id: "market-data",
    stage: "market-data",
    label: "Market Data",
    responsibility: "Normalize multi-source market inputs for research",
    input: "Market feeds and source records",
    output: "Standardized research inputs",
    desktopPosition: [2.3, 3, -2.4],
    mobilePosition: [2, 2.8, -2.4],
    color: "#93c5fd",
    size: 0.72,
  },
  {
    id: "decision-engine",
    stage: "decision-engine",
    label: "AI Research / Decision Engine",
    responsibility: "Transform normalized inputs into traceable research judgments",
    input: "Standardized research inputs",
    output: "Weighted research evidence",
    desktopPosition: [5.2, 1.2, 0.3],
    mobilePosition: [4.6, 1, 0.3],
    color: "#67e8f9",
    size: 1.05,
    core: true,
  },
  {
    id: "evidence",
    stage: "evidence",
    label: "Evidence",
    responsibility: "Organize supporting and contradictory evidence for verification",
    input: "Weighted research evidence",
    output: "Reviewable evidence chain",
    desktopPosition: [3.8, -1.8, -1.4],
    mobilePosition: [3.6, -1.5, -1.4],
    color: "#a5b4fc",
    size: 0.78,
  },
  {
    id: "research-output",
    stage: "research-output",
    label: "Research Output",
    responsibility: "Deliver the validated conclusion through the research surfaces",
    input: "Reviewable evidence chain",
    output: "Ranking, detail, signals, and reports",
    desktopPosition: [6.5, -3.5, 0.8],
    mobilePosition: [5.9, -3, 0.8],
    color: "#7dd3fc",
    size: 0.76,
  },
] as const;

export const RESEARCH_NETWORK_CONNECTIONS: readonly ResearchNetworkConnection[] = [
  { from: "market-data", to: "decision-engine", primary: true },
  { from: "decision-engine", to: "evidence", primary: true },
  { from: "evidence", to: "research-output", primary: true },
] as const;
