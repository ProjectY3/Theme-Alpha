"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchSignals, Signal } from "@/lib/api";
import { RevealSection } from "./reveal-section";
import { ResearchSubjectLink } from "@/components/research-dashboard/research-subject-link";

const TYPE_LABEL: Record<string, string> = {
  market: "市场", buy: "买入", sell: "卖出", risk: "风险", theme: "主题",
};
const TYPE_COLOR: Record<string, string> = {
  market: "bg-gradient-to-r from-purple-500 to-indigo-500 text-white",
  buy: "bg-gradient-to-r from-red-500 to-rose-500 text-white",
  sell: "bg-gradient-to-r from-green-500 to-emerald-500 text-white",
  risk: "bg-gradient-to-r from-orange-500 to-amber-500 text-white",
  theme: "bg-gradient-to-r from-blue-500 to-cyan-500 text-white",
};
const LEVEL_COLOR: Record<string, string> = {
  info: "bg-gray-100 text-gray-700",
  warning: "bg-orange-100 text-orange-800",
  critical: "bg-red-100 text-red-800",
};
const TYPE_FILTERS = [
  { value: "", label: "全部" },
  { value: "buy", label: "买入" },
  { value: "sell", label: "卖出" },
  { value: "risk", label: "风险" },
  { value: "theme", label: "主题" },
];

export function SignalsSection() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("");

  useEffect(() => {
    fetchSignals({ type: filterType || undefined, days: 30 })
      .then((res) => setSignals(res.signals))
      .catch(() => setSignals([]))
      .finally(() => setLoading(false));
  }, [filterType]);

  return (
    <div className="w-full max-w-4xl mx-auto px-6 py-20 text-white">
      <div className="flex items-center gap-3 mb-8">
        <h2 className="text-3xl font-bold tracking-tight">信号中心</h2>
        <Link href="/signals" className="text-sm text-blue-400 hover:text-blue-300 ml-auto transition-colors">
          完整列表 →
        </Link>
      </div>

      {/* 类型筛选 */}
      <div className="flex flex-wrap gap-2 mb-5">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => {
              setLoading(true);
              setFilterType(f.value);
            }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              filterType === f.value
                ? "gradient-blue text-white shadow-md"
                : "bg-white/[0.06] ring-1 ring-white/15 text-white/60 hover:ring-white/30 hover:text-white"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white/5 animate-pulse h-72" />
      ) : signals.length === 0 ? (
        <div className="rounded-2xl ring-1 ring-white/10 p-12 text-center text-white/40 backdrop-blur-xl" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
          暂无信号
        </div>
      ) : (
        <RevealSection stagger={100}>
          <div className="rounded-2xl ring-1 ring-white/10 backdrop-blur-xl divide-y divide-white/10 overflow-hidden" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
            {signals.slice(0, 12).map((s) => (
              <ResearchSubjectLink key={s.id} code={s.code} name={s.name} theme={s.theme ?? "AI"} date={s.date}
                className="flex min-h-11 items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-white/[0.04] focus-visible:outline-2">
                <span className="font-mono text-xs text-white/40 w-20 shrink-0">{s.date}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_COLOR[s.signal_type] || ""}`}>
                  {TYPE_LABEL[s.signal_type] || s.signal_type}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${LEVEL_COLOR[s.level] || ""}`}>
                  {s.level}
                </span>
                <span className="truncate flex-1 text-white/80">{s.content}</span>
              </ResearchSubjectLink>
            ))}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
