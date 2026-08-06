"use client";

import { useEffect, useState } from "react";
import {
  AdvisorReport,
  buildDailyResearchWatchlist,
  fetchAdvisorReport,
} from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { RevealSection } from "./reveal-section";

export function SignalsSection() {
  const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void fetchAdvisorReport({ theme: "AI" })
      .then((report) => {
        if (cancelled) return;
        setAdvisor(report);
        setUnavailable(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAdvisor(null);
        setUnavailable(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const candidates = buildDailyResearchWatchlist(advisor);

  return (
    <div className="w-full max-w-5xl mx-auto px-6 py-20 text-white">
      <div className="flex items-end justify-between gap-6 mb-8">
        <div>
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-cyan-300/70">
            AI-assisted investment research
          </p>
          <h2 className="text-3xl font-bold tracking-tight">Daily Research Watchlist</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/45">
            Priority candidates selected from today&apos;s Advisor evidence for continued research.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-xs text-white/35">{advisor?.date ?? "Date unavailable"}</div>
          {!loading && !unavailable && (
            <div className="mt-1 text-sm text-white/60">{candidates.length} candidates</div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-40 rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : unavailable ? (
        <EmptyState
          title="Watchlist unavailable"
          description="The current Advisor report could not be retrieved. No fallback candidates are shown."
        />
      ) : candidates.length === 0 ? (
        <EmptyState
          title="No research candidates available"
          description="The current report contains no READY or CONFIRM candidates."
        />
      ) : (
        <RevealSection stagger={100}>
          <div className="space-y-3">
            {candidates.map((candidate) => (
              <Card
                key={`${candidate.researchState}-${candidate.code ?? candidate.company}-${candidate.rank}`}
                className="gap-0 rounded-2xl border-0 bg-[rgba(7,11,22,0.94)] py-0 text-white ring-white/10 backdrop-blur-xl"
              >
                <CardHeader className="grid grid-cols-[auto_1fr_auto] items-center gap-4 border-b border-white/8 px-5 py-4">
                  <span className="font-mono text-sm text-white/30">
                    {String(candidate.rank).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-white">{candidate.company}</h3>
                      {candidate.code && (
                        <span className="font-mono text-xs text-white/35">{candidate.code}</span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {candidate.themes.map((theme) => (
                        <Badge
                          key={theme}
                          variant="outline"
                          className="border-cyan-300/15 bg-cyan-300/[0.05] text-cyan-100/70"
                        >
                          {theme}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-white/10 bg-white/[0.04] uppercase tracking-[0.12em] text-white/55"
                  >
                    {candidate.researchState === "ready" ? "Ready evidence" : "Needs confirmation"}
                  </Badge>
                </CardHeader>

                <CardContent className="grid gap-5 px-5 py-4 md:grid-cols-[1fr_1.2fr_0.9fr]">
                  <ResearchField label="Why Selected" value={candidate.whySelected} />
                  <ResearchField label="Evidence Summary" value={candidate.evidenceSummary} />
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.14em] text-white/30">
                        Research Confidence
                      </div>
                      <div className="mt-1.5 font-mono text-lg text-white/80">
                        {candidate.researchConfidenceScore ?? "Unavailable"}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-white/30">
                        Based on candidate ranking; not a probability.
                      </p>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.14em] text-white/30">
                        Risk Factors
                      </div>
                      <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-white/55">
                        {candidate.riskFactors.map((risk) => (
                          <li key={risk}>{risk}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </RevealSection>
      )}
    </div>
  );
}

function ResearchField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.14em] text-white/30">{label}</div>
      <p className="mt-1.5 text-sm leading-relaxed text-white/65">{value}</p>
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div
      className="rounded-2xl p-12 text-center ring-1 ring-white/10 backdrop-blur-xl"
      style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
    >
      <h3 className="text-base font-medium text-white/70">{title}</h3>
      <p className="mt-2 text-sm text-white/40">{description}</p>
    </div>
  );
}
