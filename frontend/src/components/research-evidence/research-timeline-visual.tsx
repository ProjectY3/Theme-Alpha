"use client";

import { useState } from "react";
import type { ResearchTimelineProjection, TimelineFilter } from "@/lib/research-evidence/timeline";
import { filterTimeline, filterTimelineByDate, resolveTimelineDateForFilter, resolveTimelineDateSelection, resolveTimelineSelection, selectTimelineRecord, timelineDatesForFilter, timelineSelectionFromRecord, visualTimelineDateRows } from "@/lib/research-evidence/timeline";

const labels = { PRICE: "Price", SCORE: "Score", THEME: "Theme", RULE_EVENT: "Rule Events" } as const;

export function ResearchTimelineVisual({ projection, filter }: { projection: ResearchTimelineProjection; filter: TimelineFilter }) {
  const visible = filterTimeline(projection.records, filter);
  const [selectedId, setSelectedId] = useState<string | null>(visible[0]?.id ?? null);
  const [selectedDate, setSelectedDate] = useState<string | null>(projection.dates[0] ?? null);
  const resolvedDate = resolveTimelineDateForFilter(projection, selectedDate, filter);
  const mobileDates = timelineDatesForFilter(projection, filter);
  const resolvedSelectedId = resolveTimelineSelection(projection, filter, selectedId);
  const mobileSelectedId = resolveTimelineDateSelection(projection, resolvedDate, filter, selectedId);
  const selected = selectTimelineRecord(projection, mobileSelectedId ?? resolvedSelectedId ?? "");
  const recordButton = (record: (typeof projection.records)[number]) => {
    const selectedRecord = (mobileSelectedId ?? resolvedSelectedId) === record.id;
    return <button type="button" onClick={() => { const next = timelineSelectionFromRecord(record); setSelectedId(next.selectedId); setSelectedDate(next.selectedDate); }} aria-pressed={selectedRecord} className={`min-h-11 w-full px-3 py-2 text-left focus-visible:outline-2 ${selectedRecord ? "border-l-4 border-cyan-800 bg-cyan-50" : "border-l-2 border-slate-300 hover:bg-slate-50"}`}><span className="font-mono text-[10px] text-slate-500">{record.date}</span><span className="block text-sm font-semibold">{record.title}</span></button>;
  };
  return <div className="mt-5">
    <div data-timeline-desktop-axis className="hidden min-w-0 md:block"><div className="mb-3 flex items-end justify-between gap-3"><p className="text-xs text-slate-600">Recent persisted dates on a shared axis</p><p className="font-mono text-[10px] text-slate-500">{Math.min(12, projection.dates.length)} / {projection.dates.length} dates</p></div><div className="grid grid-cols-[7rem_repeat(4,minmax(0,1fr))] gap-3 border-b border-slate-300 pb-2 text-xs font-semibold uppercase tracking-wider"><span>Date</span>{projection.lanes.map((lane) => <span key={lane.type}>{labels[lane.type]}</span>)}</div>{visualTimelineDateRows(projection, filter).map((row) => <div key={row.date} className="grid grid-cols-[7rem_repeat(4,minmax(0,1fr))] gap-3 border-b border-slate-200 py-3"><time className="font-mono text-xs">{row.date}</time>{row.lanes.map((lane) => <section key={lane.type} data-timeline-lane={lane.type} aria-label={`${row.date} ${labels[lane.type]} timeline lane`}>{lane.records.map((record) => <div key={record.id}>{recordButton(record)}</div>)}</section>)}</div>)}</div>
    <label className="block md:hidden"><span className="text-xs font-semibold">Timeline date</span><select value={resolvedDate ?? ""} onChange={(event) => setSelectedDate(event.target.value || null)} className="mt-1 min-h-11 w-full border border-slate-300 bg-white px-3"><option value="" disabled>No matching date</option>{mobileDates.map((date) => <option key={date} value={date}>{date}</option>)}</select></label>
    <ol data-timeline-mobile-list className="mt-3 space-y-3 md:hidden">{(resolvedDate ? filterTimelineByDate(projection, resolvedDate) : []).filter((record) => filter === "ALL" || record.type === filter).map((record) => <li key={record.id}><p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{labels[record.type]}</p>{recordButton(record)}</li>)}</ol>
    {visible.length === 0 && <p className="mt-4 text-sm text-slate-600">{filter === "RULE_EVENT" ? projection.ruleEventEmptyText : "No persisted records in this category."}</p>}
    {projection.ruleEventEmptyText && filter === "ALL" && <p className="mt-4 text-sm text-slate-600">{projection.ruleEventEmptyText}</p>}
    {selected && <section className="mt-5 border-t border-slate-300 pt-4" aria-label="Selected timeline record details"><p className="font-mono text-[10px] text-slate-500">{selected.date} · {selected.type}</p><h3 className="mt-1 text-sm font-semibold">{selected.title}</h3><dl className="mt-3 grid gap-1 text-xs">{selected.facts.map((fact, index) => <div key={`${fact.label}-${index}`} className="flex gap-2"><dt>{fact.label}</dt><dd className="font-mono">{fact.value ?? "Unavailable"} {fact.unit ?? ""}</dd></div>)}</dl><p className="mt-3 text-[10px] uppercase tracking-wider text-slate-500">Sources {selected.source_refs.join(" · ") || "Unavailable"}</p></section>}
    <details data-timeline-semantic-audit className="mt-5 border-t border-slate-300 pt-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Semantic timeline audit</summary><ol className="mt-3 space-y-3">{projection.records.map((record) => <li key={record.id}><p className="font-mono text-xs">{record.date} · {record.type} · {record.title}</p><dl>{record.facts.map((fact, index) => <div key={`${fact.label}-${index}`}><dt>{fact.label}</dt><dd>{fact.value ?? "Unavailable"} {fact.unit ?? ""}</dd></div>)}</dl><p className="text-xs text-slate-500">Sources {record.source_refs.join(" · ") || "Unavailable"}</p></li>)}</ol></details>
  </div>;
}
