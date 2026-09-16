"use client";

import { useEffect, useRef } from "react";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { PriceMarketStructure } from "@/components/research-evidence/price-market-structure";
import {
  WorkspaceAnalysis,
  WorkspaceOpening,
  WorkspacePrimaryChart,
  WorkspaceShell,
} from "@/components/research-workspace/workspace-shell";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";
import { WorkspaceNavigation } from "@/components/research-workspace/workspace-navigation";
import { SecondaryIntelligence, SecondaryRelative } from "@/components/research-workspace/secondary-analytics";
import { SecondaryRelationship } from "@/components/research-workspace/secondary-relationship";
import { projectSecondaryAnalytics, projectSecondaryRelative } from "@/lib/research-dashboard/secondary-analytics";
import secondaryStyles from "@/components/research-workspace/secondary-analytics.module.css";
import { useLinkedInspection } from "@/hooks/use-linked-inspection";
import { projectHistoricalTimelinePresentation } from "@/lib/research-dashboard/key-events";
import { CompanyHeader } from "./company-header";
import { KeyEvents } from "./key-events";
import type { KeyEventActionMode } from "./key-events-action";
export function StockResearchDashboard({
  workspace,
  theme,
  locale = "zh",
}: {
  workspace: EvidenceWorkspace;
  theme: string;
  locale?: WorkspaceLocale;
}) {
  const workspaceCopy = getWorkspaceCopy(locale);
  const {
    priceProjection,
    snapshot,
    pin,
    returnToSnapshot,
  } = useLinkedInspection(workspace);
  const current = snapshot.mode === "CURRENT_SNAPSHOT";
  const metrics = projectSecondaryAnalytics(priceProjection.points, snapshot.date);
  const relative = projectSecondaryRelative(metrics.stock, workspace.theme_context?.index_availability === "AVAILABLE" ? workspace.theme_context.index_history : [], snapshot.date);
  const historicalTimeline = current
    ? []
    : projectHistoricalTimelinePresentation(workspace, snapshot.eventRecords, snapshot.date, locale);
  const selectedPrice = workspace.selected_company.price;
  const changePct = selectedPrice?.change_pct ?? "";
  const timelineFocusFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (timelineFocusFrame.current !== null) cancelAnimationFrame(timelineFocusFrame.current);
  }, []);
  const inspectableTimelineDates = priceProjection.points.map((point) => point.date);
  const focusTimelineDate = (date: string, mode: KeyEventActionMode) => {
    if (!inspectableTimelineDates.includes(date)) return;
    if (mode === "historical-inspection") pin(date);
    if (timelineFocusFrame.current !== null) cancelAnimationFrame(timelineFocusFrame.current);
    timelineFocusFrame.current = requestAnimationFrame(() => {
      timelineFocusFrame.current = null;
      document.querySelector<HTMLElement>("[data-price-chart-owner]")?.focus({ preventScroll: false });
    });
  };
  return (
    <WorkspaceShell
      locale={locale}
      navigation={<WorkspaceNavigation
        date={workspace.research_date}
        locale={locale}
        theme={theme}
      />}
    >
      <div className="experience-page mx-auto min-h-screen max-w-[1540px] pb-16 pt-20 sm:pt-24">
        <div data-secondary-screen="opening">
        <WorkspaceOpening locale={locale}>
          <WorkspacePrimaryChart locale={locale}>
            <CompanyHeader workspace={workspace} theme={theme} inspectionMode={snapshot.mode} inspectionDate={snapshot.date} locale={locale} />
            <section
              id="price-activity"
              data-price-activity-target
              data-open={selectedPrice?.open ?? ""}
              data-high={selectedPrice?.high ?? ""}
              data-low={selectedPrice?.low ?? ""}
              data-close={selectedPrice?.close ?? ""}
              data-volume={selectedPrice?.volume ?? ""}
              data-amount={selectedPrice?.amount ?? ""}
              data-change-pct={changePct}
              tabIndex={-1}
              className="experience-section-dense min-w-0 scroll-mt-[calc(8rem+env(safe-area-inset-top))]"
            >
              <PriceMarketStructure
                workspace={workspace}
                view={priceProjection}
                selectedDate={snapshot.date}
                onPinDate={pin}
                onReturnLatest={current ? undefined : returnToSnapshot}
                locale={locale}
              />
            </section>
          </WorkspacePrimaryChart>

          <WorkspaceAnalysis
            locale={locale}
            inspectionMode={snapshot.mode}
            inspectionDate={snapshot.date}
          >
            <SecondaryIntelligence metrics={metrics} relative={relative} locale={locale} />
          </WorkspaceAnalysis>
        </WorkspaceOpening>
        </div>

        <div data-secondary-screen="relative">
          <section
            id="market-context"
            data-context-visualization-target
            tabIndex={-1}
            className="scroll-mt-0"
            style={{ scrollMarginTop: "0px" }}
          >
            <SecondaryRelative metrics={metrics} relative={relative} locale={locale} stockName={workspace.selected_company.subject.name} themeName={workspace.theme.display_name || theme} />
          </section>
        </div>

        <section
          id="evidence"
          data-secondary-screen="relationships"
          className="min-w-0"
          tabIndex={-1}
        >
          <SecondaryRelationship code={workspace.selected_company.subject.code} name={workspace.selected_company.subject.name} theme={workspace.theme.display_name || theme} locale={locale} />
          {(current ? workspace.selected_company.rule_events.filter(event=>event.source_refs.length>0).length>=2 : historicalTimeline.length>=2) && <details id="timeline" className={secondaryStyles.supporting} data-evidence-group="timeline">
            <summary>{workspaceCopy.timeline.title}</summary>
              {current ? (
                <KeyEvents workspace={workspace} locale={locale} inspectableDates={inspectableTimelineDates} onLocateDate={focusTimelineDate} />
              ) : historicalTimeline.length ? (
                <div data-data-state="REAL_PRODUCT_DATA">
                  <h2>{workspaceCopy.timeline.title}</h2>
                  <ol aria-label={workspaceCopy.timeline.title}>
                    {historicalTimeline.map((event) => (
                      <li key={event.id}><p>{event.title}</p><p>{event.date}</p></li>
                    ))}
                  </ol>
                </div>
              ) : null}
          </details>}
        </section>
      </div>
    </WorkspaceShell>
  );
}
