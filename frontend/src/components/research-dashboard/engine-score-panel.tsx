"use client";

import type { MouseEvent } from "react";
import { EngineScoreContributionVisual } from "@/components/research-evidence/score-contribution-visual";
import type { ScoreEvidence } from "@/lib/research-evidence/contract";
import {
  STOCK_DETAIL_FOCUS_REQUEST_EVENT,
  requestSameHashDetailFocus,
} from "@/lib/research-evidence/navigation";
import { projectEngineScore } from "@/lib/research-dashboard/stock-presentation";

export function EngineScorePanel({ score }: { score: ScoreEvidence | null }) {
  const view = projectEngineScore(score);
  const requestMethodologyFocus = (event: MouseEvent<HTMLAnchorElement>) => {
    requestSameHashDetailFocus(
      {
        href: event.currentTarget.href,
        currentUrl: window.location.href,
        button: event.button,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
      },
      (hash) => window.dispatchEvent(
        new CustomEvent(STOCK_DETAIL_FOCUS_REQUEST_EVENT, { detail: { hash } }),
      ),
    );
  };
  if (!score) {
    return (
      <section id="score-decomposition" className="experience-section-dense scroll-mt-24">
        <p className="experience-kicker">Engine score</p>
        <h2 className="experience-heading mt-1 text-base">Score composition</h2>
        <p className="mt-3 text-sm text-[var(--experience-ink-muted)]">No score is recorded for this exact-date snapshot.</p>
        <a
          href={view.methodologyHref}
          onClick={requestMethodologyFocus}
          className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-2"
        >
          View methodology
        </a>
      </section>
    );
  }
  const availableCount = view.availableDimensions.length;
  const factorCount = score.factors.length;
  return (
    <section id="score-decomposition" className="experience-section-dense scroll-mt-24">
      <p className="experience-kicker">Engine score</p>
      <h2 className="experience-heading mt-1 text-base">Score composition</h2>
      <div
        data-engine-score-status
        className="mt-2 flex min-h-7 flex-wrap items-center gap-x-3 py-1 text-[11px] font-semibold text-[var(--experience-ink-muted)]"
      >
        <span>{availableCount}/{factorCount} factors available for primary evidence rails</span>
        <span>{view.hasFallbackTreatment ? "Substitute calculation used" : "No substitute calculation used"}</span>
      </div>
      <div data-engine-score-value className="mt-1 flex items-end justify-between gap-4">
        <p className="text-[10px] text-[var(--experience-ink-muted)]">Visible contributions may not sum to the final score because some dimensions are not shown.</p>
        <div className="shrink-0 text-right">
          <p className="font-mono text-2xl font-semibold">
            {view.persistedFinalScore === null ? "Not recorded" : view.persistedFinalScore.toFixed(3)}
          </p>
          <p className="text-xs text-[var(--experience-ink-muted)]">{view.rating ?? "No rating recorded"}</p>
        </div>
      </div>
      {view.hasFallbackTreatment && (
        <p className="mt-2 border-l-2 border-amber-500 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
          The final score may include a substitute calculation. Substitute values are not presented as observed evidence.
        </p>
      )}
      <div data-engine-score-primary-rails className="experience-rule border-t pt-1">
        <EngineScoreContributionVisual view={view} />
      </div>
      <a
        href={view.methodologyHref}
        onClick={requestMethodologyFocus}
        className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-2"
      >
        View methodology
      </a>
    </section>
  );
}
