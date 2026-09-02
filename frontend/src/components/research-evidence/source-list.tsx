import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
export function SourceList({ workspace, id }: {
    workspace: EvidenceWorkspace;
    id?: string;
}) {
    const available = workspace.provenance.filter((source) => source.availability === "AVAILABLE").length;
    return <details id={id} className="scroll-mt-24 border border-slate-200 bg-white p-4 text-xs focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-800"><summary className="min-h-11 cursor-pointer py-3 font-semibold focus-visible:outline-2">Methodology &amp; provenance · {workspace.provenance.length} sources · {available} available</summary><ul className="mt-3 space-y-3 text-slate-600">{workspace.provenance.map((source) => <li key={source.id} className="border-t border-slate-100 pt-3"><p className="font-semibold text-slate-900">{source.logical_resource} · {source.availability}</p><p className="mt-1">Fields: {source.fields.join(" · ") || "None declared"}</p><p>Date: {source.source_date ?? "unavailable"} · Type: {source.source_type}</p><p>Configured chain: {source.configured_provider_chain.join(" → ") || "not recorded"}</p><p>Actual provider: {source.observed_source ?? "Actual provider not persisted / unavailable"} · {source.observed_source_availability}</p>{source.note && <p>{source.note}</p>}</li>)}</ul></details>;
}
