"use client";

import { useEffect, useMemo } from "react";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import {
  createWorkspaceAnalysisActivationCoordinator,
  projectWorkspaceAnalysis,
  WORKSPACE_ANALYSIS_CHART_EVENT,
  type WorkspaceAnalysisChartLink,
  type WorkspaceAnalysisItem,
} from "@/lib/research-dashboard/stock-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

function announceChartLink(chartLink: WorkspaceAnalysisChartLink, active: boolean) {
  window.dispatchEvent(new CustomEvent(WORKSPACE_ANALYSIS_CHART_EVENT, {
    detail: { active, chartLink },
  }));
}

function AnalysisItem({ item }: { item: WorkspaceAnalysisItem }) {
  const startDate = item.chartLink?.startDate ?? null;
  const endDate = item.chartLink?.endDate ?? null;
  const activation = useMemo(
    () => createWorkspaceAnalysisActivationCoordinator((active) => {
      if (startDate && endDate) announceChartLink({ startDate, endDate }, active);
    }),
    [endDate, startDate],
  );
  useEffect(() => {
    return () => activation.reset();
  }, [activation]);

  return item.chartLink ? (
    <button
      type="button"
      className="block min-h-11 w-full text-left text-sm leading-6 underline decoration-[var(--experience-rule)] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
      data-ai-chart-link={item.semantic}
      onPointerEnter={() => activation.activate("pointer")}
      onPointerLeave={() => activation.deactivate("pointer")}
      onFocus={() => activation.activate("focus")}
      onBlur={() => activation.deactivate("focus")}
      onTouchStart={() => activation.activate("touch")}
      onTouchEnd={() => activation.deactivate("touch")}
      onTouchCancel={() => activation.deactivate("touch")}
    >
      {item.text}
    </button>
  ) : (
    <p className="text-sm leading-6" data-ai-semantic={item.semantic}>{item.text}</p>
  );
}

function AnalysisList({ items }: { items: readonly WorkspaceAnalysisItem[] }) {
  return (
    <ul className="mt-1 space-y-1.5">
      {items.map((item) => (
        <li key={`${item.semantic}-${item.text}`}><AnalysisItem item={item} /></li>
      ))}
    </ul>
  );
}

export function ResearchExplanation({ workspace, locale = "en" }: { workspace: EvidenceWorkspace; locale?: WorkspaceLocale }) {
  const presentation = projectWorkspaceAnalysis(workspace, locale);
  const copy = getWorkspaceCopy(locale);
  return (
    <section id="evidence-summary" data-ai-analysis aria-labelledby="ai-analysis-heading" className="experience-section scroll-mt-24 px-4 py-5 sm:px-6">
      <h2 id="ai-analysis-heading" className="experience-heading text-2xl">{copy.aiAnalysis.title}</h2>
      <div data-ai-analysis-section data-analysis-kind="fund-flow" className="experience-rule mt-5 border-t py-3">
        <h3 className="text-xs font-semibold text-[var(--experience-accent-strong)]">{copy.aiAnalysis.fundFlow}</h3>
        <p className="mt-1 text-sm leading-6">{copy.aiAnalysis.fundFlowPending}</p>
      </div>
      <div data-ai-analysis-section data-analysis-kind="position" className="experience-rule border-t py-3">
        <h3 className="text-xs font-semibold text-[var(--experience-accent-strong)]">{copy.aiAnalysis.position}</h3>
        <p className="mt-1 text-sm leading-6">{copy.aiAnalysis.positionPending}</p>
      </div>
      <div data-ai-analysis-section data-analysis-kind="catalyst" className="experience-rule border-t py-3">
        <h3 className="text-xs font-semibold text-[var(--experience-accent-strong)]">{copy.aiAnalysis.catalyst}</h3>
        <p className="mt-1 text-sm leading-6">{copy.aiAnalysis.catalystPending}</p>
      </div>
      <div data-ai-analysis-section data-analysis-kind="watch" className="experience-rule border-t py-3">
        <h3 className="text-xs font-semibold text-[var(--experience-accent-strong)]">{copy.aiAnalysis.watch}</h3>
        <AnalysisList items={presentation.watchNext} />
      </div>
    </section>
  );
}
