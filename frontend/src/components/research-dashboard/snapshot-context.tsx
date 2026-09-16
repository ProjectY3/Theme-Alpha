import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { formatHomepageResearchState } from "@/lib/research-dashboard/homepage-locale";
import { projectWorkspaceResearchContext } from "@/lib/research-dashboard/workspace-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

export function SnapshotContext({ workspace, locale = "en" }: { workspace: EvidenceWorkspace; locale?: WorkspaceLocale }) {
  const copy = getWorkspaceCopy(locale);
  const context = projectWorkspaceResearchContext(workspace);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ta-ink-muted)]">
      <p className="font-semibold text-[var(--ta-ink)]">
        {copy.coverage[context.coverageState]}
      </p>
      <p>{formatHomepageResearchState(locale, context.researchState)}</p>
    </div>
  );
}
