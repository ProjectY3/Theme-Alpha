"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildDailyResearchWatchlist,
  fetchAdvisorReport,
  fetchSignals,
  type AdvisorReport,
  type Signal,
} from "@/lib/api";
import {
  buildEvidenceChains,
  EVIDENCE_CHAIN_FOOTER,
} from "@/lib/evidence-chain";
import {
  fetchMarketOverview,
  type MarketOverview,
} from "@/lib/market-overview";
import { RevealSection } from "./reveal-section";
import { DailyResearchWatchlistPanel } from "./signals-section";
import { EvidenceChainPanel } from "./evidence-chain-section";

export function ResearchWorkspaceSection() {
  const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [market, setMarket] = useState<MarketOverview | null>(null);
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

        const nextAdvisor = advisorResult.status === "fulfilled" ? advisorResult.value : null;
        const fetchedSignals = signalsResult.status === "fulfilled"
          ? signalsResult.value?.signals
          : null;
        const nextSignals = Array.isArray(fetchedSignals) ? fetchedSignals : [];
        const nextMarket = marketResult.status === "fulfilled" ? marketResult.value : null;

        setAdvisor(nextAdvisor);
        setSignals(nextSignals);
        setMarket(nextMarket);
        setAdvisorUnavailable(advisorResult.status === "rejected");
      })
      .catch(() => {
        if (cancelled) return;
        setAdvisor(null);
        setSignals([]);
        setMarket(null);
        setAdvisorUnavailable(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const candidates = useMemo(() => buildDailyResearchWatchlist(advisor), [advisor]);
  const chains = useMemo(
    () => buildEvidenceChains(advisor, signals, market),
    [advisor, signals, market],
  );
  const safeIndex = candidates[selectedIndex] ? selectedIndex : 0;
  const selectedChain = chains[safeIndex] ?? null;
  const statusMessage = loading
    ? "Loading daily research workspace"
    : advisorUnavailable
      ? "Workspace unavailable"
      : candidates.length === 0
        ? "No research candidates available"
        : `${candidates.length} research candidates available`;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-20 text-white">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-cyan-300/70">
            Daily research workflow
          </p>
          <h2 className="text-3xl font-bold tracking-tight">Daily Research Workspace</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/45">
            What the system is researching today, with the persisted context associated with each candidate.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-xs text-white/35">
            {advisor?.date ?? "Date unavailable"}
          </div>
          {!loading && !advisorUnavailable && (
            <div className="mt-1 text-sm text-white/60">{candidates.length} candidates</div>
          )}
        </div>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>

      {loading ? (
        <div className="grid gap-4 animate-pulse motion-reduce:animate-none lg:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="h-72 rounded-2xl bg-white/5" />
          <div className="h-[32rem] rounded-2xl bg-white/5" />
        </div>
      ) : advisorUnavailable ? (
        <WorkspaceState
          title="Workspace unavailable"
          description="The current Advisor report could not be retrieved. No fallback candidates are shown."
        />
      ) : candidates.length === 0 ? (
        <WorkspaceState
          title="No research candidates available"
          description="The current report contains no READY or CONFIRM candidates."
        />
      ) : (
        <RevealSection>
          <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
            <DailyResearchWatchlistPanel
              candidates={candidates}
              selectedIndex={safeIndex}
              onSelect={setSelectedIndex}
            />
            <EvidenceChainPanel chain={selectedChain} />
          </div>
        </RevealSection>
      )}

      <p className="mt-6 text-xs leading-relaxed text-white/35">
        {EVIDENCE_CHAIN_FOOTER}
      </p>
    </div>
  );
}

function WorkspaceState({ title, description }: { title: string; description: string }) {
  return (
    <div className="min-h-72 rounded-2xl bg-[rgba(7,11,22,0.94)] p-12 text-center ring-1 ring-white/10 backdrop-blur-xl">
      <h2 className="text-base font-medium text-white/70">{title}</h2>
      <p className="mt-2 text-sm text-white/40">{description}</p>
    </div>
  );
}
