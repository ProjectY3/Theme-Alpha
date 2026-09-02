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
      <section id="score-decomposition" className="scroll-mt-24 border-b border-slate-300 py-3">
        <div className="flex items-baseline gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">Engine score</p>
          <h2 className="text-base font-semibold tracking-tight">Persisted score composition</h2>
        </div>
        <p className="mt-2 text-sm text-slate-600">No persisted score is available for this exact-date snapshot.</p>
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
    <section id="score-decomposition" className="scroll-mt-24 border-b border-slate-300 py-3">
      <div className="flex items-baseline gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">Engine score</p>
        <h2 className="text-base font-semibold tracking-tight">Persisted score composition</h2>
      </div>
      <div
        data-engine-score-status
        className="mt-1 flex min-h-7 flex-wrap items-center gap-x-3 border-y border-slate-200 py-1 text-[11px] font-semibold text-slate-700"
      >
        <span>{availableCount}/{factorCount} factors available for primary evidence rails</span>
        <span>{view.hasFallbackTreatment ? "Fallback treatment present" : "No fallback treatment recorded"}</span>
      </div>
      <div data-engine-score-value className="mt-1 flex items-end justify-between gap-4">
        <p className="text-[10px] text-slate-500">Visible contributions are not asserted to sum to the persisted final score.</p>
        <div className="shrink-0 text-right">
          <p className="font-mono text-2xl font-semibold">
            {view.persistedFinalScore === null ? "Unavailable" : view.persistedFinalScore.toFixed(3)}
          </p>
          <p className="text-xs text-slate-500">{view.rating ?? "No persisted rating"}</p>
        </div>
      </div>
      {view.hasFallbackTreatment && (
        <p className="mt-2 border-l-2 border-amber-500 bg-amber-50 px-3 py-1.5 text-xs text-amber-950">
          The persisted final score may include neutral fallback treatment. Fallback values are not presented as observed evidence.
        </p>
      )}
      <div data-engine-score-primary-rails className="border-t border-slate-200 pt-1">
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
