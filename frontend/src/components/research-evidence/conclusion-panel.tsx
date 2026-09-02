import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";

type Invalidation = EvidenceWorkspace["invalidation_conditions"][number];

function InvalidationItem({ item }: { item: Invalidation }) {
  return <li className={`border p-3 ${item.triggered ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
    <p className="font-mono text-xs font-semibold">{item.code}</p>
    <p className="mt-2 text-sm">{item.condition}</p>
    <p className="mt-2 text-xs text-slate-600">{item.consequence}</p>
    {item.observed.length > 0 && <p className="mt-2 text-xs">Observed: {item.observed.map((value) => `${value.name} ${value.value ?? "Unavailable"} ${value.unit ?? ""}`).join(" · ")}</p>}
  </li>;
}

export function ConclusionPanel({ workspace }: { workspace: EvidenceWorkspace }) {
  const conclusion = workspace.conclusion;
  const triggeredInvalidations = workspace.invalidation_conditions.filter((item) => item.triggered);
  const untriggeredInvalidations = workspace.invalidation_conditions.filter((item) => !item.triggered);
  return <div>
    <div data-conclusion-primary>
      <p className="text-sm font-semibold uppercase tracking-wider">{conclusion.status} research conclusion</p>
      <p className="mt-3 text-lg font-semibold">{conclusion.summary}</p>
      <ul className="mt-4 space-y-2 text-sm text-slate-700">{conclusion.basis.map((item) => <li key={item}>· {item}</li>)}</ul>
      {conclusion.unavailable_factors.length > 0 && <p className="mt-4 text-sm text-amber-900">Unavailable evidence: {conclusion.unavailable_factors.join(" · ")}</p>}
      <p className="mt-4 border-l-2 border-slate-400 pl-3 text-xs text-slate-600">{conclusion.is_investment_advice ? "" : "This deterministic research conclusion is not investment advice."}</p>
    </div>
    <section className="mt-6" aria-labelledby="triggered-constraints-heading">
      <h3 id="triggered-constraints-heading" className="text-sm font-semibold uppercase tracking-wider">Triggered research constraints · {triggeredInvalidations.length}</h3>
      <ol className="mt-3 grid gap-3 md:grid-cols-2">{triggeredInvalidations.map((item) => <InvalidationItem key={item.code} item={item} />)}</ol>
    </section>
    <details data-invalidation-audit className="mt-6">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold uppercase tracking-wider">Untriggered integrity audit · {untriggeredInvalidations.length}</summary>
      <ol className="mt-3 grid gap-3 md:grid-cols-2">{untriggeredInvalidations.map((item) => <InvalidationItem key={item.code} item={item} />)}</ol>
    </details>
  </div>;
}
