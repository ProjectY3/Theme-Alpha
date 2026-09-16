import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectSystemProofAudit } from "@/lib/research-dashboard/homepage";
import type { HomepageCopy } from "@/lib/research-dashboard/homepage";

type AuditValue = string | number | null;

function display(value: AuditValue) {
  return value ?? "Not persisted";
}

function AuditFact({ label, value }: { label: string; value: AuditValue }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="mt-1 break-words font-mono text-white/85">{display(value)}</dd>
    </div>
  );
}

export function SystemProofSection({ workspace, copy }: { workspace: EvidenceWorkspace | null; copy: HomepageCopy }) {
  const audit = projectSystemProofAudit(workspace);
  const record = audit.record;

  return (
    <section
      id="system-proof"
      tabIndex={-1}
      className="header-destination-target research-proof-footer experience-page experience-section-dense bg-slate-900 text-white"
    >
      <div className="mx-auto max-w-7xl">
        <p className="experience-kicker text-cyan-200/70">{copy.proof.kicker}</p>
        <details className="mt-3 border-t border-white/15 pt-2">
          <summary className="experience-heading min-h-11 cursor-pointer py-2 text-lg text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200">
            {copy.proof.summary}
          </summary>
          {!record ? (
            <p className="border-t border-white/10 pt-4 text-sm text-white/60">
              {copy.proof.unavailable}
            </p>
          ) : (
            <div className="mt-3 space-y-8 border-t border-white/10 pt-5 text-sm text-white/60">
              <section aria-labelledby="audit-integrity-heading">
                <h3 id="audit-integrity-heading" className="font-semibold text-white">Integrity and versions</h3>
                <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <AuditFact label="Schema version" value={record.schema_version} />
                  <AuditFact label="Methodology version" value={record.methodology_version} />
                  <AuditFact label="Methodology fingerprint" value={record.methodology_fingerprint} />
                  <AuditFact label="Pipeline version" value={record.pipeline_version} />
                  <AuditFact label="Pipeline version availability" value={record.pipeline_version_availability} />
                  <AuditFact label="Research state" value={record.research_state} />
                  <AuditFact label="Research date" value={record.research_date} />
                  <AuditFact label="Latest data date" value={record.latest_data_date} />
                  <AuditFact label="Generated at" value={record.generated_at} />
                </dl>
              </section>

              <section aria-labelledby="audit-request-heading" className="border-t border-white/10 pt-5">
                <h3 id="audit-request-heading" className="font-semibold text-white">Theme and request resolution</h3>
                <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <AuditFact label="Theme name" value={record.theme.name} />
                  <AuditFact label="Theme display name" value={record.theme.display_name} />
                  <AuditFact label="Configured universe size" value={record.theme.universe_size} />
                  <AuditFact label="Requested date" value={record.request.requested_date} />
                  <AuditFact label="Requested code" value={record.request.requested_code} />
                  <AuditFact label="Date resolution" value={record.request.date_resolution} />
                  <AuditFact label="Code resolution" value={record.request.code_resolution} />
                </dl>
              </section>

              <section aria-labelledby="audit-coverage-heading" className="border-t border-white/10 pt-5">
                <h3 id="audit-coverage-heading" className="font-semibold text-white">Coverage</h3>
                <ul className="mt-3 divide-y divide-white/10">
                  {Object.entries(record.coverage).map(([name, metric]) => (
                    <li key={name} className="grid gap-2 py-4 sm:grid-cols-5">
                      <span className="font-mono text-white/85">{name}</span>
                      <span>Expected <strong className="font-mono text-white/85">{metric.expected}</strong></span>
                      <span>Observed <strong className="font-mono text-white/85">{metric.observed}</strong></span>
                      <span>Status <strong className="font-mono text-white/85">{metric.status}</strong></span>
                      <span>Source date <strong className="font-mono text-white/85">{display(metric.source_date)}</strong></span>
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="audit-ranking-heading" className="border-t border-white/10 pt-5">
                <h3 id="audit-ranking-heading" className="font-semibold text-white">Ranking and warnings</h3>
                <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-3">
                  <AuditFact label="Ranking date" value={record.ranking.date} />
                  <AuditFact label="Ranking total" value={record.ranking.total} />
                  <AuditFact label="Ranking order" value={record.ranking.sort} />
                </dl>
                {record.warnings.length === 0 ? (
                  <p className="mt-4">No system warnings recorded.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-white/10">
                    {record.warnings.map((warning) => (
                      <li key={warning.code} className="py-4">
                        <p className="font-mono text-white/85">{warning.code} · {warning.severity}</p>
                        <p className="mt-1">{warning.message}</p>
                        <p className="mt-1">Source refs: <span className="font-mono text-white/85">{warning.source_refs.join(", ") || "None"}</span></p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="audit-provenance-heading" className="border-t border-white/10 pt-5">
                <h3 id="audit-provenance-heading" className="font-semibold text-white">Provenance sources</h3>
                {record.provenance.length === 0 ? (
                  <p className="mt-3">No provenance sources recorded.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/10">
                    {record.provenance.map((source) => (
                      <li key={source.id} className="py-5">
                        <p className="font-mono font-semibold text-white/85">{source.id}</p>
                        <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                          <AuditFact label="Source type" value={source.source_type} />
                          <AuditFact label="Source name" value={source.source_name} />
                          <AuditFact label="Logical resource" value={source.logical_resource} />
                          <AuditFact label="Fields" value={source.fields.join(", ") || "None"} />
                          <AuditFact label="Source date" value={source.source_date} />
                          <AuditFact label="Availability" value={source.availability} />
                          <AuditFact label="Configured provider chain" value={source.configured_provider_chain.join(" → ") || "None"} />
                          <AuditFact label="Observed source" value={source.observed_source} />
                          <AuditFact label="Observed source availability" value={source.observed_source_availability} />
                          <AuditFact label="Note" value={source.note} />
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="audit-outputs-heading" className="border-t border-white/10 pt-5">
                <h3 id="audit-outputs-heading" className="font-semibold text-white">Research outputs</h3>
                {record.outputs.length === 0 ? (
                  <p className="mt-3">No research outputs recorded.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-white/10">
                    {record.outputs.map((output) => (
                      <li key={output.id} className="grid gap-2 py-4 sm:grid-cols-4">
                        <span className="font-mono text-white/85">{output.id}</span>
                        <span>{output.label}</span>
                        <span className="break-all font-mono text-white/85">{output.href}</span>
                        <span className="font-mono text-white/85">{output.availability}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </details>
      </div>
    </section>
  );
}
