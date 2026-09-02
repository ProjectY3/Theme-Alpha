"use client";

import { useEffect, useState } from "react";
import { fetchSignals, Signal } from "@/lib/api";
import { resolveApiBaseUrl } from "@/lib/api-base";
import { buildMarketOverview, fetchMarketOverview, MarketOverview } from "@/lib/market-overview";
import { RevealSection } from "./reveal-section";

const POSITION_TONE_CLASS: Record<MarketOverview["position"]["tone"], string> = {
  positive: "text-emerald-600",
  caution: "text-amber-600",
  risk: "text-orange-600",
  danger: "text-red-600",
  neutral: "text-gray-500",
};

const THEME_DISPLAY: Record<string, string> = {
  AI: "人工智能", semiconductor: "半导体", medical: "创新药", robotics: "机器人",
};

interface DailyReport {
  date: string;
  theme_strength_top: Array<{ theme: string; strength_score: number }>;
  advisor?: {
    summary?: string;
    confidence?: string;
    ready?: Array<{ code: string; name: string }>;
    confirm?: Array<{ code: string; name: string }>;
    avoid?: Array<{ code: string; name: string }>;
  } | null;
}

function generateAnalysis(overview: MarketOverview | null, report: DailyReport | null, signals: Signal[]): string {
  if (report?.advisor?.summary) {
    return report.advisor.summary;
  }
  const parts: string[] = [];
  if (overview && overview.status !== "UNKNOWN") {
    parts.push(`今日市场整体${overview.statusLabel}。`);
  } else {
    parts.push("今日市场状态未评估（非交易日或数据未更新）。");
  }
  if (report?.theme_strength_top?.length) {
    const top = report.theme_strength_top[0];
    parts.push(`主题强度方面，${THEME_DISPLAY[top.theme] || top.theme}板块领先（强度 ${top.strength_score.toFixed(1)}），建议重点关注。`);
  }
  const buyCount = signals.filter((s) => s.signal_type === "buy").length;
  const riskCount = signals.filter((s) => s.signal_type === "risk").length;
  if (buyCount > 0) parts.push(`系统触发 ${buyCount} 个买入信号。`);
  if (riskCount > 0) parts.push(`${riskCount} 个风险提示需注意。`);
  if (buyCount === 0 && riskCount === 0) parts.push("今日无新增交易信号。");
  parts.push("以上为 AI 系统自动分析，仅供参考，不构成投资建议。");
  return parts.join("");
}

export function ReportSection() {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchMarketOverview().catch(() => buildMarketOverview(null)),
      fetchSignals({ days: 1 }).catch(() => ({ signals: [], total: 0 })),
      fetch(`${resolveApiBaseUrl()}/daily-report?format=json`).then((r) => r.json()).catch(() => null),
    ]).then(([marketOverview, sig, rpt]) => {
      setOverview(marketOverview);
      setSignals(sig.signals);
      setReport(rpt);
      setLoading(false);
    });
  }, []);

  const status = overview?.status || "UNKNOWN";
  const posAdvice = overview?.position;
  const posAdviceColor = POSITION_TONE_CLASS[posAdvice?.tone ?? "neutral"];
  const indices = overview?.indices.filter((index) => index.changePct !== null) ?? [];
  const analysis = generateAnalysis(overview, report, signals);

  return (
    <div className="w-full max-w-4xl mx-auto px-6 py-20 text-white">
      <div className="flex items-center gap-3 mb-8">
        <h2 className="text-3xl font-bold tracking-tight">每日复盘</h2>
        <span className="text-sm text-white/40 ml-auto font-mono">
          {report?.date || overview?.date || "—"}
        </span>
      </div>

      {loading ? (
        <div className="space-y-5 animate-pulse">
          <div className="rounded-2xl bg-white/5 h-28" />
          <div className="rounded-2xl bg-white/5 h-40" />
          <div className="rounded-2xl bg-white/5 h-48" />
        </div>
      ) : (
        <RevealSection stagger={140}>
          {/* AI 分析 */}
          <div className="rounded-2xl ring-1 ring-white/10 p-6 backdrop-blur-xl mb-5" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
            <h3 className="text-base font-semibold mb-3 flex items-center gap-2">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400" />
              AI 分析摘要
            </h3>
            <p className="text-sm text-white/70 leading-relaxed">{analysis}</p>
          </div>

          {/* 市场 + 仓位 */}
          <div className="grid gap-5 sm:grid-cols-2 mb-5">
            <div className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
              <div className="text-sm text-white/40 mb-2">市场状态</div>
              <div className="flex items-center gap-3 mb-3">
                <span className={`text-2xl font-bold ${posAdviceColor}`}>{status}</span>
                <span className={`text-sm ${posAdviceColor}`}>{posAdvice?.description}</span>
              </div>
              {indices.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-white/10">
                  {indices.map((idx) => (
                    <div key={idx.key} className="flex justify-between items-center text-sm">
                      <span className="text-white/50">{idx.label}</span>
                      <span className={`font-mono font-medium ${(idx.changePct as number) >= 0 ? "text-red-400" : "text-green-400"}`}>
                        {idx.changeLabel}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-white/40 pt-3 border-t border-white/10">暂无指数数据</p>
              )}
            </div>
            <div className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
              <div className="text-sm text-white/40 mb-2">仓位建议</div>
              <div className="flex items-baseline gap-2 mb-3">
                <span className={`text-3xl font-bold ${posAdviceColor}`}>{posAdvice?.percent}%</span>
                <span className="text-base font-medium">{posAdvice?.label}</span>
              </div>
              <div className="pt-3 border-t border-white/10">
                <div className="text-xs text-white/40 mb-2">个股配置（占可用仓位）</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { r: "AAA", l: "重仓30%", c: "bg-red-500/20 text-red-300" },
                    { r: "AA", l: "标配20%", c: "bg-orange-500/20 text-orange-300" },
                    { r: "A", l: "轻仓10%", c: "bg-yellow-500/20 text-yellow-300" },
                    { r: "B", l: "观望", c: "bg-white/10 text-white/50" },
                    { r: "C", l: "回避", c: "bg-white/10 text-white/40" },
                  ].map((item) => (
                    <span key={item.r} className={`rounded-full px-2 py-0.5 text-xs font-medium ${item.c}`}>
                      {item.r} {item.l}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 主题强度 */}
          <div className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl bg-white/[0.04]">
            <h3 className="text-base font-semibold mb-4">主题强度排名</h3>
            {report?.theme_strength_top?.length ? (
              <div className="space-y-3">
                {report.theme_strength_top.map((t, i) => (
                  <div key={t.theme} className="flex items-center gap-3">
                    <span className="text-sm font-mono text-white/40 w-6">#{i + 1}</span>
                    <span className="text-sm font-medium w-20">{THEME_DISPLAY[t.theme] || t.theme}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-blue-400 to-purple-400" style={{ width: `${Math.min(100, t.strength_score)}%` }} />
                    </div>
                    <span className="text-sm font-mono w-10 text-right">{t.strength_score.toFixed(1)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-white/40">暂无主题强度数据</p>
            )}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
