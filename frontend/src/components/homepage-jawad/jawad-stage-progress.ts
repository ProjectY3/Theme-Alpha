let stageProgress = 0;
let stageProgressMode: JawadStageProgressMode = "continuous";
let railActiveStage: 0 | 1 | 2 = 0;
const listeners = new Set<() => void>();
const railListeners = new Set<() => void>();

export type JawadStagePhase = "APPROACH" | "DOCK" | "SETTLE";
export type JawadStageProgressMode = "continuous" | "stable";

export type JawadStageMotion = {
  progress: number;
  localProgress: number;
  phase: JawadStagePhase;
  phaseProgress: number;
  easedProgress: number;
  activeStageProgress: 0 | 1 | 2;
  focusProgress: number;
  evidenceProgress: number;
};

export type JawadSphereMotion = Pick<
  JawadStageMotion,
  "progress" | "easedProgress" | "activeStageProgress" | "focusProgress" | "evidenceProgress"
>;

export type JawadAnchorOwnership = Readonly<{
  target: 0 | 1 | 2;
  startedAt: number;
}>;

export const JAWAD_STAGE_SNAP_CONFIG = Object.freeze({
  delaySeconds: 0.08,
  minDurationSeconds: 0.18,
  maxDurationSeconds: 0.32,
});
export const JAWAD_STAGE_SNAP_MAX_MS = (
  JAWAD_STAGE_SNAP_CONFIG.delaySeconds + JAWAD_STAGE_SNAP_CONFIG.maxDurationSeconds
) * 1000;
export const JAWAD_ANCHOR_STABLE_SAMPLE_MS = JAWAD_STAGE_SNAP_MAX_MS + 40;
export const JAWAD_ANCHOR_RAW_EPSILON = 0.001;

export const JAWAD_STAGE_PHASE_BANDS = Object.freeze({
  approachEnd: 0.55,
  dockEnd: 0.75,
  approachDistance: 0.28,
});

const JAWAD_ANCHOR_TARGETS: Readonly<Record<string, 0 | 1 | 2>> = Object.freeze({
  "research-workspace-heading": 0,
  "research-network": 0,
  "configured-research-search": 0,
  "theme-strength": 1,
  "market-context": 1,
  "research-subjects": 2,
  "current-focus": 2,
});

function clampJawadStageProgress(progress: number) {
  return Math.min(2, Math.max(0, Number.isFinite(progress) ? progress : 0));
}

function easeOutCubic(progress: number) {
  return 1 - (1 - progress) ** 3;
}

function smoothstep(progress: number) {
  return progress * progress * (3 - 2 * progress);
}

export function resolveJawadSphereMotion(progress: number): JawadSphereMotion {
  const clampedProgress = clampJawadStageProgress(progress);
  const transitionStart = clampedProgress <= 1 ? 0 : 1;
  const localProgress = clampedProgress - transitionStart;
  const easedProgress = transitionStart + smoothstep(localProgress);

  return {
    progress: clampedProgress,
    easedProgress,
    activeStageProgress: Math.round(easedProgress) as 0 | 1 | 2,
    focusProgress: Math.min(1, easedProgress),
    evidenceProgress: Math.max(0, easedProgress - 1),
  };
}

export function resolveJawadStageMotion(progress: number): JawadStageMotion {
  const clampedProgress = clampJawadStageProgress(progress);
  const transitionStart = clampedProgress <= 1 ? 0 : 1;
  const localProgress = clampedProgress - transitionStart;
  const { approachEnd, dockEnd, approachDistance } = JAWAD_STAGE_PHASE_BANDS;

  let phase: JawadStagePhase;
  let phaseProgress: number;
  let easedLocalProgress: number;

  if (localProgress === 0) {
    phase = "SETTLE";
    phaseProgress = 1;
    easedLocalProgress = 0;
  } else if (localProgress < approachEnd) {
    phase = "APPROACH";
    phaseProgress = localProgress / approachEnd;
    easedLocalProgress = phaseProgress * approachDistance;
  } else if (localProgress < dockEnd) {
    phase = "DOCK";
    phaseProgress = (localProgress - approachEnd) / (dockEnd - approachEnd);
    easedLocalProgress = approachDistance + easeOutCubic(phaseProgress) * (1 - approachDistance);
  } else {
    phase = "SETTLE";
    phaseProgress = 1;
    easedLocalProgress = 1;
  }

  const easedProgress = transitionStart + easedLocalProgress;
  const activeStageProgress = Math.round(easedProgress) as 0 | 1 | 2;

  return {
    progress: clampedProgress,
    localProgress,
    phase,
    phaseProgress,
    easedProgress,
    activeStageProgress,
    focusProgress: Math.min(1, easedProgress),
    evidenceProgress: Math.max(0, easedProgress - 1),
  };
}

export function resolveJawadAnchorTarget(hash: string): 0 | 1 | 2 | null {
  const anchor = hash.startsWith("#") ? hash.slice(1) : hash;
  return JAWAD_ANCHOR_TARGETS[anchor] ?? null;
}

export function createJawadAnchorOwnership(
  target: 0 | 1 | 2 | null,
  startedAt: number,
): JawadAnchorOwnership | null {
  if (target === null) return null;
  return Object.freeze({
    target,
    startedAt: Number.isFinite(startedAt) ? startedAt : 0,
  });
}

export function resolveJawadAnchorOwnedProgress(
  ownership: JawadAnchorOwnership | null,
  timelineProgress: number,
) {
  return ownership?.target ?? clampJawadStageProgress(timelineProgress);
}

export function isJawadAnchorStableSampleReady(
  ownership: JawadAnchorOwnership,
  sampledAt: number,
) {
  const safeSampledAt = Number.isFinite(sampledAt) ? sampledAt : ownership.startedAt;
  return safeSampledAt - ownership.startedAt >= JAWAD_ANCHOR_STABLE_SAMPLE_MS;
}

export function resolveJawadAnchorPlayheadProgress(
  ownership: JawadAnchorOwnership,
) {
  return ownership.target / 2;
}

export function resolveJawadAnchorOwnershipAfterRawSample(
  ownership: JawadAnchorOwnership | null,
  rawProgress: number,
  sampledAt: number,
) {
  if (!ownership) return null;
  const rawAligned = Number.isFinite(rawProgress)
    && Math.abs(rawProgress - ownership.target) <= JAWAD_ANCHOR_RAW_EPSILON;
  return isJawadAnchorStableSampleReady(ownership, sampledAt) && rawAligned
    ? null
    : ownership;
}

export function resolveJawadStageScrollTarget(
  targetProgress: number,
  triggerStart: number,
  triggerEnd: number,
) {
  const safeStart = Number.isFinite(triggerStart) ? triggerStart : 0;
  const safeEnd = Number.isFinite(triggerEnd) ? triggerEnd : safeStart;
  const progressRatio = clampJawadStageProgress(targetProgress) / 2;
  return safeStart + (safeEnd - safeStart) * progressRatio;
}

export function resolveJawadStageProgressFromScroll(
  scrollPosition: number,
  triggerStart: number,
  triggerEnd: number,
) {
  const safeStart = Number.isFinite(triggerStart) ? triggerStart : 0;
  const safeEnd = Number.isFinite(triggerEnd) ? triggerEnd : safeStart;
  if (safeEnd <= safeStart) return 0;
  const safeScrollPosition = Number.isFinite(scrollPosition) ? scrollPosition : safeStart;
  return clampJawadStageProgress(((safeScrollPosition - safeStart) / (safeEnd - safeStart)) * 2);
}

export function resolveJawadRailStageAuthority({
  ownedTarget,
  rawProgress,
  scrollPosition,
  triggerStart,
  triggerEnd,
  readingRanges,
}: Readonly<{
  ownedTarget: 0 | 1 | 2 | null;
  rawProgress: number;
  scrollPosition: number;
  triggerStart: number;
  triggerEnd: number;
  readingRanges?: JawadReadingRanges;
}>): 0 | 1 | 2 {
  if (ownedTarget !== null) return ownedTarget;
  if (readingRanges && Number.isFinite(scrollPosition)) return resolveJawadStageMotion(resolveJawadReadingProgress(scrollPosition, readingRanges)).activeStageProgress;
  if (
    Number.isFinite(scrollPosition)
    && Number.isFinite(triggerStart)
    && Number.isFinite(triggerEnd)
    && triggerEnd > triggerStart
  ) {
    return resolveJawadSphereMotion(resolveJawadStageProgressFromScroll(
      scrollPosition,
      triggerStart,
      triggerEnd,
    )).activeStageProgress;
  }
  return resolveJawadSphereMotion(rawProgress).activeStageProgress;
}

export function resolveJawadContentLanding({
  stage, lowHeightReflow, rangeTarget, contentDocumentTop, scrollMargin, maxScroll,
}: Readonly<{
  stage: 0 | 1 | 2;
  lowHeightReflow: boolean;
  rangeTarget: number;
  contentDocumentTop: number | null;
  scrollMargin: number;
  maxScroll: number;
}>) {
  if (stage !== 2 || !lowHeightReflow || contentDocumentTop === null
    || !Number.isFinite(contentDocumentTop)) return rangeTarget;
  return Math.min(Math.max(0, maxScroll), Math.max(0, contentDocumentTop - scrollMargin));
}

export function resolveJawadMobileManualScrollTarget({
  stage,
  triggerStart,
  triggerEnd,
  viewportHeight,
  maxScroll,
  lowHeightReflow = false,
  currentScroll,
}: Readonly<{
  stage: 0 | 1 | 2;
  triggerStart: number;
  triggerEnd?: number;
  viewportHeight: number;
  maxScroll: number;
  lowHeightReflow?: boolean;
  currentScroll?: number;
}>) {
  const safeStart = Number.isFinite(triggerStart) ? triggerStart : 0;
  const safeViewportHeight = Math.max(Number.isFinite(viewportHeight) ? viewportHeight : 0, 0);
  const safeMaxScroll = Math.max(Number.isFinite(maxScroll) ? maxScroll : 0, 0);
  if (lowHeightReflow) {
    const safeEnd = typeof triggerEnd === "number" && Number.isFinite(triggerEnd)
      ? triggerEnd
      : safeStart;
    const rangeTarget = resolveJawadStageScrollTarget(
      stage,
      safeStart,
      safeEnd,
    );
    // The last reflow stage can be taller than one viewport. Manual settling
    // owns stage identity, not the document tail after its entry. Explicit
    // anchor navigation uses resolveJawadStageScrollTarget separately.
    if (stage === 2 && typeof currentScroll === "number" && Number.isFinite(currentScroll)
      && currentScroll >= rangeTarget) {
      return Math.min(safeMaxScroll, Math.max(0, currentScroll));
    }
    return Math.min(safeMaxScroll, Math.max(0, rangeTarget));
  }
  const viewportTarget = safeStart + stage * safeViewportHeight;
  return Math.min(safeMaxScroll, Math.max(0, viewportTarget));
}

export function setJawadStageProgress(
  progress: number,
  mode: JawadStageProgressMode = "continuous",
) {
  const nextProgress = clampJawadStageProgress(progress);
  if (nextProgress === stageProgress && mode === stageProgressMode) return;
  stageProgress = nextProgress;
  stageProgressMode = mode;
  listeners.forEach((listener) => listener());
}

export function getJawadStageProgress() {
  return stageProgress;
}

export function getJawadStageProgressMode() {
  return stageProgressMode;
}

export function getJawadActiveStageSnapshot(): 0 | 1 | 2 {
  return resolveJawadSphereMotion(stageProgress).activeStageProgress;
}

export function setJawadRailActiveStage(stage: 0 | 1 | 2) {
  if (stage === railActiveStage) return;
  railActiveStage = stage;
  railListeners.forEach((listener) => listener());
}

export function getJawadRailActiveStageSnapshot(): 0 | 1 | 2 {
  return railActiveStage;
}

export function subscribeToJawadRailActiveStage(listener: () => void) {
  railListeners.add(listener);
  return () => railListeners.delete(listener);
}

export function resolveJawadRailNavigation(
  currentHash: string,
  targetHref: string,
): "push" | "retain" {
  return currentHash === targetHref ? "retain" : "push";
}

export function applyJawadRailNavigationIntent({
  currentHash,
  targetHref,
  preventDefault,
  announce,
  pushHistory,
}: Readonly<{
  currentHash: string;
  targetHref: string;
  preventDefault: () => void;
  announce: () => void;
  pushHistory: () => void;
}>) {
  const historyMode = resolveJawadRailNavigation(currentHash, targetHref);
  preventDefault();
  announce();
  if (historyMode === "push") pushHistory();
  return historyMode;
}

export function killJawadActiveSnapTween(tween: unknown) {
  if (
    tween === null
    || (typeof tween !== "object" && typeof tween !== "function")
  ) return false;
  const kill = (tween as { kill?: unknown }).kill;
  if (typeof kill !== "function") return false;
  kill.call(tween);
  return true;
}

export function subscribeToJawadStageProgress(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetJawadStageProgress() {
  setJawadStageProgress(0);
  setJawadRailActiveStage(0);
}
/** Document geometry only; the existing Sphere/plane interpolation stays unchanged. */
export type JawadReadingRanges = Readonly<{start:number;focusEntry:number;focusTail:number;evidenceEntry:number}>;
export function createJawadReadingRanges(input:{start:number;focusEntry:number;focusBottom:number;evidenceEntry:number;viewportHeight:number;bottomInset:number}):JawadReadingRanges {
  const focusEntry=Math.max(input.start+1,input.focusEntry);
  const firstTailVisible=input.focusBottom-input.viewportHeight+input.bottomInset;
  // A card that already fits needs no extra dwell. Expanded reading continues
  // until its tail reaches mid-viewport, rather than fading as it first enters.
  const focusTail=firstTailVisible<=focusEntry?focusEntry
    :Math.max(focusEntry,input.focusBottom-Math.max(input.bottomInset,input.viewportHeight/2));
  return {start:input.start,focusEntry,focusTail,evidenceEntry:Math.max(focusTail+1,input.evidenceEntry)};
}
export function resolveJawadReadingProgress(scroll:number,r:JawadReadingRanges):number {
  if(scroll<=r.focusEntry)return Math.max(0,(scroll-r.start)/(r.focusEntry-r.start));
  if(scroll<=r.focusTail)return 1;
  return Math.min(2,1+(scroll-r.focusTail)/(r.evidenceEntry-r.focusTail));
}
export function resolveJawadReadingEntry(stage:0|1|2,r:JawadReadingRanges):number {
  return stage===0?r.start:stage===1?r.focusEntry:r.evidenceEntry;
}
export function resolveJawadStageOneReadingTail({
  shortViewport, start, contentBottom, viewportHeight, bottomInset,
}: Readonly<{shortViewport:boolean;start:number;contentBottom:number;viewportHeight:number;bottomInset:number}>):number {
  if (!shortViewport || ![start,contentBottom,viewportHeight,bottomInset].every(Number.isFinite)
    || viewportHeight <= 0) return start;
  return Math.max(start,contentBottom-viewportHeight+Math.max(0,bottomInset));
}
export function resolveJawadReadingSnap(scroll:number,r:JawadReadingRanges,stageOneReadingTail=r.start):number {
  const progress=resolveJawadReadingProgress(scroll,r);
  // Only measured, still-visible first-stage overflow owns a native reading
  // offset. Leaving that range preserves every existing transition/snap rule.
  if (Number.isFinite(stageOneReadingTail) && stageOneReadingTail>r.start
    && scroll>=r.start && scroll<=stageOneReadingTail
    && resolveJawadStageMotion(progress).activeStageProgress===0) return scroll;
  if(progress===1||progress===2)return scroll;
  // Manual reversal in the following transition returns to the nearest edge
  // of the reading plateau. Only an explicit anchor returns to its heading.
  if(progress>1&&progress<1.5)return r.focusTail;
  return resolveJawadReadingEntry(Math.round(progress) as 0|1|2,r);
}
export function reconcileJawadReadingScroll(stage:0|1|2,scroll:number,r:JawadReadingRanges):number {
  return stage===1?Math.max(r.focusEntry,Math.min(scroll,r.focusTail)):stage===2?Math.max(r.evidenceEntry,scroll):scroll;
}
