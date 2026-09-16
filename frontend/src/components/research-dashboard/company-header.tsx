import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import type { WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

export function CompanyHeader({
  workspace,
  theme,
}: {
  workspace: EvidenceWorkspace;
  theme: string;
  inspectionMode?: "CURRENT_SNAPSHOT" | "HISTORICAL_INSPECTION";
  inspectionDate?: string;
  locale?: WorkspaceLocale;
}) {
  const company = workspace.selected_company;
  return (
    <div
      data-stock-detail-module="company-header"
      data-compact-research-context
      data-price-identity
      className="flex min-w-0 items-start gap-x-3 gap-y-2"
    >
      <div className="min-w-0 flex-1">
        <h1
          id="research-workspace-heading"
          tabIndex={-1}
        className="text-xl font-semibold tracking-tight focus:outline focus:outline-2 focus:outline-transparent focus-visible:underline focus-visible:decoration-2 focus-visible:decoration-[var(--ta-cyan)] focus-visible:underline-offset-8 sm:text-2xl"
        >
          {company.subject.name}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[0.6875rem] font-semibold text-[var(--experience-accent-strong)]">
          <span>{company.subject.code}</span><span className="rounded-full border border-cyan-100/20 px-2 py-1">{workspace.theme.display_name || theme}</span>
        </p>
      </div>
    </div>
  );
}
