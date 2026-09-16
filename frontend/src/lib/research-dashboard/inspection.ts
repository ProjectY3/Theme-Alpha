import { assertRealIsoDate } from "./navigation";
import type { EvidenceWorkspace, TimelineItem } from "../research-evidence/contract";
import type {
  ExactPricePoint,
  PriceMarketStructure,
} from "../research-evidence/price-presentation";

export type DetailMode =
  | { kind: "CURRENT_SNAPSHOT"; researchDate: string }
  | { kind: "HISTORICAL_INSPECTION"; researchDate: string; inspectDate: string };

export interface InspectionSnapshot {
  mode: "CURRENT_SNAPSHOT" | "HISTORICAL_INSPECTION";
  date: string;
  price: ExactPricePoint | null;
  scoreRecord: TimelineItem | null;
  themeRecord: TimelineItem | null;
  marketContext: EvidenceWorkspace["market_context"] | null;
  eventRecords: TimelineItem[];
  missing: Array<"PRICE" | "SCORE" | "THEME" | "MARKET">;
}

export function resolveDetailMode(researchDate: string, inspect: string | null): DetailMode {
  assertRealIsoDate(researchDate);
  if (inspect === null || inspect === researchDate) {
    return { kind: "CURRENT_SNAPSHOT", researchDate };
  }
  assertRealIsoDate(inspect);
  if (inspect > researchDate) throw new Error("future inspection date is not allowed");
  return { kind: "HISTORICAL_INSPECTION", researchDate, inspectDate: inspect };
}

function localUrl(currentHref: string): URL {
  const parsed = new URL(currentHref, "https://theme-alpha.invalid");
  if (parsed.origin !== "https://theme-alpha.invalid" || !parsed.pathname.startsWith("/")) {
    throw new Error("inspection href must be local");
  }
  return parsed;
}

function serializeLocalUrl(url: URL): string {
  return `${url.pathname}${url.search}${url.hash}`;
}

export function withInspectionDate(currentHref: string, inspectDate: string): string {
  assertRealIsoDate(inspectDate);
  const url = localUrl(currentHref);
  const researchDate = url.searchParams.get("date");
  if (researchDate === null) throw new Error("formal research date is required");
  resolveDetailMode(researchDate, inspectDate);
  url.searchParams.set("inspect", inspectDate);
  return serializeLocalUrl(url);
}

export function withoutInspectionDate(currentHref: string): string {
  const url = localUrl(currentHref);
  const researchDate = url.searchParams.get("date");
  if (researchDate === null) throw new Error("formal research date is required");
  assertRealIsoDate(researchDate);
  url.searchParams.delete("inspect");
  return serializeLocalUrl(url);
}

export function resolveInspectionDate(
  researchDate: string,
  inspect: string | null,
  persistedPriceDates: string[],
): string | null {
  try {
    const mode = resolveDetailMode(researchDate, inspect);
    if (mode.kind === "CURRENT_SNAPSHOT") return null;
    return persistedPriceDates.includes(mode.inspectDate) ? mode.inspectDate : null;
  } catch {
    return null;
  }
}

function cloneRecord(record: TimelineItem | undefined): TimelineItem | null {
  return record ? {
    ...record,
    facts: record.facts.map((fact) => ({ ...fact })),
    source_refs: [...record.source_refs],
  } : null;
}

function clonePrice(point: ExactPricePoint | undefined): ExactPricePoint | null {
  return point ? { ...point, sourceRefs: [...point.sourceRefs] } : null;
}

function cloneMarketContext(
  context: EvidenceWorkspace["market_context"],
): EvidenceWorkspace["market_context"] {
  if (!context) return null;
  return {
    ...context,
    indices: context.indices?.map((index) => ({ ...index })) ?? [],
    history: context.history?.map((item) => ({ ...item })) ?? [],
  };
}

export function projectInspectionSnapshot(
  workspace: EvidenceWorkspace,
  priceProjection: PriceMarketStructure,
  requestedInspectDate: string | null,
): InspectionSnapshot {
  const points = priceProjection.state === "available" ? priceProjection.points : [];
  const inspectDate = resolveInspectionDate(
    workspace.research_date,
    requestedInspectDate,
    points.map((point) => point.date),
  );
  const mode = inspectDate === null ? "CURRENT_SNAPSHOT" : "HISTORICAL_INSPECTION";
  const date = inspectDate ?? workspace.research_date;
  const records = workspace.selected_company.timeline;
  const scoreRecord = cloneRecord(records.find((item) => item.date === date && item.type === "SCORE"));
  const themeRecord = cloneRecord(records.find((item) => item.date === date && item.type === "THEME"));
  const persistedEventIds = new Set(
    workspace.selected_company.rule_events.map((event) => `event-${event.id}`),
  );
  const eventRecords = records
    .filter((item) => item.date === date && item.type === "RULE_EVENT" && persistedEventIds.has(item.id))
    .map((item) => cloneRecord(item) as TimelineItem);
  const marketContext = date === workspace.research_date && workspace.market_context?.date === date
    ? cloneMarketContext(workspace.market_context)
    : null;
  const price = clonePrice(points.find((point) => point.date === date));
  const missing: InspectionSnapshot["missing"] = [];
  if (!price) missing.push("PRICE");
  if (!scoreRecord) missing.push("SCORE");
  if (!themeRecord) missing.push("THEME");
  if (!marketContext) missing.push("MARKET");
  return {
    mode,
    date,
    price,
    scoreRecord,
    themeRecord,
    marketContext,
    eventRecords,
    missing,
  };
}

export function resolveInspectionChartIndex(
  count: number,
  currentIndex: number,
  key: string,
): number {
  if (!Number.isInteger(count) || count < 0) throw new Error("chart point count must be a non-negative integer");
  if (count === 0) return -1;
  const current = Math.min(Math.max(currentIndex, 0), count - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowLeft") return Math.max(0, current - 1);
  if (key === "ArrowRight") return Math.min(count - 1, current + 1);
  return current;
}

export function resolveInspectionChartDate(
  points: ReadonlyArray<ExactPricePoint>,
  currentDate: string,
  key: string,
): string | null {
  const chronological = projectChartChronology(points);
  const currentIndex = chronological.findIndex((point) => point.date === currentDate);
  if (currentIndex < 0) return null;
  const nextIndex = resolveInspectionChartIndex(chronological.length, currentIndex, key);
  return chronological[nextIndex]?.date ?? null;
}

export function resolveCrosshairPreviewDate(
  date: string | null,
  hasPointerIntent: boolean,
): string | null {
  return hasPointerIntent ? date : null;
}

export interface InspectionPreviewState {
  contextDate: string;
  previewDate: string | null;
}

export interface InspectionPointerIntent {
  contextDate: string;
  active: boolean;
}

export function resolveInspectionPreviewForContext(
  state: InspectionPreviewState | null,
  selectedDate: string,
): string | null {
  return state?.contextDate === selectedDate ? state.previewDate : null;
}

export function reconcileInspectionPreviewContext(
  state: InspectionPreviewState,
  selectedDate: string,
): InspectionPreviewState {
  return state.contextDate === selectedDate
    ? state
    : { contextDate: selectedDate, previewDate: null };
}

export function resolveContextualCrosshairPreview(
  date: string | null,
  intent: InspectionPointerIntent,
): InspectionPreviewState | null {
  const previewDate = resolveCrosshairPreviewDate(date, intent.active);
  return previewDate === null ? null : { contextDate: intent.contextDate, previewDate };
}

export interface InspectionChartKeyModifiers {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export type InspectionChartKeyDecision = "MOVE" | "PIN" | "CLEAR" | "IGNORE";

export function resolveInspectionChartKeyDecision(
  key: string,
  modifiers: InspectionChartKeyModifiers,
): InspectionChartKeyDecision {
  if (modifiers.altKey || modifiers.ctrlKey || modifiers.metaKey || modifiers.shiftKey) {
    return "IGNORE";
  }
  if (key === "Enter" || key === " ") return "PIN";
  if (key === "Escape") return "CLEAR";
  if (key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End") {
    return "MOVE";
  }
  return "IGNORE";
}

export interface InspectionChartState {
  pinnedPoint: ExactPricePoint | null;
  previewPoint: ExactPricePoint | null;
  activePoint: ExactPricePoint | null;
  pinnedMarker: {
    id: string;
    time: string;
    position: "belowBar";
    shape: "arrowUp";
    color: "#0e7490";
    text: string;
    size: 1.5;
  } | null;
}

export function projectInspectionChartState(
  points: ReadonlyArray<ExactPricePoint>,
  selectedDate: string,
  previewDate: string | null,
  pinnedMarkerLabel = "Pinned",
): InspectionChartState {
  const pinnedPoint = points.find((point) => point.date === selectedDate) ?? null;
  const previewPoint = previewDate === null || previewDate === pinnedPoint?.date
    ? null
    : points.find((point) => point.date === previewDate) ?? null;
  return {
    pinnedPoint,
    previewPoint,
    activePoint: previewPoint ?? pinnedPoint ?? points[0] ?? null,
    pinnedMarker: pinnedPoint
      ? {
          id: `pinned-${pinnedPoint.date}`,
          time: pinnedPoint.date,
          position: "belowBar",
          shape: "arrowUp",
          color: "#0e7490",
          text: `${pinnedMarkerLabel} ${pinnedPoint.date}`,
          size: 1.5,
        }
      : null,
  };
}

export function projectChartChronology(
  points: ReadonlyArray<ExactPricePoint>,
): ExactPricePoint[] {
  return points
    .map((point) => ({ ...point, sourceRefs: [...point.sourceRefs] }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
