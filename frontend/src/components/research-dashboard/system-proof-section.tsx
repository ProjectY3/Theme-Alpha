import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";

export function SystemProofSection({ workspace }: { workspace: EvidenceWorkspace | null }) {
  return (
    <section
      id="system-proof"
      tabIndex={-1}
      className="scroll-mt-20 bg-slate-900 px-4 py-9 text-white sm:px-6 lg:px-10"
    >
      <details className="mx-auto max-w-7xl rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <summary className="min-h-11 cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200">
          Methodology and system proof
        </summary>
        <dl className="mt-4 grid gap-4 border-t border-white/10 pt-4 text-sm text-white/60 sm:grid-cols-3">
          <div>
            <dt>Methodology</dt>
            <dd className="mt-1 font-mono text-white/85">
              {workspace?.methodology_version ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt>Pipeline</dt>
            <dd className="mt-1 font-mono text-white/85">
              {workspace?.pipeline_version ?? "Not persisted"}
            </dd>
          </div>
          <div>
            <dt>Pipeline version availability</dt>
            <dd className="mt-1 font-mono text-white/85">
              {workspace?.pipeline_version_availability ?? "UNAVAILABLE"}
            </dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
