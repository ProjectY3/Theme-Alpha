import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectResearchExplanation } from "@/lib/research-dashboard/stock-presentation";

export function ResearchExplanation({ workspace }: { workspace: EvidenceWorkspace }) {
  const view = projectResearchExplanation(workspace);
  return (
    <section id="evidence-summary" className="scroll-mt-24 border-b border-slate-300 py-3">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(260px,.34fr)]">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">
            Research explanation · backend order
          </p>
          <h2 className="mt-0.5 text-xl font-semibold tracking-tight">What the persisted evidence says</h2>
          {view.primaryItems.length > 0 ? (
            <ol className="mt-2 grid grid-cols-2 gap-px bg-slate-200">
              {view.primaryItems.map((item) => (
                <PrimaryExplanation key={item.id} item={item} />
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-slate-600">No persisted evidence summary items.</p>
          )}
        </div>
        <div id="research-explanation-conclusion" tabIndex={-1} className="bg-slate-950 p-3 text-white focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-300">
          <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-cyan-300">
            {view.status} conclusion
          </p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold leading-5">{view.conclusion}</p>
          {view.unavailableFactors.length > 0 && (
            <p className="mt-1 line-clamp-1 text-[11px] text-slate-300">
              Unavailable evidence: {view.unavailableFactors.join(" · ")}
            </p>
          )}
          <p className="mt-1 text-[10px] text-slate-400">Deterministic research record; not investment advice.</p>
        </div>
      </div>
    </section>
  );
}

function PrimaryExplanation({ item }: {
  item: ReturnType<typeof projectResearchExplanation>["primaryItems"][number];
}) {
  return (
    <li className="min-w-0 bg-white p-2">
      <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">{item.category.replaceAll("_", " ")}</p>
      <p className="mt-1 line-clamp-2 text-xs leading-4">{item.text}</p>
    </li>
  );
}
