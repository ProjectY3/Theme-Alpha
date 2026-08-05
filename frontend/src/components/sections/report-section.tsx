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
  AssistantMessage,
  AssistantSummaryResponse,
  fetchAssistantMessages,
  fetchAssistantSummary,
  getAssistantRecordsMessage,
} from "@/lib/assistant-messages";
import { fetchMarketOverview, MarketOverview } from "@/lib/market-overview";
import { RevealSection } from "./reveal-section";

export function ReportSection() {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
  const [signalTotal, setSignalTotal] = useState<number | null>(null);
  const [assistantSummary, setAssistantSummary] = useState<AssistantSummaryResponse | null>(null);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[] | null>(null);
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
      setAssistantMessages(messagesResult.status === "fulfilled" ? messagesResult.value.messages : null);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const researchStates = buildResearchStateCounts(advisor);
  const researchStateSummary = buildResearchStateSummary(advisor);
  const assistantRecordsMessage = getAssistantRecordsMessage(assistantMessages);
  const latestDate = advisor?.date ?? overview?.date ?? "Unavailable";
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

      {loading ? (
        <div className="space-y-5 animate-pulse">
          <div className="rounded-2xl bg-white/5 h-28" />
          <div className="rounded-2xl bg-white/5 h-40" />
          <div className="rounded-2xl bg-white/5 h-48" />
        </div>
      ) : (
        <RevealSection stagger={140}>
          <div
            className="rounded-2xl ring-1 ring-white/10 p-6 backdrop-blur-xl mb-5"
            style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <div className="text-sm text-white/40 mb-2">Market Status</div>
                <div className="text-2xl font-bold text-white">
                  {marketStatus}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-white/60">
                  Persisted market record · {marketRecordDate}
                </p>
              </div>
              <div>
                <div className="text-sm text-white/40 mb-2">Advisor Summary</div>
                <p className="text-sm leading-relaxed text-white/75">
                  {researchStateSummary}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-5 sm:grid-cols-4">
            {researchStates.map((state) => (
              <div
                key={state.key}
                className="rounded-2xl ring-1 ring-white/10 p-4 backdrop-blur-xl"
                style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
              >
                <div className="text-xs text-white/40">{state.label}</div>
                <div className="mt-2 text-2xl font-semibold text-white">
                  {advisor ? state.count : "Unavailable"}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 mb-5 sm:grid-cols-3">
            {[
              { label: "Market Records", value: overview?.recordCount ?? "Unavailable" },
              { label: "Signal Records", value: signalTotal ?? "Unavailable" },
              { label: "Research Outputs", value: "Not exposed by current API" },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl"
                style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
              >
                <div className="text-sm text-white/40">{item.label}</div>
                <div className="mt-2 text-xl font-semibold text-white">{item.value}</div>
              </div>
            ))}
          </div>

          <div
            className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl"
            style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}
          >
            <div className="flex items-baseline justify-between gap-3 mb-4">
              <h3 className="text-base font-semibold">Assistant Records</h3>
              <span className="font-mono text-sm text-white/60">
                {assistantSummary?.total ?? "Unavailable"}
              </span>
            </div>
            {assistantRecordsMessage ? (
              <p className="text-sm text-white/40">{assistantRecordsMessage}</p>
            ) : (
              <div className="space-y-3">
                {assistantMessages?.slice(0, 3).map((message, index) => (
                  <article
                    key={message.id ?? `${message.session}-${message.created_at ?? message.date}-${index}`}
                    className="rounded-xl ring-1 ring-white/10 bg-white/[0.04] px-4 py-3"
                  >
                    <h4 className="text-sm font-medium text-white">Assistant record {index + 1}</h4>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/45">
                      <span>Session: {message.session}</span>
                      <span>Recorded: {message.created_at ?? message.date}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
