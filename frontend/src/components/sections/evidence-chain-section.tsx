import type { EvidenceChain } from "@/lib/evidence-chain";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

interface EvidenceChainPanelProps {
  chain: EvidenceChain | null;
}

export function EvidenceChainPanel({ chain }: EvidenceChainPanelProps) {
  return (
    <section
      id="research-evidence-panel"
      aria-labelledby="evidence-chain-title"
      className="min-w-0"
    >
      <div className="mb-4">
        <h2 id="evidence-chain-title" className="text-lg font-semibold tracking-tight">
          Evidence Chain
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-white/40">
          Persisted observations and context associated with the selected candidate.
        </p>
      </div>

      {chain ? (
        <EvidenceInspector chain={chain} />
      ) : (
        <EmptyState title="Evidence unavailable" description="Unavailable" />
      )}
    </section>
  );
}

function EvidenceInspector({ chain }: { chain: EvidenceChain }) {
  const themes = chain.candidate.themes === "Unavailable"
    ? "Unavailable"
    : chain.candidate.themes.join(", ") || "Unavailable";

  return (
    <Card className="gap-0 rounded-2xl border-0 bg-[rgba(7,11,22,0.94)] py-0 text-white ring-white/10 backdrop-blur-xl">
      <CardHeader className="border-b border-white/8 px-5 py-5 sm:px-6">
        <FieldLabel>Research Candidate</FieldLabel>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-xl font-semibold text-white">{chain.candidate.company}</h3>
          <span className="font-mono text-sm text-white/40">{chain.candidate.code}</span>
        </div>
        <p className="mt-2 text-sm text-white/50">{themes}</p>
      </CardHeader>

      <CardContent className="space-y-7 px-5 py-6 sm:px-6">
        <div>
          <LayerLabel>Evidence Layer</LayerLabel>
          <div className="mt-4 space-y-6">
            <DetailField label="Evidence Observations">
              <ValueList values={chain.evidenceObservations} />
            </DetailField>

            <DetailField label="Supporting Context">
              <div className="grid gap-3 sm:grid-cols-3">
                <ContextBlock label="Mainlines">
                  {chain.supportingContext.mainlines === "Unavailable" ? (
                    <p>Unavailable</p>
                  ) : (
                    <ul className="space-y-2">
                      {chain.supportingContext.mainlines.map((mainline) => (
                        <li key={mainline.label}>
                          <div className="text-white/75">{mainline.label}</div>
                          <div className="mt-1 text-xs text-white/40">
                            Strength {mainline.strength} · Rank change {mainline.rankChange} · Confidence {mainline.confidence}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </ContextBlock>
                <ContextBlock label="Candidate ranking score">
                  <p>{chain.supportingContext.rankingScore}</p>
                </ContextBlock>
                <ContextBlock label="Exact-date market status">
                  {chain.supportingContext.market === "Unavailable" ? (
                    <p>Unavailable</p>
                  ) : (
                    <div>
                      <p className="font-mono text-white/75">{chain.supportingContext.market.status}</p>
                      <p className="mt-1 text-xs text-white/40">{chain.supportingContext.market.date}</p>
                    </div>
                  )}
                </ContextBlock>
              </div>
            </DetailField>
          </div>
        </div>

        <div className="border-t border-white/8 pt-6">
          <LayerLabel>Research Assessment</LayerLabel>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            <DetailField label="Research Interpretation">
              <p>{chain.interpretation}</p>
            </DetailField>
            <DetailField label="Risk / Invalid Condition">
              {chain.riskAndInvalidation === "Unavailable" ? (
                <p>Unavailable</p>
              ) : (
                <ValueList values={chain.riskAndInvalidation} />
              )}
            </DetailField>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DetailField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <FieldLabel>{label}</FieldLabel>
      <div className="mt-2 text-sm leading-relaxed text-white/65">{children}</div>
    </section>
  );
}

function ContextBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/8">
      <div className="mb-2 text-[11px] uppercase tracking-[0.12em] text-white/30">{label}</div>
      <div className="text-sm leading-relaxed text-white/60">{children}</div>
    </div>
  );
}

function LayerLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-300/60">
      {children}
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] uppercase tracking-[0.14em] text-white/30">{children}</div>;
}

function ValueList({ values }: { values: readonly string[] }) {
  return (
    <ul className="space-y-1.5">
      {values.map((value, index) => (
        <li key={`${value}-${index}`}>{value || "Unavailable"}</li>
      ))}
    </ul>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="min-h-72 rounded-2xl bg-[rgba(7,11,22,0.94)] p-12 text-center ring-1 ring-white/10 backdrop-blur-xl">
      <h3 className="text-base font-medium text-white/70">{title}</h3>
      <p className="mt-2 break-words text-sm text-white/40">{description || "Unavailable"}</p>
    </div>
  );
}
