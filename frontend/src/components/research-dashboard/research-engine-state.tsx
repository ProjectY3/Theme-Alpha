import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectResearchEngineState } from "@/lib/research-dashboard/homepage";

export function ResearchEngineState({ workspace }: { workspace: EvidenceWorkspace }) {
  const engine = projectResearchEngineState(workspace);
  return (
    <section id="research-state" tabIndex={-1} className="scroll-mt-20 bg-slate-50 px-4 py-12 text-slate-950 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-7xl border-l-2 border-sky-600 pl-5 sm:pl-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-sky-700">Research Engine / State</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-slate-500">Research date {engine.researchDate}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">{engine.researchState}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{engine.capabilityText}</p>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600"><strong>Primary recorded constraint:</strong> {engine.primaryConstraint}</p>
          </div>
          <dl className="space-y-2 font-mono text-sm text-slate-600">
            <div><dt className="inline">Coverage </dt><dd className="inline">{engine.coverage}</dd></div>
            <div><dt className="inline">{engine.pipelineLabel} </dt><dd className="inline">{engine.pipelineAvailability}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  );
}
