"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ASSISTANT_PRIORITY_LABEL,
  ASSISTANT_SESSION_LABEL,
  AssistantMessage,
  AssistantSession,
  AssistantSummaryResponse,
  fetchAssistantMessages,
  fetchAssistantSummary,
  generateAssistantMessages,
  markAssistantMessageRead,
  runAssistantMessages,
} from "@/lib/assistant-messages";
import { RevealSection } from "./reveal-section";

const SESSION_FILTERS: Array<{ value: AssistantSession | ""; label: string }> = [
  { value: "", label: "全部" },
  { value: "pre_market", label: ASSISTANT_SESSION_LABEL.pre_market },
  { value: "intraday", label: ASSISTANT_SESSION_LABEL.intraday },
  { value: "post_market", label: ASSISTANT_SESSION_LABEL.post_market },
];

const PRIORITY_CLASS: Record<string, string> = {
  critical: "bg-red-500/15 text-red-200 ring-red-400/40",
  warning: "bg-amber-500/15 text-amber-100 ring-amber-300/40",
  info: "bg-sky-500/15 text-sky-100 ring-sky-300/35",
};

const SESSION_CLASS: Record<AssistantSession, string> = {
  pre_market: "text-cyan-200",
  intraday: "text-emerald-200",
  post_market: "text-violet-200",
};

function decrementSummary(
  summary: AssistantSummaryResponse | null,
  message: AssistantMessage,
): AssistantSummaryResponse | null {
  if (!summary || message.status === "read") return summary;
  const sessionSummary = summary.by_session[message.session];
  const criticalDelta = message.priority === "critical" ? 1 : 0;
  return {
    ...summary,
    unread: Math.max(0, summary.unread - 1),
    critical_unread: Math.max(0, summary.critical_unread - criticalDelta),
    by_session: {
      ...summary.by_session,
      [message.session]: {
        ...sessionSummary,
        unread: Math.max(0, sessionSummary.unread - 1),
        critical_unread: Math.max(0, sessionSummary.critical_unread - criticalDelta),
      },
    },
  };
}

function MessageCard({
  message,
  onMarkRead,
}: {
  message: AssistantMessage;
  onMarkRead: (message: AssistantMessage) => Promise<void>;
}) {
  const priority = message.priority || "info";
  const canMarkRead = Boolean(message.id) && message.status !== "read";
  return (
    <article className="rounded-xl ring-1 ring-white/10 bg-white/[0.04] px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-300 shadow-[0_0_16px_rgba(110,231,183,0.8)]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-xs font-medium ${SESSION_CLASS[message.session]}`}>
              {ASSISTANT_SESSION_LABEL[message.session]}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${PRIORITY_CLASS[priority] || PRIORITY_CLASS.info}`}>
              {ASSISTANT_PRIORITY_LABEL[priority] || priority}
            </span>
            {message.name && (
              <span className="font-mono text-[11px] text-white/40">
                {message.name}{message.code ? ` ${message.code}` : ""}
              </span>
            )}
            {canMarkRead && (
              <button
                type="button"
                onClick={() => {
                  void onMarkRead(message);
                }}
                className="ml-auto rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-white/55 ring-1 ring-white/15 transition hover:text-white hover:ring-white/30"
              >
                已读
              </button>
            )}
          </div>
          <h3 className="mt-2 text-base font-semibold text-white">{message.title}</h3>
          <p className="mt-2 text-sm leading-6 text-white/72">{message.body}</p>
          {message.action && (
            <p className="mt-3 border-l-2 border-emerald-300/60 pl-3 text-sm font-medium leading-6 text-white/86">
              {message.action}
            </p>
          )}
          {message.reason && (
            <p className="mt-2 text-xs leading-5 text-white/42">{message.reason}</p>
          )}
        </div>
      </div>
    </article>
  );
}

export function AssistantSection() {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [summary, setSummary] = useState<AssistantSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [runStatus, setRunStatus] = useState<string>("");
  const [session, setSession] = useState<AssistantSession | "">("");

  useEffect(() => {
    let cancelled = false;
    fetchAssistantMessages({ theme: "AI", session: session || undefined, limit: 20 })
      .then(async (res) => {
        if (cancelled) return;
        if (res.messages.length > 0) {
          setMessages(res.messages);
          return;
        }
        const generated = await generateAssistantMessages({
          theme: "AI",
          session: session || "all",
        });
        if (!cancelled) setMessages(generated.messages);
      })
      .then(async () => {
        try {
          const nextSummary = await fetchAssistantSummary({ theme: "AI" });
          if (!cancelled) setSummary(nextSummary);
        } catch {
          if (!cancelled) setSummary(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMessages([]);
          setSummary(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const handleMarkRead = useCallback(async (message: AssistantMessage) => {
    if (!message.id) return;
    const result = await markAssistantMessageRead({ id: message.id });
    if (!result.ok) return;
    setSummary((current) => decrementSummary(current, message));
    setMessages((current) =>
      current.map((item) =>
        item.id === message.id ? { ...item, status: "read" } : item,
      ),
    );
  }, []);

  const handleRunAssistant = useCallback(async () => {
    setSyncing(true);
    setLoading(true);
    setRunStatus("");
    try {
      const runResult = await runAssistantMessages({
        theme: "AI",
        session: session || "auto",
        push: true,
      });
      const nextMessages = await fetchAssistantMessages({
        theme: "AI",
        session: session || undefined,
        limit: 20,
      });
      setMessages(nextMessages.messages);
      if (runResult.summary) {
        setSummary(runResult.summary);
      } else {
        try {
          setSummary(await fetchAssistantSummary({ theme: "AI" }));
        } catch {
          setSummary(null);
        }
      }
      setRunStatus(`Generated ${runResult.generated} · ${runResult.pushed ? "Pushed" : "Not pushed"}`);
    } catch {
      setMessages([]);
      setSummary(null);
      setRunStatus("Sync failed");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [session]);

  return (
    <div className="w-full max-w-4xl mx-auto px-6 py-20 text-white">
      <div className="flex items-center gap-3 mb-8">
        <h2 className="text-3xl font-bold tracking-tight">AI 盘中助手</h2>
        <button
          type="button"
          onClick={() => {
            void handleRunAssistant();
          }}
          disabled={syncing}
          className="ml-auto rounded-full bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/62 ring-1 ring-white/15 transition hover:text-white hover:ring-white/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {syncing ? "Syncing" : "Sync"}
        </button>
      </div>

      {runStatus && (
        <div className="mb-4 text-xs font-medium text-white/42">
          {runStatus}
        </div>
      )}

      {summary && (
        <div className="mb-5 grid grid-cols-3 gap-2 text-sm">
          <div className="rounded-lg bg-white/[0.05] px-3 py-2 ring-1 ring-white/10">
            <div className="text-[11px] text-white/38">未读</div>
            <div className="mt-1 text-xl font-semibold text-white">{summary.unread}</div>
          </div>
          <div className="rounded-lg bg-red-500/[0.08] px-3 py-2 ring-1 ring-red-400/20">
            <div className="text-[11px] text-red-100/55">紧急</div>
            <div className="mt-1 text-xl font-semibold text-red-100">{summary.critical_unread}</div>
          </div>
          <div className="rounded-lg bg-emerald-500/[0.08] px-3 py-2 ring-1 ring-emerald-300/20">
            <div className="text-[11px] text-emerald-100/55">盘中</div>
            <div className="mt-1 text-xl font-semibold text-emerald-100">
              {summary.by_session.intraday.unread}
            </div>
          </div>
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        {SESSION_FILTERS.map((item) => (
          <button
            key={item.value}
            onClick={() => {
              setLoading(true);
              setSession(item.value);
            }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              session === item.value
                ? "gradient-blue text-white shadow-md"
                : "bg-white/[0.06] ring-1 ring-white/15 text-white/60 hover:ring-white/30 hover:text-white"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white/5 animate-pulse h-80" />
      ) : messages.length === 0 ? (
        <div className="rounded-2xl ring-1 ring-white/10 p-12 text-center text-white/42 backdrop-blur-xl" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
          暂无助手提醒
        </div>
      ) : (
        <RevealSection stagger={90}>
          <div className="rounded-2xl ring-1 ring-white/10 backdrop-blur-xl p-4 space-y-3" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
            {messages.slice(0, 10).map((message, index) => (
              <MessageCard
                key={message.id ?? `${message.title}-${index}`}
                message={message}
                onMarkRead={handleMarkRead}
              />
            ))}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
