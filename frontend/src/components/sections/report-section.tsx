"use client";

import { useEffect, useState } from "react";
import {
  AdvisorReport,
  buildResearchStateCounts,
  buildResearchStateSummary,
  fetchAdvisorReport,
  fetchSignals,
} from "@/lib/api";
import {
  AssistantMessagesResponse,
  AssistantSummaryResponse,
  fetchAssistantMessages,
  fetchAssistantSummary,
  getAssistantRecordsMessage,
} from "@/lib/assistant-messages";
import { fetchMarketOverview, MarketOverview } from "@/lib/market-overview";
import { resolveAssistantActivity } from "./live-intelligence-view-model.mjs";
import { RevealSection } from "./reveal-section";

export function ReportSection() {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
  const [signalTotal, setSignalTotal] = useState<number | null>(null);
  const [assistantSummary, setAssistantSummary] = useState<AssistantSummaryResponse | null>(null);
  const [assistantMessagesResponse, setAssistantMessagesResponse] = useState<AssistantMessagesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      fetchMarketOverview({ historyDays: 3650 }),
      fetchSignals({ days: 3650 }),
      fetchAdvisorReport({ theme: "AI" }),
      fetchAssistantSummary({ theme: "AI" }),
      fetchAssistantMessages({ theme: "AI", limit: 3 }),
    ]).then(([marketResult, signalsResult, advisorResult, summaryResult, messagesResult]) => {
      if (cancelled) return;

      setOverview(marketResult.status === "fulfilled" ? marketResult.value : null);
      setSignalTotal(
        signalsResult.status === "fulfilled" && Number.isFinite(signalsResult.value.total)
          ? signalsResult.value.total
          : null,
      );
      setAdvisor(advisorResult.status === "fulfilled" ? advisorResult.value : null);
      setAssistantSummary(summaryResult.status === "fulfilled" ? summaryResult.value : null);
      setAssistantMessagesResponse(messagesResult.status === "fulfilled" ? messagesResult.value : null);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const researchStates = buildResearchStateCounts(advisor);
  const researchStateSummary = buildResearchStateSummary(advisor);
  const assistantActivity = resolveAssistantActivity(assistantMessagesResponse, assistantSummary);
  const assistantRecordsMessage = getAssistantRecordsMessage(assistantActivity.messages);
  const latestDate = advisor?.date ?? "Unavailable";
  const marketStatus = overview?.status && overview.status !== "UNKNOWN" ? overview.status : "Unavailable";
  const marketRecordDate = overview?.date ?? "Unavailable";

  return (
    <div className="w-full max-w-4xl mx-auto px-6 py-20 text-white">
      <div className="flex items-center gap-3 mb-8">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Live Intelligence</h2>
          <p className="mt-1.5 text-sm text-white/40">
            Read-only system activity from persisted research data
          </p>
        </div>
        <span className="text-sm text-white/40 ml-auto font-mono">{latestDate}</span>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {loading ? "Loading live intelligence" : "Live intelligence loaded"}
      </p>

      {loading ? (
        <div className="grid animate-pulse gap-6 motion-reduce:animate-none lg:grid-cols-[1.35fr_0.65fr]">
          <div className="h-72 rounded-2xl bg-white/5" />
          <div className="h-72 rounded-2xl bg-white/5" />
        </div>
      ) : (
        <RevealSection stagger={140}>
          <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
            <section
              className="flex min-h-72 flex-col rounded-2xl p-6 ring-1 ring-white/10 backdrop-blur-xl"
              style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-white/55">Primary Research Status</h3>
                  <div className="mt-4 text-xs uppercase tracking-[0.16em] text-white/40">
                    Market Status
                  </div>
                  <div className="mt-2 text-3xl font-semibold text-cyan-300">{marketStatus}</div>
                </div>
                <dl className="space-y-3 text-right text-xs text-white/45">
                  <div>
                    <dt>Research date</dt>
                    <dd className="mt-1 font-mono text-white/70">{latestDate}</dd>
                  </div>
                  <div>
                    <dt>Market record date</dt>
                    <dd className="mt-1 font-mono text-white/70">{marketRecordDate}</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-7">
                <div className="text-xs uppercase tracking-[0.16em] text-white/40">Advisor Summary</div>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">{researchStateSummary}</p>
              </div>

              <div className="mt-auto grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/10 pt-5 sm:grid-cols-4">
                {researchStates.map((state) => (
                  <div key={state.key} className="flex items-baseline gap-2">
                    <span className="font-mono text-lg font-semibold text-white">
                      {advisor ? state.count : "Unavailable"}
                    </span>
                    <span className="text-xs text-white/40">{state.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <aside className="rounded-2xl bg-white/[0.045] p-5 ring-1 ring-white/10 backdrop-blur-xl">
              <h3 className="text-sm font-semibold text-white/75">System Activity</h3>
              <dl className="mt-5 divide-y divide-white/10">
                <div className="flex items-center justify-between gap-4 py-4 first:pt-0">
                  <dt className="text-sm text-white/50">Market Records</dt>
                  <dd className="font-mono text-sm text-white/80">
                    {overview?.recordCount ?? "Unavailable"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-4">
                  <dt className="text-sm text-white/50">Signal Records</dt>
                  <dd className="font-mono text-sm text-white/80">{signalTotal ?? "Unavailable"}</dd>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-4 py-4 last:pb-0">
                  <dt className="text-sm text-white/50">Assistant Records</dt>
                  <dd className="min-w-0 text-right">
                    <span className="font-mono text-sm text-white/80">{assistantActivity.total}</span>
                    {assistantRecordsMessage ? (
                      <p className="mt-3 text-xs leading-5 text-white/40">{assistantRecordsMessage}</p>
                    ) : (
                      <div className="mt-3 space-y-2 text-left">
                        {assistantActivity.messages?.slice(0, 2).map((message, index) => (
                          <div
                            key={message.id ?? `${message.session}-${message.created_at ?? message.date}-${index}`}
                            className="rounded-xl bg-white/[0.035] px-3 py-2 text-xs text-white/45 ring-1 ring-white/10"
                          >
                            <div>Session: {message.session}</div>
                            <div className="mt-1">Recorded: {message.created_at ?? message.date}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </dd>
                </div>
              </dl>
            </aside>
          </div>
        </RevealSection>
      )}
    </div>
  );
}
