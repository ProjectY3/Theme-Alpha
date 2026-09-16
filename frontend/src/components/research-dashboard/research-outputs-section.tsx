import Link from "next/link";

import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectHomepageOutputs } from "@/lib/research-dashboard/home-presentation";
import type { HomepageCopy } from "@/lib/research-dashboard/homepage";

export function ResearchOutputsSection({
  workspace,
  copy,
}: {
  workspace: EvidenceWorkspace;
  copy: HomepageCopy;
}) {
  const view = projectHomepageOutputs(workspace);
  if (view.primary.length === 0) return null;

  const labels: Record<EvidenceWorkspace["outputs"][number]["id"], string> = {
    ranking: copy.outputs.ranking,
    report: copy.outputs.report,
    "theme-index": copy.outputs.themeIndex,
    signals: copy.outputs.signals,
  };

  return (
    <section
      id="research-outputs"
      tabIndex={-1}
      className="header-destination-target research-continuity-section research-outputs-section experience-page"
    >
      <div className="mx-auto max-w-7xl">
        <h2 className="experience-heading text-xl">{copy.outputs.title}</h2>
        <ul role="list" data-output-destination-rail className="research-destination-rail">
          {view.primary.map((output) => (
            <li key={output.id}>
              <Link
                href={output.href}
                className="inline-flex min-h-11 items-center py-3 text-sm font-semibold text-[var(--experience-accent-strong)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--experience-accent-strong)]"
              >
                {labels[output.id]}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
