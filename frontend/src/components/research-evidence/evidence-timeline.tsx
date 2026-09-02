"use client";

import { useMemo, useRef, useState } from "react";
import type { TimelineItem } from "@/lib/research-evidence/contract";
import {
  projectResearchTimeline,
  resolveTimelineFilterKey,
  timelineTabState,
  type TimelineFilter,
} from "@/lib/research-evidence/timeline";
import { ResearchTimelineVisual } from "./research-timeline-visual";

const labels: Record<TimelineFilter, string> = {
  ALL: "All",
  PRICE: "Price",
  SCORE: "Score",
  THEME: "Theme",
  RULE_EVENT: "Rule Events",
};

export function EvidenceTimeline({ items, persistedRuleEventIds }: { items: TimelineItem[]; persistedRuleEventIds: string[] }) {
  const [filter, setFilter] = useState<TimelineFilter>("ALL");
  const tabs = useRef<Partial<Record<TimelineFilter, HTMLButtonElement>>>({});
  const projection = useMemo(() => projectResearchTimeline(items, persistedRuleEventIds), [items, persistedRuleEventIds]);
  const visibleCount = projection.records.filter((item) => filter === "ALL" || item.type === filter).length;

  return <div>
    <div role="tablist" aria-label="Timeline filters" className="flex flex-wrap gap-2">
      {timelineTabState(filter).map(({ filter: item, selected, tabIndex }) => <button key={item} ref={(node) => { if (node) tabs.current[item] = node; else delete tabs.current[item]; }} type="button" id={`evidence-timeline-tab-${item}`} role="tab" aria-selected={selected} tabIndex={tabIndex} aria-controls="evidence-timeline-results" onClick={() => setFilter(item)} onKeyDown={(event) => { const next = resolveTimelineFilterKey(item, event.key); if (next === item) return; event.preventDefault(); setFilter(next); tabs.current[next]?.focus(); }} className="min-h-11 border border-slate-300 px-3 text-xs font-semibold focus-visible:outline-2" data-selected={selected}>{labels[item]}</button>)}
    </div>
    <div id="evidence-timeline-results" role="tabpanel" aria-labelledby={`evidence-timeline-tab-${filter}`}>
      <ResearchTimelineVisual projection={projection} filter={filter} />
    </div>
    <p role="status" className="sr-only">{labels[filter]} timeline filter, {visibleCount} persisted records</p>
  </div>;
}
