import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";
import { RankingDistribution } from "@/components/research-evidence/ranking-distribution";
import { RankingTable } from "@/components/research-evidence/ranking-table";
import { EvidenceUniverseSummary } from "./evidence-universe-summary";
import { TopSubjects } from "./top-subjects";

export function EvidenceOverview({ workspace, theme }: { workspace: EvidenceWorkspace; theme: string }) {
  const view = projectEvidenceOverview(workspace, theme);
  return (
    <section id="evidence-overview" tabIndex={-1} className="scroll-mt-20 bg-white px-4 py-10 text-slate-950 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <EvidenceUniverseSummary summary={view.summary} />
        <div className="mt-5">
          <RankingDistribution items={view.items} selectedCode={null} />
        </div>
        <TopSubjects subjects={view.topSubjects} theme={theme} date={workspace.research_date} />
        <RankingTable items={view.items} total={view.total} theme={theme} date={workspace.research_date} focusedCode={null} />
      </div>
    </section>
  );
}
