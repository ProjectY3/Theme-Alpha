"use client";

import { useEffect, useState } from "react";
import {
  ASSISTANT_PRIORITY_LABEL,
  ASSISTANT_SESSION_LABEL,
  AssistantMessage,
  AssistantSession,
  AssistantSummaryResponse,
  fetchAssistantMessages,
  fetchAssistantSummary,
} from "@/lib/assistant-messages";
import { ResearchSubjectLink } from "@/components/research-dashboard/research-subject-link";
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

function MessageCard({ message }: { message: AssistantMessage }) {
  const priority = message.priority || "info";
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
              <ResearchSubjectLink
                code={message.code}
                name={message.name}
                theme={message.theme ?? "AI"}
                date={message.date}
                className="font-mono text-[11px] text-white/40 underline-offset-4 hover:underline focus-visible:outline-2"
              >
                {message.name}
                {message.code ? ` ${message.code}` : ""}
              </ResearchSubjectLink>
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
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<AssistantSession | "">("");

  useEffect(() => {
    let cancelled = false;
    fetchAssistantMessages({ theme: "AI", session: session || undefined, limit: 20 })
      .then(async (res) => {
        if (cancelled) return;
        setMessages(res.messages);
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
          setError("助手提醒暂时不可用，请稍后重试。");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  return (
    <div className="w-full max-w-4xl mx-auto px-6 py-20 text-white">
      <div className="flex items-center gap-3 mb-8">
        <h2 className="text-3xl font-bold tracking-tight">AI 盘中助手</h2>
      </div>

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
              setError(null);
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
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl ring-1 ring-red-400/25 bg-red-500/[0.08] p-12 text-center text-red-100/80 backdrop-blur-xl"
        >
          {error}
        </div>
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
              />
            ))}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
