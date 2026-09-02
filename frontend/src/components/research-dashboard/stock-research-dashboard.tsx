"use client";

import type { EvidenceWorkspace, TimelineItem } from "@/lib/research-evidence/contract";
import { MarketContext } from "@/components/research-evidence/market-context";
import { PriceMarketStructure } from "@/components/research-evidence/price-market-structure";
import { ThemeContext } from "@/components/research-evidence/theme-context";
import { useLinkedInspection } from "@/hooks/use-linked-inspection";
import { CompanyHeader } from "./company-header";
import { EngineScorePanel } from "./engine-score-panel";
import { HistoricalInspectionSummary } from "./historical-inspection-summary";
import { KeyEvents } from "./key-events";
import { LinkedInspectionPanel } from "./linked-inspection-panel";
import { RawEvidenceMethodology } from "./raw-evidence-methodology";
import { ResearchExplanation } from "./research-explanation";

const sectionClass = "scroll-mt-24 border-b border-slate-300 py-6";
function HistoricalRecord({ record }: { record: TimelineItem }) {
  return (
    <div className="border-l-2 border-cyan-700 bg-white px-4 py-3">
      <p className="font-mono text-xs font-semibold">{record.date} · {record.type}</p>
      <p className="mt-1 text-sm font-semibold">{record.title}</p>
      <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
        {record.facts.map((fact) => (
          <div key={`${record.id}-${fact.label}`}>
            <dt className="text-slate-500">{fact.label.replaceAll("_", " ")}</dt>
            <dd className="font-mono">{fact.value ?? "Unavailable"}{fact.unit ? ` ${fact.unit}` : ""}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-slate-500">Sources: {record.source_refs.join(" · ") || "None persisted"}</p>
    </div>
  );
}

export function StockResearchDashboard({
  workspace,
  theme,
}: {
  workspace: EvidenceWorkspace;
  theme: string;
}) {
  const company = workspace.selected_company;
  const {
    priceProjection,
    snapshot,
    pin,
    returnToSnapshot,
  } = useLinkedInspection(workspace);
  const current = snapshot.mode === "CURRENT_SNAPSHOT";
  return (
    <div className="mx-auto min-h-screen max-w-[1540px] bg-slate-50 px-4 pb-16 pt-20 text-slate-950 sm:px-6 sm:pt-24 lg:px-8">
      <CompanyHeader
        workspace={workspace}
        theme={theme}
        inspectionMode={snapshot.mode}
        inspectionDate={snapshot.date}
      />
      {workspace.warnings.length > 0 && current && (
        <aside aria-label="Recorded constraints" className="border-b border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wider">Recorded constraints</p>
          <ul className="mt-1 space-y-1 text-sm">
            {workspace.warnings.map((warning) => <li key={warning.code}>{warning.message}</li>)}
          </ul>
        </aside>
      )}
      <LinkedInspectionPanel snapshot={snapshot} onReturn={returnToSnapshot} />
      {current
        ? <ResearchExplanation workspace={workspace} />
        : <HistoricalInspectionSummary snapshot={snapshot} />}

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(280px,0.75fr)]">
        <section id="price-activity" tabIndex={-1} className="min-w-0 scroll-mt-24 border-b border-slate-300 py-5">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">
            {current ? "Current snapshot" : `Selected · ${snapshot.date}`}
          </p>
          <h2 className="mb-3 mt-1 text-2xl font-semibold tracking-tight">Interactive Price &amp; Activity</h2>
          <PriceMarketStructure
            workspace={workspace}
            view={priceProjection}
            selectedDate={snapshot.date}
            onPinDate={pin}
          />
        </section>
        {current ? (
          <EngineScorePanel score={company.score} />
        ) : snapshot.scoreRecord ? (
          <section id="score-decomposition" className="scroll-mt-24 border-b border-slate-300 py-5">
            <h2 className="mb-3 text-xl font-semibold">Same-date Engine Score</h2>
            <HistoricalRecord record={snapshot.scoreRecord} />
          </section>
        ) : (
          <section id="score-decomposition" className="scroll-mt-24" aria-label="No same-date Engine Score" />
        )}
      </div>

      <section id="market-context" className={sectionClass}>
        {current ? (
          <>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">Exact-date context</p>
            <h2 className="mb-4 mt-1 text-2xl font-semibold tracking-tight">Market &amp; Theme Context</h2>
            <div className="grid min-w-0 gap-6 lg:grid-cols-2">
              <MarketContext workspace={workspace} />
              <ThemeContext workspace={workspace} />
            </div>
          </>
        ) : snapshot.themeRecord || snapshot.marketContext ? (
          <>
            <h2 className="mb-3 text-xl font-semibold">Same-date Market &amp; Theme Context</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {snapshot.themeRecord && <HistoricalRecord record={snapshot.themeRecord} />}
              {snapshot.marketContext && (
                <div className="border-l-2 border-cyan-700 bg-white px-4 py-3 text-sm">
                  Market {snapshot.marketContext.status} · {snapshot.marketContext.date}
                </div>
              )}
            </div>
          </>
        ) : null}
      </section>

      <section id="timeline" className={sectionClass}>
        {current ? (
          <>
            <KeyEvents workspace={workspace} />
          </>
        ) : snapshot.eventRecords.length ? (
          <>
            <h2 className="mb-3 text-xl font-semibold">Same-date Key Events</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {snapshot.eventRecords.map((record) => <HistoricalRecord key={record.id} record={record} />)}
            </div>
          </>
        ) : null}
      </section>

      <RawEvidenceMethodology id="raw-evidence" workspace={workspace} current={current} />
    </div>
  );
}
