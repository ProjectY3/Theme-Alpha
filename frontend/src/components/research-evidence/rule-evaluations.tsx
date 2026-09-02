import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectRuleAudit } from "@/lib/research-evidence/detail-presentation";

const fact = (value: number | string | null) => value === null ? "Unavailable" : String(value);

export function RuleEvaluations({ workspace }: { workspace: EvidenceWorkspace }) {
  const audit = projectRuleAudit(workspace.selected_company);
  return <div className="space-y-5">
    <section aria-labelledby="composite-gates-heading">
      <h3 id="composite-gates-heading" className="text-sm font-semibold uppercase tracking-wider">Composite research gates · AND</h3>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">{audit.groups.map((group) => <li key={group.id} className="border-l-2 border-cyan-700 bg-slate-100 p-4"><p className="font-mono text-xs font-semibold">{group.id}</p><p className="mt-2 text-sm">{group.result.replaceAll("_", " ")} · {group.reason}</p><p className="mt-2 text-xs text-slate-600">All members required: {group.member_rule_ids.join(" · ")}</p></li>)}</ul>
    </section>
    <ol className="grid gap-3 md:grid-cols-2">{audit.evaluations.map((rule) => <li key={rule.id} className="border border-slate-200 bg-white p-4"><div className="flex items-start justify-between gap-3"><h3 className="font-mono text-xs font-semibold">{rule.id}</h3><span className="text-xs font-semibold">{rule.result.replaceAll("_", " ")}</span></div><p className="mt-2 text-sm">{rule.condition}</p><p className="mt-2 text-xs text-slate-600">{rule.reason}</p><p className="mt-2 text-[10px] uppercase tracking-wider text-slate-500">Severity {rule.severity} · Sources {rule.source_refs.join(" · ") || "Unavailable"}</p><details className="mt-2 text-xs"><summary className="min-h-11 cursor-pointer py-3 font-semibold">Observed values and thresholds</summary><ul>{rule.observed_values.map((item, index) => <li key={`${item.name}-${index}`}>{item.name}: {fact(item.value)} {item.unit ?? ""}</li>)}</ul><ul className="mt-2">{rule.threshold.map((item, index) => <li key={`${item.name}-${index}`}>{item.name}: {item.operator} {item.value} {item.unit ?? ""}</li>)}</ul><p className="mt-2">Evaluated {rule.evaluated_at}</p></details></li>)}</ol>
    <section aria-labelledby="persisted-events-heading">
      <h3 id="persisted-events-heading" className="text-sm font-semibold uppercase tracking-wider">Persisted rule events</h3>
      {audit.events.length === 0 ? <p className="mt-2 text-sm text-slate-600">No persisted events for this exact date</p> : <ul className="mt-2 space-y-2">{audit.events.map((event) => <li key={event.id} className="border-l-2 border-slate-300 pl-3"><p className="text-sm font-semibold">{event.type} · {event.severity}</p><p className="text-sm text-slate-600">{event.content}</p><p className="text-[10px] uppercase tracking-wider text-slate-500">{event.date} · Evidence {event.evidence_quality} · Sources {event.source_refs.join(" · ") || "Unavailable"}</p></li>)}</ul>}
    </section>
  </div>;
}
