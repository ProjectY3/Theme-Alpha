"use client";

import { useEffect, useState } from "react";
import { fetchAdvisorReport, fetchSignals } from "@/lib/api";
import {
  buildEvidenceChains,
  EVIDENCE_CHAIN_FOOTER,
  type EvidenceChain,
} from "@/lib/evidence-chain";
import { fetchMarketOverview } from "@/lib/market-overview";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { RevealSection } from "./reveal-section";

export function EvidenceChainSection() {
  const [chains, setChains] = useState<EvidenceChain[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [advisorUnavailable, setAdvisorUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      fetchAdvisorReport({ theme: "AI" }),
      fetchSignals({ theme: "AI", days: 3650 }),
      fetchMarketOverview({ historyDays: 3650 }),
    ])
      .then(([advisorResult, signalsResult, marketResult]) => {
        if (cancelled) return;

        const advisor = advisorResult.status === "fulfilled" ? advisorResult.value : null;
        const fetchedSignals = signalsResult.status === "fulfilled"
          ? signalsResult.value?.signals
          : null;
        const signals = Array.isArray(fetchedSignals) ? fetchedSignals : [];
        const market = marketResult.status === "fulfilled" ? marketResult.value : null;
        const nextChains = buildEvidenceChains(advisor, signals, market);

        if (cancelled) return;
        setAdvisorUnavailable(advisorResult.status === "rejected");
        setChains(nextChains);
      })
      .catch(() => {
        if (cancelled) return;
        setChains([]);
        setAdvisorUnavailable(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (selectedIndex >= chains.length) setSelectedIndex(0);
  }, [chains.length, selectedIndex]);

  const selectedChain = chains[selectedIndex] ?? chains[0] ?? null;
  const statusMessage = loading
    ? "Loading evidence candidates"
    : advisorUnavailable
      ? "Evidence chain unavailable. Unavailable"
      : !selectedChain
        ? "No research candidates available. Unavailable"
        : `${chains.length} evidence candidates available`;

  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-20 text-white">
      <div className="mb-8">
        <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-cyan-300/70">
          Persisted research associations
        </p>
        <h2 className="text-3xl font-bold tracking-tight">Evidence Chain</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/45">
          The Watchlist discovers research candidates. Evidence explains how persisted records are
          associated with each candidate.
        </p>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>

      {loading ? (
        <div className="grid gap-4 animate-pulse motion-reduce:animate-none lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="h-56 rounded-2xl bg-white/5" />
          <div className="h-[32rem] rounded-2xl bg-white/5" />
        </div>
      ) : advisorUnavailable ? (
        <EmptyState title="Evidence chain unavailable" description="Unavailable" />
      ) : !selectedChain ? (
        <EmptyState
          title="No research candidates available"
          description="Unavailable"
        />
      ) : (
        <RevealSection>
          <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <CandidateRail
              chains={chains}
              selectedIndex={chains[selectedIndex] ? selectedIndex : 0}
              onSelect={setSelectedIndex}
            />
            <EvidenceInspector chain={selectedChain} />
          </div>
        </RevealSection>
      )}

      <p className="mt-6 text-xs leading-relaxed text-white/35">
        {EVIDENCE_CHAIN_FOOTER}
      </p>
    </div>
  );
}

function CandidateRail({
  chains,
  selectedIndex,
  onSelect,
}: {
  chains: EvidenceChain[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav aria-label="Research candidates" className="min-w-0">
      <div className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
        {chains.map((chain, index) => {
          const selected = index === selectedIndex;
          return (
            <button
              key={`${chain.candidate.rank}-${chain.candidate.code}-${chain.candidate.company}`}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(index)}
              className={`min-w-52 rounded-2xl px-4 py-3 text-left ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 lg:min-w-0 ${
                selected
                  ? "bg-cyan-300/[0.08] text-white ring-cyan-300/25"
                  : "bg-[rgba(7,11,22,0.94)] text-white/60 ring-white/10 hover:bg-white/[0.06] hover:text-white/80"
              }`}
            >
              <span className="font-mono text-[11px] text-white/35">
                {String(chain.candidate.rank).padStart(2, "0")}
              </span>
              <span className="mt-1 block truncate text-sm font-medium">
                {chain.candidate.company}
              </span>
              <span className="mt-1 block font-mono text-xs text-white/35">
                {chain.candidate.code}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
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
      </CardHeader>

      <CardContent className="space-y-6 px-5 py-6 sm:px-6">
        <DetailField label="Theme">
          <p>{themes}</p>
        </DetailField>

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

        <div className="grid gap-6 border-t border-white/8 pt-6 md:grid-cols-2">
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

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] uppercase tracking-[0.14em] text-white/30">{children}</div>
  );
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
    <div className="rounded-2xl bg-[rgba(7,11,22,0.94)] p-12 text-center ring-1 ring-white/10 backdrop-blur-xl">
      <h3 className="text-base font-medium text-white/70">{title}</h3>
      <p className="mt-2 break-words text-sm text-white/40">{description || "Unavailable"}</p>
    </div>
  );
}
