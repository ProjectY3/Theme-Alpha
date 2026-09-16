"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { persistedTimelineEventIds } from "@/lib/research-evidence/timeline";
import { STOCK_DETAIL_FOCUS_REQUEST_EVENT, STOCK_DETAIL_TARGET_READY_EVENT } from "@/lib/research-evidence/navigation";
import { ConclusionPanel } from "@/components/research-evidence/conclusion-panel";
import { EvidenceTimeline } from "@/components/research-evidence/evidence-timeline";
import { RuleEvaluations } from "@/components/research-evidence/rule-evaluations";
import { SourceList } from "@/components/research-evidence/source-list";
import { formatRawCoverageMetric, projectRawEvidenceAudit } from "@/lib/research-dashboard/stock-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

const RAW_HASHES = new Set([
  "#raw-evidence",
  "#score-decomposition",
  "#triggered-rules",
  "#provenance",
]);

function RawEvidenceContent({ workspace, current }: { workspace: EvidenceWorkspace; current: boolean }) {
  const company = workspace.selected_company;
  const audit = projectRawEvidenceAudit(workspace);
  const coverageRows = [
    { label: "Stock coverage", metric: audit.coverage.stockRows },
    { label: "Score coverage", metric: audit.coverage.scoreRows },
    { label: "Market index coverage", metric: audit.coverage.marketIndices },
    { label: "Theme index coverage", metric: audit.coverage.themeIndex },
  ];
  return (
    <>
      {!current && (
        <aside className="border-l-2 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          This audit tree belongs to the formal Current Research Snapshot · {workspace.research_date}; it is not same-date historical context.
        </aside>
      )}
      <section aria-labelledby="raw-evidence-summary-heading">
        <h2 id="raw-evidence-summary-heading" className="text-lg font-semibold">Full ordered evidence summary</h2>
        {audit.evidenceSummary.length ? (
          <ol className="mt-3 space-y-2 text-sm">
            {audit.evidenceSummary.map((item) => (
              <li key={item.id}>
                <span className="font-mono text-[10px] font-semibold text-cyan-800">{item.category.replaceAll("_", " ")}</span>
                <span className="ml-3">{item.text}</span>
                <p className="mt-1 text-xs text-slate-500">Source refs: {item.sourceRefs.join(" · ") || "None persisted"}</p>
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-sm text-slate-600">No persisted evidence summary items.</p>}
        {audit.priceAudit && (
          <details className="mt-4 border-t border-slate-200 pt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold focus-visible:outline-2">Exact price audit fields</summary>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div><dt>Date</dt><dd>{audit.priceAudit.date}</dd></div><div><dt>Open</dt><dd>{audit.priceAudit.open.toFixed(2)}</dd></div><div><dt>High</dt><dd>{audit.priceAudit.high.toFixed(2)}</dd></div><div><dt>Low</dt><dd>{audit.priceAudit.low.toFixed(2)}</dd></div><div><dt>Close</dt><dd>{audit.priceAudit.close.toFixed(2)}</dd></div><div><dt>Volume</dt><dd>{audit.priceAudit.volume.toLocaleString()}</dd></div><div><dt>Amount</dt><dd>{audit.priceAudit.amount.toLocaleString()} CNY</dd></div><div><dt>Change</dt><dd>{audit.priceAudit.changePct.toFixed(2)}%</dd></div><div><dt>Turnover</dt><dd>{audit.priceAudit.turnover.toFixed(2)}%</dd></div><div><dt>Market cap</dt><dd>{audit.priceAudit.marketCap?.toLocaleString() ?? "Unavailable"}</dd></div><div><dt>Market cap availability</dt><dd>{audit.priceAudit.marketCapAvailability}</dd></div><div><dt>History points</dt><dd>{audit.priceAudit.historyPoints}</dd></div><div><dt>History start</dt><dd>{audit.priceAudit.historyStart ?? "Unavailable"}</dd></div><div><dt>History end</dt><dd>{audit.priceAudit.historyEnd}</dd></div>
            </dl>
          </details>
        )}
      </section>
      <section aria-labelledby="raw-evidence-contract-heading">
        <h2 id="raw-evidence-contract-heading" className="text-lg font-semibold">Request and contract audit</h2>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="font-semibold">Schema version</dt><dd>{audit.schemaVersion}</dd></div><div><dt className="font-semibold">Methodology version</dt><dd>{audit.methodologyVersion}</dd></div><div><dt className="font-semibold">Pipeline version</dt><dd>{audit.pipelineVersion ?? "Unavailable"} · {audit.pipelineVersionAvailability}</dd></div><div><dt className="font-semibold">Methodology fingerprint</dt><dd className="break-all font-mono">{audit.methodologyFingerprint}</dd></div><div><dt className="font-semibold">Requested date resolution</dt><dd>{audit.request.requestedDate ?? "Not supplied"} · {audit.request.dateResolution}</dd></div><div><dt className="font-semibold">Requested code resolution</dt><dd>{audit.request.requestedCode ?? "Not supplied"} · {audit.request.codeResolution}</dd></div>
        </dl>
        <dl data-raw-coverage-audit className="mt-4 grid gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-2">
          {coverageRows.map((row) => (
            <div key={row.label}>
              <dt className="font-semibold">{row.label}</dt>
              <dd>{formatRawCoverageMetric(row.metric)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="raw-evidence-methodology-heading">
        <h2 id="raw-evidence-methodology-heading" tabIndex={-1} className="scroll-mt-24 text-lg font-semibold focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-800">Methodology and factor audit</h2>
        {audit.factorAudit.length ? (
          <ul className="mt-3 space-y-4 text-xs">
            {audit.factorAudit.map((factor) => (
              <li key={factor.id} className="border-l-2 border-slate-300 pl-3">
                <p><span className="font-semibold">{factor.label}</span><span className="ml-2 font-mono">{factor.method}</span></p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                  <div><dt>Stored score</dt><dd>{factor.storedScore ?? "Unavailable"}</dd></div>
                  <div><dt>Effective score</dt><dd>{factor.effectiveScore ?? "Unavailable"}</dd></div>
                  <div><dt>Display score</dt><dd>{factor.displayScore ?? "Unavailable"}</dd></div>
                  <div><dt>Weight</dt><dd>{factor.weight}</dd></div>
                  <div><dt>Contribution</dt><dd>{factor.contribution ?? "Unavailable"}</dd></div>
                  <div><dt>Availability</dt><dd>{factor.availability}</dd></div>
                  <div><dt>Calculation state</dt><dd>{factor.calculationState}</dd></div>
                  <div><dt>Fallback applied</dt><dd>{factor.fallbackApplied ? "Yes" : "No"}</dd></div>
                  <div><dt>Fallback value</dt><dd>{factor.fallbackValue ?? "Unavailable"}</dd></div>
                  <div><dt>Fallback reason</dt><dd>{factor.fallbackReason ?? "None persisted"}</dd></div>
                </dl>
                {factor.inputs.length > 0 && (
                  <ul className="mt-2 space-y-1" aria-label={`${factor.label} inputs`}>
                    {factor.inputs.map((input, index) => (
                      <li key={`${factor.id}-${input.name}-${index}`}>
                        {input.name}: {input.value ?? "Unavailable"}{input.unit ? ` ${input.unit}` : ""} · source date {input.sourceDate ?? "Unavailable"} · {input.availability}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-slate-500">Source refs: {factor.sourceRefs.join(" · ") || "None persisted"}</p>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-600">No persisted factor methodology records.</p>}
      </section>
      <section id="raw-evidence-conditions" tabIndex={-1} aria-labelledby="raw-evidence-conditions-heading" className="scroll-mt-24 focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-cyan-800"><h2 id="raw-evidence-conditions-heading" className="mb-4 text-lg font-semibold">Condition evaluations and persisted events</h2><RuleEvaluations workspace={workspace} /></section>
      <section aria-labelledby="raw-evidence-conclusion-heading"><h2 id="raw-evidence-conclusion-heading" className="mb-4 text-lg font-semibold">Conclusion integrity audit</h2><ConclusionPanel workspace={workspace} /></section>
      <section aria-labelledby="raw-evidence-timeline-heading"><h2 id="raw-evidence-timeline-heading" className="mb-4 text-lg font-semibold">Full persisted chronology</h2><EvidenceTimeline items={company.timeline} persistedRuleEventIds={persistedTimelineEventIds(company.rule_events)} /></section>
      <section aria-labelledby="raw-evidence-provenance-heading"><h2 id="raw-evidence-provenance-heading" className="mb-4 text-lg font-semibold">Provenance</h2><SourceList workspace={workspace} id="raw-evidence-provenance" /></section>
    </>
  );
}

export function RawEvidenceMethodology({
  id,
  workspace,
  current,
  locale,
  historicalContextAudit,
}: {
  id: string;
  workspace: EvidenceWorkspace;
  current: boolean;
  locale: WorkspaceLocale;
  historicalContextAudit?: ReactNode;
}) {
  const [mountAudit, setMountAudit] = useState(false);
  const copy = getWorkspaceCopy(locale).rawEvidence;
  useEffect(() => {
    const mountForHash = (hash: string) => { if (RAW_HASHES.has(hash)) setMountAudit(true); };
    const syncHash = () => mountForHash(window.location.hash);
    const focusRequest = (event: Event) => mountForHash((event as CustomEvent<{ hash?: string }>).detail?.hash ?? "");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    window.addEventListener(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequest);
    return () => {
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequest);
    };
  }, []);
  useEffect(() => {
    if (!mountAudit || !RAW_HASHES.has(window.location.hash)) return;
    window.dispatchEvent(new CustomEvent(STOCK_DETAIL_TARGET_READY_EVENT, {
      detail: { hash: window.location.hash },
    }));
  }, [mountAudit]);
  return (
    <section id={id} className="experience-section-dense scroll-mt-24">
      <details id="raw-evidence-disclosure" className="experience-rule border-t" onToggle={(event) => { if (event.currentTarget.open) setMountAudit(true); }}>
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3 font-semibold focus-visible:outline-2">
          <span>{copy.label}</span><span className="text-xs font-normal text-[var(--experience-ink-muted)]">{copy.detail}</span>
        </summary>
        {mountAudit && (
          <div className="experience-rule space-y-6 border-t py-4">
            {historicalContextAudit}
            <RawEvidenceContent workspace={workspace} current={current} />
          </div>
        )}
      </details>
    </section>
  );
}
