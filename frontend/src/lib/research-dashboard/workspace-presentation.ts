import type { EvidenceWorkspace } from "../research-evidence/contract";

const WORKSPACE_OWNED_HASHES = Object.freeze([
  "evidence-summary",
  "price-activity",
  "score-decomposition",
  "market-context",
  "timeline",
  "raw-evidence",
] as const);

export const WORKSPACE_ENTRANCE_DURATION_MS = 1200;
export const WORKSPACE_ENTRANCE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
export const WORKSPACE_ENTRANCE_SETTLE_EVENT = "theme-alpha:workspace-entrance-settle";
export const WORKSPACE_CHART_SEMANTIC_FINAL_EVENT = "theme-alpha:workspace-chart-semantic-final";
export const WORKSPACE_OPENING_STATE_EVENT = "theme-alpha:workspace-opening-state";

type WorkspaceEntranceTarget = {
  dataset: Record<string, string | undefined>;
  dispatchEvent: (event: Event) => boolean;
};

type WorkspaceEntranceEventTarget = WorkspaceEntranceTarget & {
  addEventListener: (type: string, listener: EventListener) => void;
  removeEventListener: (type: string, listener: EventListener) => void;
};

type WorkspaceEntranceClock = {
  now: () => number;
  setTimeout: (callback: () => void, delay: number) => unknown;
  clearTimeout: (timer: unknown) => void;
};

type WorkspaceEntranceReason =
  | "anchor"
  | "chart-error"
  | "deadline"
  | "dock-complete"
  | "interaction"
  | "reduced-motion";

type WorkspaceEntranceCoordinator = Readonly<{
  snapshot: () => WorkspaceOpeningSnapshot;
  subscribe: (listener: (snapshot: WorkspaceOpeningSnapshot) => void) => () => void;
  start: (startedAt: number, reducedMotion: boolean) => boolean;
  reconcile: () => boolean;
  resolveChart: (input: { activityAvailable: boolean }) => boolean;
  resolveChartError: () => boolean;
  requestInteractionSettle: () => boolean;
  destroy: () => void;
}>;

const WORKSPACE_ENTRANCE_COORDINATORS = new WeakMap<object, WorkspaceEntranceCoordinator>();

type WorkspaceOpeningPhase = "initial" | "identity" | "price" | "activity" | "intelligence" | "stable";
type WorkspaceChartSemanticState = "pending" | "ready" | "unavailable";
type WorkspaceDockPhase = "waiting" | "revealing" | "stable";

export type WorkspaceOpeningSnapshot = Readonly<{
  phase: WorkspaceOpeningPhase;
  progress: number;
  klineProgress: number;
  volumeProgress: number;
  chartSemanticState: WorkspaceChartSemanticState;
  dockPhase: WorkspaceDockPhase;
  dockVisibility: "hidden" | "visible";
  reason: string | null;
}>;

const SYSTEM_WORKSPACE_CLOCK: WorkspaceEntranceClock = {
  now: () => performance.now(),
  setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimeout: (timer) => globalThis.clearTimeout(timer as ReturnType<typeof setTimeout>),
};

export function settleWorkspaceEntrance(target: WorkspaceEntranceTarget): boolean {
  if (target.dataset.workspaceEntranceState === "final" && target.dataset.workspaceEntranceProgress === "1") {
    return false;
  }
  target.dataset.workspaceEntranceState = "final";
  target.dataset.workspaceEntranceProgress = "1";
  target.dispatchEvent(new Event(WORKSPACE_ENTRANCE_SETTLE_EVENT));
  return true;
}

export function markWorkspaceChartSemanticFinal(target: WorkspaceEntranceTarget): boolean {
  if (target.dataset.workspaceChartSemanticState === "final") return false;
  target.dataset.workspaceChartSemanticState = "final";
  target.dispatchEvent(new Event(WORKSPACE_CHART_SEMANTIC_FINAL_EVENT));
  return true;
}

export function readWorkspaceEntranceSnapshot(target: WorkspaceEntranceTarget) {
  const numberFromDataset = (value: string | undefined) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return Object.freeze({
    phase: (target.dataset.workspaceOpeningPhase ?? "initial") as WorkspaceOpeningPhase,
    progress: numberFromDataset(target.dataset.workspaceEntranceProgress),
    klineProgress: numberFromDataset(target.dataset.workspacePriceProgress),
    volumeProgress: numberFromDataset(target.dataset.workspaceActivityProgress),
    chartSemanticState: (target.dataset.workspaceChartSemanticState ?? "pending") as WorkspaceChartSemanticState,
    dockPhase: (target.dataset.workspaceDockPhase ?? "waiting") as WorkspaceDockPhase,
    dockVisibility: (target.dataset.workspaceDockVisibility ?? "hidden") as "hidden" | "visible",
    reason: target.dataset.workspaceEntranceReason ?? null,
  }) satisfies WorkspaceOpeningSnapshot;
}

export function finalizeWorkspaceEntrance(
  target: WorkspaceEntranceTarget,
  reason: WorkspaceEntranceReason,
): boolean {
  const entranceChanged = target.dataset.workspaceEntranceState !== "final" || target.dataset.workspaceEntranceProgress !== "1";
  const chartChanged = target.dataset.workspaceChartSemanticState !== "final";
  if (!entranceChanged && !chartChanged) return false;
  target.dataset.workspaceEntranceState = "final";
  target.dataset.workspaceEntranceProgress = "1";
  target.dataset.workspaceChartSemanticState = "final";
  target.dataset.workspaceEntranceReason = reason;
  if (entranceChanged) target.dispatchEvent(new Event(WORKSPACE_ENTRANCE_SETTLE_EVENT));
  if (chartChanged) target.dispatchEvent(new Event(WORKSPACE_CHART_SEMANTIC_FINAL_EVENT));
  return true;
}

export function createWorkspaceEntranceCoordinator(
  target: WorkspaceEntranceEventTarget,
  clock: WorkspaceEntranceClock = SYSTEM_WORKSPACE_CLOCK,
): WorkspaceEntranceCoordinator {
  const existing = WORKSPACE_ENTRANCE_COORDINATORS.get(target);
  if (existing) return existing;
  const coordinator = buildWorkspaceEntranceCoordinator(target, clock);
  WORKSPACE_ENTRANCE_COORDINATORS.set(target, coordinator);
  return coordinator;
}

function buildWorkspaceEntranceCoordinator(
  target: WorkspaceEntranceEventTarget,
  clock: WorkspaceEntranceClock,
): WorkspaceEntranceCoordinator {
  let deadline: unknown = null;
  let started = false;
  const persistedStartedAt = Number(target.dataset.workspaceEntranceStartedAt);
  let startedAt = Number.isFinite(persistedStartedAt) ? persistedStartedAt : clock.now();
  let reducedMotion = false;
  let chartResolved = false;
  let chartError = false;
  let activityAvailable = true;
  let interactionRequested = false;
  let forceFinal = false;
  const clearDeadline = () => {
    if (deadline === null) return;
    clock.clearTimeout(deadline);
    deadline = null;
  };
  const writeSnapshot = (snapshot: WorkspaceOpeningSnapshot) => {
    const before = JSON.stringify(readWorkspaceEntranceSnapshot(target));
    target.dataset.workspaceOpeningPhase = snapshot.phase;
    target.dataset.workspaceEntranceState = snapshot.phase === "stable" ? "final" : snapshot.phase;
    target.dataset.workspaceEntranceProgress = String(snapshot.progress);
    target.dataset.workspacePriceProgress = String(snapshot.klineProgress);
    target.dataset.workspaceActivityProgress = String(snapshot.volumeProgress);
    target.dataset.workspaceChartSemanticState = snapshot.chartSemanticState;
    target.dataset.workspaceDockPhase = snapshot.dockPhase;
    target.dataset.workspaceDockVisibility = snapshot.dockVisibility;
    if (snapshot.reason) target.dataset.workspaceEntranceReason = snapshot.reason;
    const changed = before !== JSON.stringify(snapshot);
    if (changed) target.dispatchEvent(new Event(WORKSPACE_OPENING_STATE_EVENT));
    return changed;
  };
  const resolveSnapshot = (progress: number, reason: string | null): WorkspaceOpeningSnapshot => {
    const bounded = reducedMotion || forceFinal ? 1 : Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 1));
    const klineProgress = segment(bounded, 0.1, 0.55);
    const volumeProgress = segment(bounded, 0.3, 0.65);
    const thresholdReady = chartResolved && klineProgress >= 0.65 && (volumeProgress >= 0.35 || !activityAvailable);
    const semanticResolved = reducedMotion || chartError || thresholdReady;
    const chartSemanticState: WorkspaceChartSemanticState = chartError
      ? "unavailable"
      : semanticResolved
        ? "ready"
        : "pending";
    const stable = bounded === 1 && semanticResolved;
    const dockPhase: WorkspaceDockPhase = stable
      ? "stable"
      : semanticResolved && bounded >= 0.5
        ? "revealing"
        : "waiting";
    const phase: WorkspaceOpeningPhase = stable
      ? "stable"
      : bounded === 0
        ? "initial"
        : bounded < 0.1
          ? "identity"
          : bounded < 0.3
            ? "price"
            : bounded < 0.5 || !semanticResolved
              ? "activity"
              : "intelligence";
    return Object.freeze({
      phase,
      progress: bounded,
      klineProgress,
      volumeProgress,
      chartSemanticState,
      dockPhase,
      dockVisibility: dockPhase === "waiting" ? "hidden" as const : "visible" as const,
      reason,
    });
  };
  const reconcile = (reason: string | null = target.dataset.workspaceEntranceReason ?? null) => {
    reducedMotion = target.dataset.workspaceReducedMotion === "true";
    chartResolved = target.dataset.workspaceChartEngineState === "ready";
    chartError = target.dataset.workspaceChartEngineState === "error";
    activityAvailable = target.dataset.workspaceActivityAvailability !== "unavailable";
    interactionRequested = target.dataset.workspaceInteractionRequested === "true";
    forceFinal = forceFinal || target.dataset.workspaceDeadlineReached === "true";
    let progress = resolveWorkspaceEntranceProgress(startedAt, clock.now(), reducedMotion);
    if (interactionRequested && (chartResolved || chartError)) {
      forceFinal = true;
      progress = 1;
      reason = "interaction";
      clearDeadline();
    }
    const snapshot = resolveSnapshot(progress, reason);
    if (snapshot.phase === "stable") clearDeadline();
    return writeSnapshot(snapshot);
  };
  const controller = {
    snapshot: () => readWorkspaceEntranceSnapshot(target),
    subscribe(listener: (snapshot: ReturnType<typeof readWorkspaceEntranceSnapshot>) => void) {
      const reconcile = () => listener(readWorkspaceEntranceSnapshot(target));
      target.addEventListener(WORKSPACE_OPENING_STATE_EVENT, reconcile);
      reconcile();
      return () => {
        target.removeEventListener(WORKSPACE_OPENING_STATE_EVENT, reconcile);
      };
    },
    start(nextStartedAt: number, nextReducedMotion: boolean) {
      if (started) return reconcile();
      started = true;
      clearDeadline();
      startedAt = Number.isFinite(nextStartedAt) ? nextStartedAt : clock.now();
      target.dataset.workspaceEntranceStartedAt = String(startedAt);
      reducedMotion = nextReducedMotion;
      target.dataset.workspaceReducedMotion = String(nextReducedMotion);
      target.dataset.workspaceChartEngineState ||= "pending";
      target.dataset.workspaceActivityAvailability ||= "available";
      target.dataset.workspaceInteractionRequested ||= "false";
      chartResolved = target.dataset.workspaceChartEngineState === "ready";
      chartError = target.dataset.workspaceChartEngineState === "error";
      interactionRequested = target.dataset.workspaceInteractionRequested === "true";
      forceFinal = nextReducedMotion;
      if (nextReducedMotion) return writeSnapshot(resolveSnapshot(1, "reduced-motion"));
      writeSnapshot(resolveSnapshot(0, null));
      const elapsed = clock.now() - startedAt;
      const remaining = Number.isFinite(elapsed)
        ? Math.max(0, WORKSPACE_ENTRANCE_DURATION_MS - elapsed)
        : 0;
      if (remaining === 0) {
        forceFinal = true;
        target.dataset.workspaceDeadlineReached = "true";
        return writeSnapshot(resolveSnapshot(1, "deadline"));
      }
      deadline = clock.setTimeout(() => {
        deadline = null;
        forceFinal = true;
        target.dataset.workspaceDeadlineReached = "true";
        writeSnapshot(resolveSnapshot(1, "deadline"));
      }, remaining);
      return false;
    },
    reconcile: () => reconcile(),
    resolveChart(input: { activityAvailable: boolean }) {
      target.dataset.workspaceChartEngineState = "ready";
      target.dataset.workspaceActivityAvailability = input.activityAvailable ? "available" : "unavailable";
      chartResolved = true;
      chartError = false;
      activityAvailable = input.activityAvailable;
      return reconcile();
    },
    resolveChartError() {
      target.dataset.workspaceChartEngineState = "error";
      chartResolved = false;
      chartError = true;
      return reconcile("chart-error");
    },
    requestInteractionSettle() {
      target.dataset.workspaceInteractionRequested = "true";
      interactionRequested = true;
      return reconcile();
    },
    destroy() {
      clearDeadline();
      if (WORKSPACE_ENTRANCE_COORDINATORS.get(target) === controller) {
        WORKSPACE_ENTRANCE_COORDINATORS.delete(target);
      }
    },
  };
  return Object.freeze(controller);
}

export function resolveWorkspaceDockRevealTiming(
  progress: number,
  chartSemanticFinal: boolean,
  reducedMotion: boolean,
  settled: boolean,
) {
  if (reducedMotion || settled) {
    return Object.freeze({ state: "final" as const, delayMs: 0, durationMs: 0 });
  }
  if (!chartSemanticFinal) {
    return Object.freeze({ state: "waiting" as const, delayMs: 0, durationMs: 0 });
  }
  const bounded = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 1;
  if (bounded >= 1) {
    return Object.freeze({ state: "final" as const, delayMs: 0, durationMs: 0 });
  }
  return Object.freeze({
    state: "revealing" as const,
    delayMs: Math.round(Math.max(0, 0.75 - bounded) * WORKSPACE_ENTRANCE_DURATION_MS),
    durationMs: Math.round((1 - Math.max(0.75, bounded)) * WORKSPACE_ENTRANCE_DURATION_MS),
  });
}

export function resolveWorkspaceEntranceProgress(
  startedAt: number,
  now: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 1;
  if (!Number.isFinite(startedAt) || !Number.isFinite(now)) return 1;
  return Math.min(1, Math.max(0, (now - startedAt) / WORKSPACE_ENTRANCE_DURATION_MS));
}

export function resolveWorkspaceSegmentTiming(
  progress: number,
  start: number,
  end: number,
) {
  const bounded = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 1;
  if (bounded >= end) return Object.freeze({ delayMs: 0, durationMs: 0, complete: true });
  return Object.freeze({
    delayMs: Math.round(Math.max(0, start - bounded) * WORKSPACE_ENTRANCE_DURATION_MS),
    durationMs: Math.round((end - Math.max(start, bounded)) * WORKSPACE_ENTRANCE_DURATION_MS),
    complete: false,
  });
}

export function resolveWorkspaceChartRevealFrame(progress: number, reducedMotion: boolean) {
  const finiteProgress = Number.isFinite(progress) ? progress : 1;
  const bounded = reducedMotion ? 1 : Math.min(1, Math.max(0, finiteProgress));
  const klineProgress = segment(bounded, 0.2, 0.55);
  const volumeProgress = segment(bounded, 0.55, 0.75);
  return Object.freeze({
    progress: bounded,
    state: bounded === 0 ? "initial" as const : volumeProgress === 1 ? "final" as const : "revealing" as const,
    klineProgress,
    volumeProgress,
  });
}

type WorkspaceResearchContextInput = Pick<EvidenceWorkspace, "coverage" | "research_state" | "theme"> & {
  selected_company: Pick<EvidenceWorkspace["selected_company"], "subject">;
};

export function projectWorkspaceResearchContext(workspace: WorkspaceResearchContextInput) {
  const requiredCoverageKeys = ["stock_rows", "score_rows", "market_indices", "theme_index"] as const;
  const rawCoverage: unknown = workspace.coverage;
  const statuses = rawCoverage && typeof rawCoverage === "object"
    ? requiredCoverageKeys.map((key) => {
        const metric = (rawCoverage as Record<string, unknown>)[key];
        if (!metric || typeof metric !== "object") return null;
        const status = (metric as Record<string, unknown>).status;
        return status === "COMPLETE" || status === "INCOMPLETE" || status === "UNAVAILABLE"
          ? status
          : null;
      })
    : [];
  const coverageState = statuses.length !== requiredCoverageKeys.length || statuses.some((status) => status === null)
    ? "unavailable" as const
    : statuses.every((status) => status === "COMPLETE")
      ? "complete" as const
      : statuses.some((status) => status === "UNAVAILABLE")
        ? "unavailable" as const
        : "partial" as const;
  return Object.freeze({
    companyName: workspace.selected_company.subject.name,
    code: workspace.selected_company.subject.code,
    theme: workspace.theme.display_name,
    coverageState,
    researchState: workspace.research_state,
  });
}

export type WorkspaceEntranceFrame = {
  progress: number;
  state: "initial" | "identity" | "kline" | "volume" | "dock" | "final";
  identityProgress: number;
  klineProgress: number;
  volumeProgress: number;
  dockProgress: number;
};

export function resolveWorkspaceEntranceMode(
  hash: string,
  reducedMotion: boolean,
): "sequence" | "stable" {
  if (reducedMotion) return "stable";
  const anchor = hash.startsWith("#") ? hash.slice(1) : hash;
  return (WORKSPACE_OWNED_HASHES as readonly string[]).includes(anchor)
    ? "stable"
    : "sequence";
}

function segment(progress: number, start: number, end: number) {
  return Math.min(1, Math.max(0, (progress - start) / (end - start)));
}

export function resolveWorkspaceEntranceFrame(
  progress: number,
  reducedMotion: boolean,
): WorkspaceEntranceFrame {
  const finiteProgress = Number.isFinite(progress) ? progress : 0;
  const bounded = reducedMotion ? 1 : Math.min(1, Math.max(0, finiteProgress));
  return {
    progress: bounded,
    state: bounded === 0
      ? "initial"
      : bounded === 1
        ? "final"
        : bounded < 0.2
          ? "identity"
          : bounded < 0.55
            ? "kline"
            : bounded < 0.75
              ? "volume"
              : "dock",
    identityProgress: segment(bounded, 0, 0.2),
    klineProgress: segment(bounded, 0.2, 0.55),
    volumeProgress: segment(bounded, 0.55, 0.75),
    dockProgress: segment(bounded, 0.75, 1),
  };
}

export async function completeWorkspaceEntrance(
  completions: readonly Promise<unknown>[],
  isCancelled: () => boolean,
  markFinal: () => void,
): Promise<void> {
  try {
    await Promise.all(completions);
  } catch (error) {
    if (
      isCancelled() &&
      error instanceof DOMException &&
      error.name === "AbortError"
    ) return;
    throw error;
  }
  if (!isCancelled()) markFinal();
}

type WorkspaceContextInput = Pick<
  EvidenceWorkspace,
  "research_date" | "theme" | "theme_context" | "market_context"
>;

export const CONTEXT_REVEAL_DURATION_MS = 900;

export type ContextLimitation =
  | "THEME_HISTORY_UNAVAILABLE"
  | "THEME_HISTORY_PARTIAL"
  | "CURRENT_THEME_POINT_UNAVAILABLE"
  | "THEME_CONTEXT_PARTIAL"
  | "THEME_STRENGTH_UNAVAILABLE"
  | "MARKET_CONTEXT_UNAVAILABLE"
  | "MARKET_CONTEXT_PARTIAL";

export type ContextRevealFrame = {
  progress: number;
  state: "initial" | "revealing" | "final";
  visibleFraction: number;
};

export function resolveContextRevealFrame(
  progress: number,
  reducedMotion: boolean,
): ContextRevealFrame {
  const finiteProgress = Number.isFinite(progress) ? progress : 0;
  const bounded = reducedMotion ? 1 : Math.min(1, Math.max(0, finiteProgress));
  return {
    progress: bounded,
    state: bounded === 0 ? "initial" : bounded === 1 ? "final" : "revealing",
    visibleFraction: bounded,
  };
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function projectExactThemePoints(
  points: NonNullable<WorkspaceContextInput["theme_context"]>["index_history"],
  researchDate: string,
) {
  if (!isValidIsoDate(researchDate) || points.length === 0) return [];
  const dates = new Set<string>();
  const valid = points.every((point) => {
    if (!isValidIsoDate(point.date) || point.date > researchDate || dates.has(point.date)) return false;
    dates.add(point.date);
    return Number.isFinite(point.value) && (point.change_pct === null || Number.isFinite(point.change_pct));
  });
  if (!valid) return [];
  const projected = points.map((point) => ({ ...point })).sort((left, right) => left.date.localeCompare(right.date));
  return projected.at(-1)?.date === researchDate ? projected : [];
}

export function projectWorkspaceContext(workspace: WorkspaceContextInput) {
  const theme = workspace.theme_context;
  const market = workspace.market_context;
  const limitations: ContextLimitation[] = [];
  const points = theme?.index_availability === "AVAILABLE" && theme.date === workspace.research_date
    ? projectExactThemePoints(theme.index_history, workspace.research_date)
    : [];
  const currentPointIndex = theme?.date === workspace.research_date
    ? points.findIndex((point) => point.date === workspace.research_date)
    : -1;

  if (points.length === 0) limitations.push("THEME_HISTORY_UNAVAILABLE");
  else if (points.length < 60) limitations.push("THEME_HISTORY_PARTIAL");
  else if (currentPointIndex < 0) limitations.push("CURRENT_THEME_POINT_UNAVAILABLE");

  const strengthIsObserved = Boolean(
    theme &&
    theme.date === workspace.research_date &&
    (theme.evidence_quality === "FULL" || theme.evidence_quality === "PARTIAL") &&
    theme.strength_availability === "AVAILABLE" &&
    Number.isFinite(theme.strength_score) &&
    theme.strength_components.length > 0 &&
    theme.strength_components.every((component) =>
      component.availability === "AVAILABLE" &&
      component.calculation_state !== "NEUTRAL_FALLBACK" &&
      component.calculation_state !== "NOT_COMPUTED",
    ),
  );
  if (!strengthIsObserved) limitations.push("THEME_STRENGTH_UNAVAILABLE");
  else if (theme?.evidence_quality === "PARTIAL") limitations.push("THEME_CONTEXT_PARTIAL");

  const marketIsExact = Boolean(
    market &&
    market.date === workspace.research_date &&
    market.availability === "AVAILABLE" &&
    Number.isFinite(market.weighted_change_pct),
  );
  if (!marketIsExact) limitations.push("MARKET_CONTEXT_UNAVAILABLE");
  else if (market?.evidence_quality === "PARTIAL") limitations.push("MARKET_CONTEXT_PARTIAL");

  return {
    state: points.length === 0
      ? "unavailable" as const
      : limitations.length > 0
        ? "partial" as const
        : "available" as const,
    themeName: workspace.theme.display_name,
    date: workspace.research_date,
    points,
    currentPointIndex: currentPointIndex < 0 ? null : currentPointIndex,
    themeEvidenceQuality: theme?.date === workspace.research_date ? theme.evidence_quality : null,
    strength: strengthIsObserved && theme
      ? { value: theme.strength_score as number, availability: "AVAILABLE" as const }
      : null,
    market: marketIsExact && market
      ? {
          status: market.status,
          weightedChangePct: market.weighted_change_pct as number,
          evidenceQuality: market.evidence_quality,
        }
      : null,
    marketEvidenceQuality: market?.date === workspace.research_date ? market.evidence_quality : null,
    limitations,
  };
}

export function projectWorkspaceContextInterpretation(workspace: WorkspaceContextInput) {
  const context = projectWorkspaceContext(workspace);
  const first = context.points[0] ?? null;
  const latest = context.points.at(-1) ?? null;
  return {
    state: context.state,
    themeName: context.themeName,
    direction: context.points.length < 2 || !first || !latest
      ? null
      : latest.value > first.value
        ? "rising" as const
        : latest.value < first.value
          ? "falling" as const
          : "stable" as const,
  };
}

type WorkspaceEvidenceListInput = Pick<EvidenceWorkspace, "research_date" | "provenance"> & {
  selected_company: Pick<EvidenceWorkspace["selected_company"], "evidence_summary">;
};

export const EVIDENCE_LIST_REVEAL_DURATION_MS = 720;
export const EVIDENCE_LIST_MAX_ITEMS = 5;

export type EvidenceListSemantic =
  | "themeSupport"
  | "marketBehavior"
  | "priceStructure"
  | "dataGap";

export type EvidenceListTitleKind = "selection" | "marketTheme" | "conditions" | "gap";

export type EvidenceReaderFact =
  | Readonly<{ kind: "themeSupport"; date: string; changePct: number }>
  | Readonly<{ kind: "marketBehavior"; date: string }>
  | Readonly<{ kind: "priceStructure"; date: string }>
  | Readonly<{ kind: "dataGap" }>;

export type EvidenceSourceClass = "themeHistory" | "marketContext" | "priceActivity" | "researchCoverage";

export type EvidenceListRevealFrame = {
  progress: number;
  state: "initial" | "revealing" | "final";
  itemProgress: number[];
};

export function resolveEvidenceListRevealFrame(
  progress: number,
  itemCount: number,
  reducedMotion: boolean,
): EvidenceListRevealFrame {
  const finiteProgress = Number.isFinite(progress) ? progress : 0;
  const bounded = reducedMotion ? 1 : Math.min(1, Math.max(0, finiteProgress));
  const count = Number.isFinite(itemCount) ? Math.min(EVIDENCE_LIST_MAX_ITEMS, Math.max(0, Math.floor(itemCount))) : 0;
  const staggerWindow = Math.max(0.5, 1 - Math.max(0, count - 1) * 0.12);
  return {
    progress: bounded,
    state: bounded === 0 ? "initial" : bounded === 1 ? "final" : "revealing",
    itemProgress: Array.from({ length: count }, (_, index) =>
      Math.min(1, Math.max(0, (bounded - index * 0.12) / staggerWindow))),
  };
}

function isValidPersistedSourceDate(value: string | null, researchDate: string): value is string {
  return value !== null && isValidIsoDate(value) && value <= researchDate;
}

function titleKindForEvidenceSemantic(semantic: EvidenceListSemantic): EvidenceListTitleKind {
  if (semantic === "themeSupport" || semantic === "marketBehavior") return "marketTheme";
  if (semantic === "priceStructure") return "conditions";
  return "gap";
}

function isBoundedSingleFactSentence(value: string): boolean {
  const text = value.trim();
  if (text.length === 0 || text.length > 180 || !/[.!?。！？]$/u.test(text)) return false;
  const body = text.slice(0, -1);
  return !/[!?。！？]|\.(?=\s|$)/u.test(body);
}

type EvidenceProjectionSource = Readonly<{
  id: string;
  date: string | null;
  availability: "AVAILABLE" | "UNAVAILABLE" | "NOT_APPLICABLE";
  logicalResource: string;
  fields: readonly string[];
  observedSource: string | null;
  observedSourceAvailability: "AVAILABLE" | "UNAVAILABLE" | "NOT_APPLICABLE";
}>;

function evidenceSourceClass(logicalResource: string): EvidenceSourceClass {
  if (logicalResource === "theme_index") return "themeHistory";
  if (logicalResource === "market_status") return "marketContext";
  if (logicalResource === "stock_daily") return "priceActivity";
  return "researchCoverage";
}

function projectDirectEvidenceFact(
  category: WorkspaceEvidenceListInput["selected_company"]["evidence_summary"][number]["category"],
  text: string,
  sources: readonly EvidenceProjectionSource[],
  researchDate: string,
): Readonly<{
  semantic: EvidenceListSemantic;
  readerFact: EvidenceReaderFact;
  ownerSource: EvidenceProjectionSource;
}> | null {
  const owns = (logicalResource: string, fields: readonly string[]) => sources.find((source) =>
    source.logicalResource === logicalResource &&
    source.date === researchDate &&
    source.availability === "AVAILABLE" &&
    source.observedSourceAvailability === "AVAILABLE" &&
    typeof source.observedSource === "string" &&
    source.observedSource.trim().length > 0 &&
    fields.every((field) => source.fields.includes(field)));

  if (category === "SUPPORT") {
    const match = /^Theme index changed ([+-]?\d+(?:\.\d+)?)% on (\d{4}-\d{2}-\d{2})\.$/.exec(text);
    const owner = owns("theme_index", ["index_value", "change_pct"]);
    const changePct = match ? Number(match[1]) : Number.NaN;
    if (match?.[2] === researchDate && Number.isFinite(changePct) && owner) {
      return Object.freeze({
        semantic: "themeSupport",
        readerFact: Object.freeze({ kind: "themeSupport", date: researchDate, changePct }),
        ownerSource: owner,
      });
    }
    return null;
  }

  if (category === "CONTEXT" && /^Market context (?:GREEN|YELLOW|ORANGE|RED); theme index available\.$/.test(text)) {
    const owner = owns("market_status", ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"]);
    return owner ? Object.freeze({
      semantic: "marketBehavior",
      readerFact: Object.freeze({ kind: "marketBehavior", date: researchDate }),
      ownerSource: owner,
    }) : null;
  }

  if (category === "CONTEXT" && /^\d+ deterministic condition evaluations triggered; persisted events \d+\.$/.test(text)) {
    const owner = owns("stock_daily", ["ohlcv"]);
    return owner ? Object.freeze({
      semantic: "priceStructure",
      readerFact: Object.freeze({ kind: "priceStructure", date: researchDate }),
      ownerSource: owner,
    }) : null;
  }

  if (category === "DATA_GAP" && /^Unavailable factors: [A-Za-z, ]+; neutral fallback values only explain the persisted score\.$/.test(text)) {
    const owner = sources.find((source) => source.availability !== "AVAILABLE" || source.observedSourceAvailability !== "AVAILABLE");
    return owner ? Object.freeze({
      semantic: "dataGap",
      readerFact: Object.freeze({ kind: "dataGap" }),
      ownerSource: owner,
    }) : null;
  }

  return null;
}

export function formatEvidenceReaderFact(fact: EvidenceReaderFact, locale: "zh" | "en"): string {
  if (fact.kind === "themeSupport") {
    return locale === "zh"
      ? `${fact.date} 的主题指数变化记录为 ${fact.changePct >= 0 ? "+" : ""}${fact.changePct.toFixed(2)}%。`
      : `The theme-index change recorded on ${fact.date} was ${fact.changePct >= 0 ? "+" : ""}${fact.changePct.toFixed(2)}%.`;
  }
  if (fact.kind === "marketBehavior") {
    return locale === "zh"
      ? `${fact.date} 有可核对的市场表现记录。`
      : `A market-behavior record is available for ${fact.date}.`;
  }
  if (fact.kind === "priceStructure") {
    return locale === "zh"
      ? `${fact.date} 有可核对的价格与交易活动记录。`
      : `A price and trading-activity record is available for ${fact.date}.`;
  }
  return locale === "zh"
    ? "部分研究输入暂时没有可核对的记录，本项不作为支持依据。"
    : "Some research inputs do not currently have a verifiable record and are not treated as supporting evidence.";
}

export function projectWorkspaceEvidenceList(workspace: WorkspaceEvidenceListInput) {
  const evidenceIdCounts = new Map<string, number>();
  for (const item of workspace.selected_company.evidence_summary) {
    evidenceIdCounts.set(item.id, (evidenceIdCounts.get(item.id) ?? 0) + 1);
  }
  const provenanceIdCounts = new Map<string, number>();
  for (const source of workspace.provenance) {
    provenanceIdCounts.set(source.id, (provenanceIdCounts.get(source.id) ?? 0) + 1);
  }
  const provenance = new Map(
    workspace.provenance
      .filter((source) => provenanceIdCounts.get(source.id) === 1)
      .map((source) => [source.id, source]),
  );
  const duplicateEvidenceIdCount = [...evidenceIdCounts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);
  const duplicateProvenanceIdCount = [...provenanceIdCounts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);
  let repeatedSourceRefCount = 0;
  const projectedItems = workspace.selected_company.evidence_summary
    .map((item) => {
      const duplicateEvidenceId = (evidenceIdCounts.get(item.id) ?? 0) > 1;
      const uniqueSourceRefs = [...new Set(item.source_refs)];
      const duplicateSourceRefCount = item.source_refs.length - uniqueSourceRefs.length;
      repeatedSourceRefCount += duplicateSourceRefCount;
      const ambiguousSourceCount = uniqueSourceRefs.filter((sourceId) => (provenanceIdCounts.get(sourceId) ?? 0) > 1).length;
      const sources = uniqueSourceRefs.flatMap((sourceId) => {
        const source = provenance.get(sourceId);
        return source
          ? [{
              id: source.id,
              name: source.source_name,
              date: source.source_date,
              availability: source.availability,
              logicalResource: typeof source.logical_resource === "string" ? source.logical_resource : "",
              fields: Array.isArray(source.fields) ? [...source.fields] : [],
              observedSource: typeof source.observed_source === "string" ? source.observed_source : null,
              observedSourceAvailability: source.observed_source_availability ?? "UNAVAILABLE",
            }]
          : [];
      });
      const unresolvedSourceCount = uniqueSourceRefs.filter((sourceId) => !provenanceIdCounts.has(sourceId)).length;
      const invalidSourceDateCount = sources.filter((source) =>
        source.date !== null && !isValidPersistedSourceDate(source.date, workspace.research_date)).length;
      const sourcesAvailable = sources.length > 0 &&
        unresolvedSourceCount === 0 &&
        ambiguousSourceCount === 0 &&
        duplicateSourceRefCount === 0 &&
        invalidSourceDateCount === 0 &&
        sources.every((source) => source.availability === "AVAILABLE");
      const supportProvenanceObserved = sourcesAvailable && sources.every((source) =>
        source.observedSourceAvailability === "AVAILABLE" &&
        typeof source.observedSource === "string" &&
        source.observedSource.trim().length > 0,
      );
      const explicitDegradedState = /\b(?:neutral(?:[\s_-]+)fallback|unavailable|not available|missing|incomplete)\b|不可用|缺失|不完整|中性回退/iu.test(item.text);
      const itemIntegrityFailed = duplicateEvidenceId || duplicateSourceRefCount > 0 || ambiguousSourceCount > 0 || unresolvedSourceCount > 0 || invalidSourceDateCount > 0;
      const fact = item.text.trim();
      if (itemIntegrityFailed || !isBoundedSingleFactSentence(fact)) return null;
      const direct = projectDirectEvidenceFact(item.category, fact, sources, workspace.research_date);
      if (!direct) return null;
      const state = direct.semantic === "dataGap"
        ? "limited" as const
        : item.category === "CONTEXT" && sourcesAvailable && !explicitDegradedState
        ? "context" as const
        : item.category === "SUPPORT" && supportProvenanceObserved && !explicitDegradedState
          ? "support" as const
          : "limited" as const;
      const titleKind = titleKindForEvidenceSemantic(direct.semantic);
      const dates = isValidPersistedSourceDate(direct.ownerSource.date, workspace.research_date)
        ? [direct.ownerSource.date]
        : [];
      return {
        id: item.id,
        titleKind,
        semantic: direct.semantic,
        category: item.category,
        state,
        readerFact: direct.readerFact,
        sourceClass: evidenceSourceClass(direct.ownerSource.logicalResource),
        detail: fact,
        dateState: dates.length === 0 ? "unavailable" as const : dates.length === 1 ? "single" as const : "multiple" as const,
        dates,
        sources: sources.map((source) => ({
          id: source.id,
          name: source.name,
          date: isValidPersistedSourceDate(source.date, workspace.research_date) ? source.date : null,
          availability: source.availability,
        })),
        unresolvedSourceCount,
        ambiguousSourceCount,
        duplicateSourceRefCount,
        invalidSourceDateCount,
      };
    });
  const items = projectedItems
    .filter((item): item is NonNullable<typeof item> => item !== null && item.semantic !== "dataGap" && item.state !== "limited")
    .slice(0, EVIDENCE_LIST_MAX_ITEMS);
  const projectableEvidenceCount = projectedItems.filter((item) => item !== null).length;
  const unprojectableEvidenceCount = workspace.selected_company.evidence_summary.length - projectableEvidenceCount;

  const integrity = { duplicateEvidenceIdCount, duplicateProvenanceIdCount, repeatedSourceRefCount };
  const integrityFailed = Object.values(integrity).some((count) => count > 0);

  return {
    state: items.length === 0
      ? "unavailable" as const
      : integrityFailed || unprojectableEvidenceCount > 0
        ? "limited" as const
        : "available" as const,
    date: workspace.research_date,
    items,
    integrity,
    unprojectableEvidenceCount,
    omittedEvidenceCount: Math.max(0, workspace.selected_company.evidence_summary.length - items.length),
  };
}
