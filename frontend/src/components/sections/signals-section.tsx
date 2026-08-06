import type { ResearchWatchlistCandidate } from "@/lib/api";
import { Badge } from "@/components/ui/badge";

interface DailyResearchWatchlistPanelProps {
  candidates: ResearchWatchlistCandidate[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

export function DailyResearchWatchlistPanel({
  candidates,
  selectedIndex,
  onSelect,
}: DailyResearchWatchlistPanelProps) {
  return (
    <section aria-labelledby="daily-research-watchlist-title" className="min-w-0">
      <div className="mb-4">
        <h2 id="daily-research-watchlist-title" className="text-lg font-semibold tracking-tight">
          Daily Research Watchlist
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-white/40">
          AI-selected candidates for continued research.
        </p>
      </div>

      <div role="group" aria-label="Daily research candidates">
        <div className="flex gap-3 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {candidates.map((candidate, index) => {
            const selected = index === selectedIndex;
            return (
              <button
                key={`${candidate.researchState}-${candidate.code ?? candidate.company}-${candidate.rank}`}
                type="button"
                aria-pressed={selected}
                aria-controls="research-evidence-panel"
                onClick={() => onSelect(index)}
                className={`min-w-72 rounded-2xl p-4 text-left ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 lg:min-w-0 ${
                  selected
                    ? "bg-cyan-300/[0.08] text-white ring-cyan-300/25"
                    : "bg-[rgba(7,11,22,0.94)] text-white/70 ring-white/10 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="font-mono text-[11px] text-white/30">
                        {String(candidate.rank).padStart(2, "0")}
                      </span>
                      <span className="truncate text-sm font-semibold">
                        {candidate.company ?? "Unavailable"}
                      </span>
                    </div>
                    <span className="mt-1 block font-mono text-[11px] text-white/35">
                      {candidate.code ?? "Unavailable"}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="shrink-0 border-white/10 bg-white/[0.04] text-[10px] uppercase tracking-[0.1em] text-white/55"
                  >
                    {candidate.researchState === "ready" ? "Ready" : "Confirm"}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {candidate.themes.length > 0 ? (
                    candidate.themes.map((theme) => (
                      <Badge
                        key={theme}
                        variant="outline"
                        className="border-cyan-300/15 bg-cyan-300/[0.05] text-cyan-100/70"
                      >
                        {theme}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-white/35">Theme unavailable</span>
                  )}
                </div>

                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-white/55">
                  {candidate.whySelected}
                </p>
                <div className="mt-3 border-t border-white/8 pt-3">
                  <span className="text-[10px] uppercase tracking-[0.12em] text-white/30">
                    Candidate ranking score
                  </span>
                  <span className="ml-2 font-mono text-xs text-white/65">
                    {candidate.researchConfidenceScore ?? "Unavailable"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
