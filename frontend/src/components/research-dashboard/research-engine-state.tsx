import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectResearchEngineState } from "@/lib/research-dashboard/homepage";

export function ResearchEngineState({ workspace }: { workspace: EvidenceWorkspace }) {
  const engine = projectResearchEngineState(workspace);
  const capability = readerCapability(engine.researchState, engine.capabilityText);
  return (
    <section id="research-state" tabIndex={-1} className="experience-page experience-section scroll-mt-20 bg-[var(--experience-surface-subtle)]">
      <div className="mx-auto max-w-7xl border-l-2 border-[var(--experience-accent)] pl-5 sm:pl-8">
        <p className="experience-kicker">Research State</p>
        <p className="mt-4 font-mono text-xs text-[var(--experience-ink-muted)]">{engine.researchState} · {engine.researchDate}</p>
        <h2 className="experience-heading mt-2 text-3xl">Current research capability</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--experience-ink-muted)]">{capability}</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--experience-ink-muted)]"><strong className="text-[var(--experience-ink)]">Primary recorded constraint:</strong> {engine.primaryConstraint}</p>
      </div>
    </section>
  );
}

function readerCapability(state: string, sourceText: string) {
  if (!sourceText) return "Research capability is unavailable for this snapshot.";
  if (state === "COMPLETE") return "The current research workspace is available for review.";
  if (state === "CONSTRAINED") return "Review is limited by the recorded research constraints.";
  return "Available evidence does not support a complete system-level research conclusion.";
}
