import Link from "next/link";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { buildHomeSectionHref } from "@/lib/research-dashboard/navigation";
import { SnapshotContext } from "./snapshot-context";

export function CompanyHeader({
  workspace,
  theme,
  inspectionMode = "CURRENT_SNAPSHOT",
  inspectionDate = workspace.research_date,
}: {
  workspace: EvidenceWorkspace;
  theme: string;
  inspectionMode?: "CURRENT_SNAPSHOT" | "HISTORICAL_INSPECTION";
  inspectionDate?: string;
}) {
  const company = workspace.selected_company;
  const score = company.score;
  const current = inspectionMode === "CURRENT_SNAPSHOT";
  return (
    <header data-stock-detail-module="company-header" className="border-b border-slate-300 pb-3">
      <Link
        href={buildHomeSectionHref({
          theme,
          date: workspace.research_date,
          section: "evidence-overview",
        })}
        className="inline-flex min-h-11 items-center text-xs font-semibold underline underline-offset-4 focus-visible:outline-2"
      >
        Back to Research Evidence
      </Link>
      <SnapshotContext workspace={workspace} />
      <div className={current
        ? "mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3"
        : "mt-2 grid grid-cols-1 items-end gap-3"}
      >
        <div>
          <p className="font-mono text-xs font-semibold text-cyan-800">
            {company.subject.code} · {workspace.theme.display_name}
          </p>
          <h1
            id="research-workspace-heading"
            tabIndex={-1}
            className="mt-0.5 text-2xl font-semibold tracking-tight focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-800 sm:text-4xl"
          >
            {company.subject.name}
          </h1>
          {current ? (
            <p className="mt-1 text-xs text-slate-600">
              Rank {score?.rank ?? "Unavailable"} of {score?.universe_size ?? workspace.theme.universe_size}
            </p>
          ) : (
            <p className="mt-1 text-xs font-semibold text-cyan-800">
              Historical Inspection · {inspectionDate} · current rank and score withheld
            </p>
          )}
        </div>
        {current && (
          <div className="border-l-2 border-cyan-700 pl-4 sm:text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-slate-500">
              Persisted engine score
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold sm:text-xl">
              {score ? score.final_score.toFixed(3) : "Unavailable"} · {score?.rating ?? "No rating"}
            </p>
            <p className="mt-1 text-xs text-slate-500">Configured-universe relative rating</p>
          </div>
        )}
      </div>
    </header>
  );
}
