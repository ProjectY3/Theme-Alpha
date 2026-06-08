"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchSignals, Signal } from "@/lib/api";
import { buildMarketOverview, fetchMarketOverview, MarketOverview } from "@/lib/market-overview";

const POSITION_TONE_CLASS: Record<MarketOverview["position"]["tone"], string> = {
  positive: "text-emerald-600",
  caution: "text-amber-600",
  risk: "text-orange-600",
  danger: "text-red-600",
  neutral: "text-gray-500",
};

const SIGNAL_TYPE_LABEL: Record<string, string> = { buy: "买入", sell: "卖出", risk: "风险", market: "市场" };
const SIGNAL_TYPE_STYLE: Record<string, string> = {
  buy: "bg-red-100 text-red-700",
  sell: "bg-green-100 text-green-700",
  risk: "bg-orange-100 text-orange-700",
  market: "bg-purple-100 text-purple-700",
};

interface DailyReport {
  date: string;
  market_status: string;
  theme_strength_top: Array<{ theme: string; strength_score: number; momentum_score?: number; breadth_score?: number; volume_score?: number }>;
  signals_summary: { buy: number; sell: number; risk: number };
  rating_changes: Array<{ code: string; name: string; prev: string; current: string }>;
}

// 主题 slug → 中文映射
const THEME_DISPLAY: Record<string, string> = {
  AI: "人工智能",
  semiconductor: "半导体",
  medical: "创新药",
  robotics: "机器人",
};

/**
 * 根据市场状态 + 主题强度 + 信号生成每日分析摘要
 * 未来接大模型，当前用规则引擎 mock
 */
function generateAnalysis(overview: MarketOverview | null, report: DailyReport | null, signals: Signal[]): string {
  const parts: string[] = [];

  if (overview && overview.status !== "UNKNOWN") {
    parts.push(`今日市场整体${overview.statusLabel}。`);
  } else {
    parts.push("今日市场状态未评估（非交易日或数据未更新）。");
  }

  if (report?.theme_strength_top && report.theme_strength_top.length > 0) {
    const top = report.theme_strength_top[0];
    const topName = THEME_DISPLAY[top.theme] || top.theme;
    parts.push(`主题强度方面，${topName}板块领先（强度 ${top.strength_score.toFixed(1)}），建议重点关注。`);
  }

  const buyCount = signals.filter((s) => s.signal_type === "buy").length;
  const riskCount = signals.filter((s) => s.signal_type === "risk").length;
  if (buyCount > 0) parts.push(`系统触发 ${buyCount} 个买入信号。`);
  if (riskCount > 0) parts.push(`${riskCount} 个风险提示需注意。`);
  if (buyCount === 0 && riskCount === 0) parts.push("今日无新增交易信号。");

  parts.push("以上为 AI 系统自动分析，仅供参考，不构成投资建议。");
  return parts.join("");
}

export default function ReportPage() {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchMarketOverview().catch(() => buildMarketOverview(null)),
      fetchSignals({ days: 1 }).catch(() => ({ signals: [], total: 0 })),
      fetch("http://127.0.0.1:8000/daily-report?format=json").then((r) => r.json()).catch(() => null),
    ]).then(([marketOverview, sig, rpt]) => {
      setOverview(marketOverview);
      setSignals(sig.signals);
      setReport(rpt);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-6 w-32 rounded bg-muted" />
        <div className="rounded-2xl bg-muted/50 h-32" />
        <div className="rounded-2xl bg-muted/50 h-40" />
        <div className="rounded-2xl bg-muted/50 h-60" />
      </div>
    );
  }

  const status = overview?.status || "UNKNOWN";
  const posAdvice = overview?.position;
  const posAdviceColor = POSITION_TONE_CLASS[posAdvice?.tone ?? "neutral"];
  const indices = overview?.indices.filter((index) => index.changePct !== null) ?? [];

  const analysis = generateAnalysis(overview, report, signals);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* 页头 */}
      <div className="flex items-center gap-4 anim-fade-in-up">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          &larr; 返回
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">每日复盘</h1>
        <span className="text-sm text-muted-foreground ml-auto font-mono">
          {report?.date || overview?.date || "—"}
        </span>
      </div>

      {/* ===== 每日分析 ===== */}
      <div className="rounded-2xl ring-1 ring-black/5 shadow-sm p-6 bg-gradient-to-br from-blue-50/50 to-indigo-50/50 anim-fade-in-up anim-stagger-1">
        <h2 className="text-base font-semibold mb-3 flex items-center gap-2">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500" />
          AI 分析摘要
        </h2>
        <p className="text-sm text-foreground/80 leading-relaxed">{analysis}</p>
      </div>

      {/* ===== 市场状态 + 仓位建议 ===== */}
      <div className="grid gap-5 sm:grid-cols-2 anim-fade-in-up anim-stagger-2">
        <div className="rounded-2xl ring-1 ring-black/5 shadow-sm p-5 bg-white">
          <div className="text-sm text-muted-foreground mb-2">市场状态</div>
          <div className="flex items-center gap-3 mb-3">
            <span className={`text-2xl font-bold ${posAdviceColor}`}>{status}</span>
            <span className={`text-sm ${posAdviceColor}`}>{posAdvice?.description}</span>
          </div>
          {/* 板块涨跌 */}
          {indices.length > 0 ? (
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-black/5">
              {indices.map((idx) => (
                <div key={idx.key} className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">{idx.label}</span>
                  <span className={`font-mono font-medium ${(idx.changePct as number) >= 0 ? "text-red-500" : "text-green-500"}`}>
                    {idx.changeLabel}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground pt-3 border-t border-black/5">暂无指数数据</p>
          )}
        </div>

        <div className="rounded-2xl ring-1 ring-black/5 shadow-sm p-5 bg-white">
          <div className="text-sm text-muted-foreground mb-2">仓位建议</div>
          <div className="flex items-baseline gap-2 mb-3">
            <span className={`text-3xl font-bold ${posAdviceColor}`}>{posAdvice?.percent}%</span>
            <span className="text-base font-medium">{posAdvice?.label}</span>
          </div>
          <div className="pt-3 border-t border-black/5">
            <div className="text-xs text-muted-foreground mb-2">个股配置（占可用仓位）</div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { r: "AAA", l: "重仓30%", c: "bg-red-100 text-red-700" },
                { r: "AA", l: "标配20%", c: "bg-orange-100 text-orange-700" },
                { r: "A", l: "轻仓10%", c: "bg-yellow-100 text-yellow-700" },
                { r: "B", l: "观望", c: "bg-gray-100 text-gray-600" },
                { r: "C", l: "回避", c: "bg-gray-100 text-gray-500" },
              ].map((item) => (
                <span key={item.r} className={`rounded-full px-2 py-0.5 text-xs font-medium ${item.c}`}>
                  {item.r} {item.l}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ===== 主题强度排名 ===== */}
      <div className="rounded-2xl ring-1 ring-black/5 shadow-sm p-5 bg-white anim-fade-in-up anim-stagger-3">
        <h2 className="text-base font-semibold mb-4">主题强度排名</h2>
        {report?.theme_strength_top && report.theme_strength_top.length > 0 ? (
          <div className="space-y-3">
            {report.theme_strength_top.map((t, i) => {
              const displayName = THEME_DISPLAY[t.theme] || t.theme;
              return (
                <div key={t.theme} className="flex items-center gap-3">
                  <span className="text-sm font-mono text-muted-foreground w-6">#{i + 1}</span>
                  <span className="text-sm font-medium w-20">{displayName}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all"
                      style={{ width: `${Math.min(100, t.strength_score)}%` }}
                    />
                  </div>
                  <span className="text-sm font-mono w-10 text-right">{t.strength_score.toFixed(1)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">暂无主题强度数据</p>
        )}
      </div>

      {/* ===== 今日信号 ===== */}
      <div className="rounded-2xl ring-1 ring-black/5 shadow-sm p-5 bg-white anim-fade-in-up anim-stagger-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">今日信号</h2>
          <Link href="/signals" className="text-sm text-blue-600 hover:text-blue-800 transition-colors">
            查看全部 →
          </Link>
        </div>
        {signals.length === 0 ? (
          <p className="text-sm text-muted-foreground">今日暂无信号</p>
        ) : (
          <div className="space-y-2">
            {signals.slice(0, 6).map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg bg-muted/30 px-3 py-2 text-sm">
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${SIGNAL_TYPE_STYLE[s.signal_type] || ""}`}>
                  {SIGNAL_TYPE_LABEL[s.signal_type] || s.signal_type}
                </span>
                {s.code && <span className="font-mono text-xs text-muted-foreground">{s.code}</span>}
                <span className="truncate">{s.content}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
