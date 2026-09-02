import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";

export function SnapshotContext({ workspace }: { workspace: EvidenceWorkspace }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-y border-slate-300 py-2 text-xs text-slate-600">
      <p className="font-semibold text-slate-950">
        Current Research Snapshot · {workspace.research_date}
      </p>
      <p>{workspace.research_state} research state</p>
      <p className="hidden sm:block">
        Stock coverage {workspace.coverage.stock_rows.observed}/{workspace.coverage.stock_rows.expected}
      </p>
      <p className="hidden sm:block">
        Score coverage {workspace.coverage.score_rows.observed}/{workspace.coverage.score_rows.expected}
      </p>
    </div>
  );
}
