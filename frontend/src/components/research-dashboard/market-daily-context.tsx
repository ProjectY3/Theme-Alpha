import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";

export function MarketDailyContext({ workspace }: { workspace: EvidenceWorkspace | null }) {
  const market = workspace?.market_context;
  const theme = workspace?.theme_context;
  return (
    <section
      id="market-context"
      tabIndex={-1}
      className="scroll-mt-20 border-b border-slate-200 bg-white px-4 py-10 text-slate-950 sm:px-6 lg:px-10"
    >
      <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[0.82fr_1.18fr]">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-sky-700">
            Market / Daily Context
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight">
            Exact-date research conditions
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
            Persisted market and theme observations for the selected research date. Historical
            snapshots are not presented as live status.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-4">
          <Metric label="Research date" value={workspace?.research_date ?? "Unavailable"} />
          <Metric label="Market state" value={market?.status ?? "Unavailable"} />
          <Metric label="Theme index" value={theme?.index_value?.toFixed(2) ?? "Unavailable"} />
          <Metric
            label="Theme coverage"
            value={
              workspace
                ? `${workspace.coverage.theme_index.observed}/${workspace.coverage.theme_index.expected}`
                : "Unavailable"
            }
          />
        </dl>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-h-28 bg-slate-50 p-4">
      <dt className="text-xs uppercase tracking-[0.12em] text-slate-500">{label}</dt>
      <dd className="mt-3 font-mono text-lg font-semibold text-slate-900">{value}</dd>
    </div>
  );
}
