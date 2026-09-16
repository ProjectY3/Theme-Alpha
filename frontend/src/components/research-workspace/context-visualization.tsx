"use client";

import { useMemo, useState } from "react";
import { ThemeStrengthChart, type ThemeStrengthPoint } from "@/components/research-visualizations/theme-strength-chart";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectWorkspaceContext, projectWorkspaceContextInterpretation } from "@/lib/research-dashboard/workspace-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "./workspace-locale";
import styles from "./context-visualization.module.css";

export function ContextVisualization({ workspace, locale }: { workspace: EvidenceWorkspace; locale: WorkspaceLocale }) {
  const view = useMemo(() => projectWorkspaceContext(workspace), [workspace]);
  const interpretation = useMemo(() => projectWorkspaceContextInterpretation(workspace), [workspace]);
  const series = useMemo(() => view.points.map((item) => ({ time: item.date, value: item.value })), [view.points]);
  const [point, setPoint] = useState<ThemeStrengthPoint | null>(() => series.at(-1) ?? null);
  const visiblePoint = point && series.some((item) => item.time === point.time && item.value === point.value)
    ? point
    : series.at(-1) ?? null;
  const copy = getWorkspaceCopy(locale).contextVisualization;
  const chartLabel = `${view.themeName} · ${locale === "zh" ? "60日强度" : "60-day strength"}`;
  return (
    <section className={styles.figure} data-context-visualization-owner data-context-state={view.state}>
      <header className={styles.caption}><h2 className={styles.contextLabel}>{copy.trendTitle}</h2><h3 className={styles.question}>{chartLabel}</h3></header>
      {series.length > 0 ? (
        <div className={styles.composition}>
          <div className={styles.plot}><ThemeStrengthChart series={series} locale={locale} label={chartLabel} onPointChange={setPoint} /></div>
          <aside className={styles.interpretation} data-context-interpretation>
            <p className={styles.interpretationLabel}>{copy.interpretation}</p>
            <p><span data-theme-strength-point-date>{visiblePoint?.time}</span> · <strong data-theme-strength-point-value>{visiblePoint?.value.toFixed(2)}</strong></p>
            {interpretation.direction ? <p>{copy.direction[interpretation.direction]}</p> : <p>{copy.interpretationUnavailable}</p>}
            {view.state === "partial" && <p>{copy.partialNote}</p>}
          </aside>
        </div>
      ) : <p className={styles.unavailable}>{copy.unavailable}</p>}
    </section>
  );
}

export default ContextVisualization;
