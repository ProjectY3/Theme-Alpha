import type { TimelineItem } from "./contract";

export const TIMELINE_FILTERS = ["ALL", "PRICE", "SCORE", "THEME", "RULE_EVENT"] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];
export type ResearchTimelineLane = Exclude<TimelineFilter, "ALL">;

export interface ResearchTimelineProjection {
  records: TimelineItem[];
  lanes: Array<{ type: ResearchTimelineLane; records: TimelineItem[] }>;
  dates: string[];
  dateRows: Array<{ date: string; lanes: Array<{ type: ResearchTimelineLane; records: TimelineItem[] }> }>;
  ruleEventEmptyText: string | null;
}

function cloneTimelineItem(item: TimelineItem): TimelineItem {
  return {
    ...item,
    facts: item.facts.map((fact) => ({ ...fact })),
    source_refs: [...item.source_refs],
  };
}

export function projectResearchTimeline(
  items: TimelineItem[],
  persistedRuleEventIds: string[],
): ResearchTimelineProjection {
  const allowedEvents = new Set(persistedRuleEventIds);
  const records = items
    .filter((item) => item.type !== "RULE_EVENT" || allowedEvents.has(item.id))
    .map(cloneTimelineItem);
  const laneTypes: ResearchTimelineLane[] = ["PRICE", "SCORE", "THEME", "RULE_EVENT"];
  const dates = [...new Set(records.map((record) => record.date))];
  const lanes = laneTypes.map((type) => ({
    type,
    records: records.filter((record) => record.type === type).map(cloneTimelineItem),
  }));
  return {
    records,
    lanes,
    dates,
    dateRows: dates.map((date) => ({
      date,
      lanes: laneTypes.map((type) => ({
        type,
        records: records.filter((record) => record.date === date && record.type === type).map(cloneTimelineItem),
      })),
    })),
    ruleEventEmptyText: lanes[3].records.length === 0
      ? "No persisted rule events for this snapshot."
      : null,
  };
}

export function persistedTimelineEventIds(events: Array<{ id: string }>): string[] {
  return events.map((event) => `event-${event.id}`);
}

export function filterTimelineByDate(
  projection: ResearchTimelineProjection,
  date: string,
): TimelineItem[] {
  return projection.records.filter((record) => record.date === date).map(cloneTimelineItem);
}

export function resolveTimelineDateKey(
  dates: string[],
  current: string | null,
  key: string,
): string | null {
  if (dates.length === 0) return null;
  if (key === "Home") return dates[0];
  if (key === "End") return dates[dates.length - 1];
  if (key !== "ArrowLeft" && key !== "ArrowRight") return current && dates.includes(current) ? current : dates[0];
  const index = current ? dates.indexOf(current) : -1;
  const safeIndex = index >= 0 ? index : 0;
  const offset = key === "ArrowRight" ? 1 : -1;
  return dates[(safeIndex + offset + dates.length) % dates.length];
}

export function resolveTimelineSelection(
  projection: ResearchTimelineProjection,
  filter: TimelineFilter,
  selectedId: string | null,
): string | null {
  const visible = filterTimeline(projection.records, filter);
  return visible.some((record) => record.id === selectedId) ? selectedId : visible[0]?.id ?? null;
}

export function filteredTimelineDateRows(
  projection: ResearchTimelineProjection,
  filter: TimelineFilter,
): ResearchTimelineProjection["dateRows"] {
  if (filter === "ALL") return projection.dateRows;
  return projection.dateRows.map((row) => ({
    date: row.date,
    lanes: row.lanes.map((lane) => ({
      type: lane.type,
      records: lane.type === filter ? lane.records.map(cloneTimelineItem) : [],
    })),
  }));
}

export function visualTimelineDateRows(
  projection: ResearchTimelineProjection,
  filter: TimelineFilter,
  limit = 12,
): ResearchTimelineProjection["dateRows"] {
  return filteredTimelineDateRows(projection, filter).slice(0, limit);
}

export function resolveTimelineDateSelection(
  projection: ResearchTimelineProjection,
  date: string | null,
  filter: TimelineFilter,
  selectedId: string | null,
): string | null {
  if (!date) return null;
  const visible = filterTimelineByDate(projection, date).filter(
    (record) => filter === "ALL" || record.type === filter,
  );
  return visible.some((record) => record.id === selectedId)
    ? selectedId
    : visible[0]?.id ?? null;
}

export function resolveTimelineDateForFilter(
  projection: ResearchTimelineProjection,
  currentDate: string | null,
  filter: TimelineFilter,
): string | null {
  const hasRecord = (date: string) => projection.records.some(
    (record) => record.date === date && (filter === "ALL" || record.type === filter),
  );
  if (currentDate && hasRecord(currentDate)) return currentDate;
  return projection.dates.find(hasRecord) ?? null;
}

export function timelineDatesForFilter(
  projection: ResearchTimelineProjection,
  filter: TimelineFilter,
): string[] {
  return projection.dates.filter((date) => projection.records.some(
    (record) => record.date === date && (filter === "ALL" || record.type === filter),
  ));
}

export function selectTimelineRecord(
  projection: ResearchTimelineProjection,
  id: string,
): TimelineItem | null {
  const record = projection.records.find((item) => item.id === id);
  return record ? cloneTimelineItem(record) : null;
}

export function timelineSelectionFromRecord(record: TimelineItem) {
  return { selectedDate: record.date, selectedId: record.id };
}

export function filterTimeline(items: TimelineItem[], filter: TimelineFilter): TimelineItem[] {
  return filter === "ALL" ? items : items.filter((item) => item.type === filter);
}

export function resolveTimelineFilterKey(
  current: TimelineFilter,
  key: string,
): TimelineFilter {
  if (key === "Home") return TIMELINE_FILTERS[0];
  if (key === "End") return TIMELINE_FILTERS[TIMELINE_FILTERS.length - 1];
  if (key !== "ArrowLeft" && key !== "ArrowRight") return current;
  const index = TIMELINE_FILTERS.indexOf(current);
  const offset = key === "ArrowRight" ? 1 : -1;
  return TIMELINE_FILTERS[
    (index + offset + TIMELINE_FILTERS.length) % TIMELINE_FILTERS.length
  ];
}

export function timelineTabState(selected: TimelineFilter) {
  return TIMELINE_FILTERS.map((filter) => ({
    filter,
    selected: filter === selected,
    tabIndex: filter === selected ? 0 : -1,
  }));
}
