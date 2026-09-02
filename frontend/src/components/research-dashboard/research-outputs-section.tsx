import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";

const OUTPUT_FAMILY = ["Daily Review", "Intraday Assistant", "Report"] as const;

export function ResearchOutputsSection({ workspace }: { workspace: EvidenceWorkspace | null }) {
  const report =
    workspace?.outputs.find((output) => output.id === "report")?.availability ?? "UNAVAILABLE";
  return (
    <section
      id="research-outputs"
      tabIndex={-1}
      className="scroll-mt-20 bg-slate-950 px-4 py-14 text-white sm:px-6 lg:px-10"
    >
      <div className="mx-auto max-w-7xl">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200/70">
          Research Outputs
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight">
          One evidence base, three output formats
        </h2>
        <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
          {OUTPUT_FAMILY.map((label, index) => (
            <article
              key={label}
              className="grid gap-2 py-5 sm:grid-cols-[3rem_1fr_auto] sm:items-center"
            >
              <span className="font-mono text-xs text-cyan-200/50">0{index + 1}</span>
              <div>
                <h3 className="font-semibold">{label}</h3>
                <p className="mt-1 text-sm text-white/55">
                  Secondary presentation of persisted research context; it does not alter the
                  evidence state.
                </p>
              </div>
              <span className="text-xs uppercase tracking-[0.12em] text-white/45">
                {label === "Report" ? report : "NOT REPRESENTED"}
              </span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
