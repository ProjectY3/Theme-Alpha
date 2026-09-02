import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectCompactContext } from "@/lib/research-evidence/responsive-presentation";

export function CompactContextStrip({ workspace }: { workspace: EvidenceWorkspace }) {
  const context = projectCompactContext(workspace);
  return <section aria-label="Compact research context" className="mb-2 border-y border-slate-300 py-2 md:hidden">
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10px] leading-tight">
      <div><dt className="text-slate-500">Research date</dt><dd className="font-mono font-semibold">{context.researchDate}</dd></div>
      <div><dt className="text-slate-500">Freshness</dt><dd className="font-semibold">{context.freshness}</dd></div>
      <div><dt className="text-slate-500">Research state</dt><dd className="font-semibold">{context.researchState}</dd></div>
      <div><dt className="text-slate-500">Coverage</dt><dd>{context.stockCoverage} stocks · {context.scoreCoverage} scores</dd></div>
      <div><dt className="text-slate-500">Market / theme</dt><dd>{context.marketStatus} · {context.themeStatus}</dd></div>
    </dl>
  </section>;
}
