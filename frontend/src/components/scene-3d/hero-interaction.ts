import {
  RESEARCH_NETWORK_CONNECTIONS,
  type ResearchStage,
} from "./research-network";

export interface HeroInteractionOwners {
  pressedStage: ResearchStage | null;
  focusedStage: ResearchStage | null;
  domHoveredStage: ResearchStage | null;
  canvasHoveredStage: ResearchStage | null;
}

export interface HeroActivation {
  stage: ResearchStage;
  nonce: number;
}

interface ActivationModifiers {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export type HeroActivationInput =
  | ({ kind: "pointer"; button: number } & ActivationModifiers)
  | ({ kind: "keyboard"; key: string } & ActivationModifiers);

export function resolveHeroActiveStage(owners: HeroInteractionOwners): ResearchStage | null {
  return owners.pressedStage
    ?? owners.focusedStage
    ?? owners.domHoveredStage
    ?? owners.canvasHoveredStage;
}

export function shouldStartHeroActivation(input: HeroActivationInput): boolean {
  if (input.metaKey || input.ctrlKey || input.shiftKey || input.altKey) return false;
  return input.kind === "pointer" ? input.button === 0 : input.key === "Enter";
}

export function parseHeroMotionDuration(rawValue: string, fallbackMs: number): number {
  const raw = rawValue.trim();
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(raw);
  if (match === null) return fallbackMs;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) return fallbackMs;
  return parsed * (match[2] === "s" ? 1000 : 1);
}

export function resolveDownstreamConnectionIndexes(stage: ResearchStage): number[] {
  const result: number[] = [];
  const visited = new Set<ResearchStage>();
  let cursor: ResearchStage | null = stage;
  while (cursor !== null && !visited.has(cursor)) {
    visited.add(cursor);
    const index = RESEARCH_NETWORK_CONNECTIONS.findIndex((edge) => edge.from === cursor);
    if (index < 0) break;
    result.push(index);
    cursor = RESEARCH_NETWORK_CONNECTIONS[index].to;
  }
  return result;
}

function propagationLocalTime(
  edgeOrder: number,
  edgeCount: number,
  elapsedMs: number,
  durationMs: number,
  pointPhase: number,
): number {
  if (edgeCount <= 0 || durationMs <= 0 || elapsedMs <= 0) return 0;
  const edgeStart = (edgeOrder / edgeCount) * durationMs * 0.5;
  const pointDelay = pointPhase * durationMs * 0.12;
  const span = durationMs * 0.65;
  return Math.max(0, Math.min(1, (elapsedMs - edgeStart - pointDelay) / span));
}

export function resolvePropagationProgress(
  edgeOrder: number,
  edgeCount: number,
  elapsedMs: number,
  durationMs: number,
  pointPhase: number,
): number {
  return propagationLocalTime(edgeOrder, edgeCount, elapsedMs, durationMs, pointPhase);
}

export function resolvePropagationIntensity(
  edgeOrder: number,
  edgeCount: number,
  elapsedMs: number,
  durationMs: number,
  pointPhase: number,
): number {
  const progress = propagationLocalTime(edgeOrder, edgeCount, elapsedMs, durationMs, pointPhase);
  return progress <= 0 || progress >= 1 ? 0 : Math.sin(Math.PI * progress);
}
