import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectKeyEvents } from "@/lib/research-dashboard/key-events";

function formatValue(value: string | number | null, unit: string | null) {
  const rendered = value ?? "Unavailable";
  return unit ? `${rendered} ${unit}` : `${rendered}`;
}

export function KeyEvents({ workspace }: { workspace: EvidenceWorkspace }) {
  const events = projectKeyEvents(workspace);
  return (
    <>
      <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">Qualified persisted evidence</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight">Key Events</h2>
      {events.length ? (
        <ol className="mt-4 border-l border-slate-300" aria-label="Qualified key events">
          {events.map((event) => (
            <li key={event.id} className="relative py-3 pl-5 before:absolute before:-left-1 before:top-5 before:size-2 before:rounded-full before:bg-cyan-700">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold">{event.title}</p>
                <p className="font-mono text-xs text-slate-500">{event.date} · {event.kind.replaceAll("_", " ")}</p>
              </div>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                {event.facts.map((fact) => (
                  <div key={`${event.id}-${fact.label}`} className="flex gap-1">
                    <dt className="text-slate-500">{fact.label.replaceAll("_", " ")}</dt>
                    <dd className="font-mono">{formatValue(fact.value, fact.unit)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[11px] text-slate-500">
                Criterion: <span className="font-mono">{event.criterionRef}</span>
                {event.sourceRefs.length ? <> · Sources: {event.sourceRefs.join(" · ")}</> : null}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-slate-600">No qualified key events in the current evidence.</p>
      )}
    </>
  );
}
