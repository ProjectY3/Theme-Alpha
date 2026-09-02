import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { researchStateLabel } from "@/lib/research-evidence/presentation";

function CoverageMetric({ label, metric }: {
  label: string;
  metric: { observed: number; expected: number; status: string };
}) {
  return <div className="border-l border-slate-200 pl-3">
    <dt className="text-[10px] font-semibold uppercase tracking-[.16em] text-slate-500">{label}</dt>
    <dd className="mt-1 font-mono text-sm font-semibold text-slate-950">{metric.observed} / {metric.expected} <span className="sr-only">{metric.status}</span></dd>
  </div>;
}

export function WorkspaceShell({ workspace, children }: {
  workspace: EvidenceWorkspace;
  children: React.ReactNode;
}) {
  const freshness = workspace.latest_data_date === workspace.research_date
    ? "Exact-date complete"
    : `Latest data ${workspace.latest_data_date ?? "unavailable"}`;
  return <section className="mx-auto min-h-screen max-w-[1600px] bg-slate-50 px-4 pb-16 pt-24 text-slate-950 sm:px-6 lg:px-8">
    <header className="border-b border-slate-300 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-700">Research Workstation · Exact-date snapshot</p><h1 id="research-workspace-heading" tabIndex={-1} className="mt-2 text-3xl font-semibold tracking-tight focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-800">{workspace.theme.display_name} Research Evidence</h1></div>
        <div className="text-right"><p className="font-mono text-sm font-semibold">{workspace.research_date}</p><p className="mt-1 text-xs font-semibold uppercase tracking-wider">{researchStateLabel(workspace.research_state)}</p><p className="mt-1 text-[10px] text-slate-500">{freshness}</p></div>
      </div>
      <dl aria-label="Primary research context" className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3">
        <CoverageMetric label="Stock Coverage" metric={workspace.coverage.stock_rows}/>
        <CoverageMetric label="Score Coverage" metric={workspace.coverage.score_rows}/>
        <CoverageMetric label="Index Coverage" metric={workspace.coverage.market_indices}/>
      </dl>
      <details className="mt-3 border-t border-slate-200 pt-2 text-xs">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-slate-600 underline decoration-slate-300 underline-offset-4 focus-visible:outline-2">Methodology &amp; request audit</summary>
        <dl className="grid gap-3 pb-2 sm:grid-cols-3"><div><dt className="text-slate-500">Request Resolution</dt><dd>{workspace.request.date_resolution} · {workspace.request.code_resolution}</dd></div><div><dt className="text-slate-500">Versions</dt><dd>{workspace.schema_version} · {workspace.methodology_version} · Pipeline {workspace.pipeline_version_availability}</dd></div><div><dt className="text-slate-500">Methodology</dt><dd className="font-mono" title={workspace.methodology_fingerprint}>{workspace.methodology_fingerprint.slice(0,12)}</dd></div></dl>
      </details>
    </header>
    {children}
  </section>;
}
