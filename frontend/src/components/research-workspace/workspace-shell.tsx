"use client";

import { useId, useState, type ReactNode } from "react";
import {
  getWorkspaceAnalysisTrigger,
  getWorkspaceCopy,
  resolveWorkspaceLocale,
} from "./workspace-locale";
import { WorkspaceEntrance } from "./workspace-entrance";
import styles from "./workspace.module.css";

type RegionProps = {
  children: ReactNode;
  locale?: string | null;
};

export function WorkspaceShell({
  children,
  navigation,
  locale,
}: RegionProps & { navigation: ReactNode }) {
  const resolvedLocale = resolveWorkspaceLocale(locale);

  return (
    <div
      className={styles.shell}
      data-ta-product-canvas
      data-research-workspace-shell
      data-workspace-locale={resolvedLocale}
    >
      <div className={styles.gridField} data-ta-grid aria-hidden="true" />
      <div className={styles.sparseField} data-ta-star-field aria-hidden="true" />
      <WorkspaceEntrance>
      <div className={styles.frame} data-workspace-shell-frame>
        <header className={styles.productHeader} data-stock-product-header>
          <div data-workspace-navigation>{navigation}</div>
        </header>
        <div className={styles.content}>{children}</div>
      </div>
      </WorkspaceEntrance>
    </div>
  );
}

export function WorkspaceStatusRail({ children }: { children: ReactNode }) {
  return <div className={styles.statusRail}>{children}</div>;
}

export function WorkspaceOpening({ children, locale }: RegionProps) {
  const copy = getWorkspaceCopy(locale);
  return (
    <section
      className={styles.opening}
      data-workspace-opening
      data-research-canvas
      aria-label={copy.openingRegionLabel}
    >
      {children}
    </section>
  );
}

export function WorkspaceAnalysis({
  children,
  locale,
  inspectionMode,
  inspectionDate,
}: RegionProps & {
  inspectionMode: "CURRENT_SNAPSHOT" | "HISTORICAL_INSPECTION";
  inspectionDate: string;
}) {
  const resolvedLocale = resolveWorkspaceLocale(locale);
  const copy = getWorkspaceCopy(resolvedLocale);
  const triggerSummary = getWorkspaceAnalysisTrigger(resolvedLocale, inspectionMode, inspectionDate);
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <aside
      className={styles.analysis}
      data-workspace-analysis
      data-ai-intelligence-dock
      aria-label={copy.analysisRegionLabel}
    >
      <button
        type="button"
        className={styles.mobileAnalysisToggle}
        data-mobile-analysis-toggle
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((current) => !current)}
      >
        <span data-analysis-trigger-summary data-analysis-trigger-mode={inspectionMode}>{triggerSummary}</span>
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div
        id={contentId}
        className={styles.analysisContent}
        data-mobile-collapsed={!expanded ? "true" : "false"}
      >
        {children}
      </div>
    </aside>
  );
}

export function WorkspacePrimaryChart({ children, locale }: RegionProps) {
  const copy = getWorkspaceCopy(locale);
  return (
    <div
      className={styles.primaryChart}
      data-workspace-primary-chart
      aria-label={copy.primaryChartRegionLabel}
    >
      {children}
    </div>
  );
}

export function WorkspaceBelowFoldModule({
  children,
  id,
}: {
  children: ReactNode;
  id: "context" | "evidence" | "timeline-related";
}) {
  return (
    <section
      data-workspace-below-fold-module
      data-workspace-module={id}
      className={styles.belowFoldModule}
    >
      {children}
    </section>
  );
}

export function WorkspaceTimelineRelatedContinuity({ children }: { children: ReactNode }) {
  return (
    <div
      className={styles.timelineRelatedContinuity}
      data-timeline-related-continuity
    >
      {children}
    </div>
  );
}

export function WorkspaceContextStage({ children, locale }: RegionProps) {
  const copy = getWorkspaceCopy(locale);
  return <div className={styles.contextStage} aria-label={copy.contextRegionLabel}>{children}</div>;
}

export function WorkspaceTimelineStage({ children, locale }: RegionProps) {
  const copy = getWorkspaceCopy(locale);
  return <div className={styles.timelineStage} aria-label={copy.timelineRegionLabel}>{children}</div>;
}

export function WorkspaceAuditStage({ children, locale }: RegionProps) {
  const copy = getWorkspaceCopy(locale);
  return <div className={styles.auditStage} aria-label={copy.auditRegionLabel}>{children}</div>;
}
