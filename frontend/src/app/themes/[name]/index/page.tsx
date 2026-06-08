"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { fetchIndex, IndexPoint } from "@/lib/api";
import { gsap, useGSAP } from "@/lib/gsap";

export default function IndexPage() {
  const params = useParams<{ name: string }>();
  const [data, setData] = useState<IndexPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchIndex(params.name, 60)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [params.name]);

  useGSAP(
    () => {
      if (loading || !containerRef.current) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-gsap-stat]", {
          y: 25,
          autoAlpha: 0,
          duration: 0.5,
          ease: "power2.out",
          stagger: 0.1,
        });
        gsap.from("[data-gsap-chart]", {
          autoAlpha: 0,
          y: 20,
          duration: 0.7,
          ease: "power2.out",
          delay: 0.4,
        });
      });
    },
    { scope: containerRef, dependencies: [loading, data] }
  );

  if (loading) return <p className="text-muted-foreground">加载中...</p>;

  const latest = data[data.length - 1];
  const first = data[0];
  const totalReturn = latest && first
    ? ((latest.index_value - first.index_value) / first.index_value * 100).toFixed(2)
    : "0";

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          &larr; 返回
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{params.name} 主题指数</h1>
        <Link
          href={`/themes/${params.name}/ranking`}
          className="text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors ml-auto"
        >
          查看评分排名
        </Link>
      </div>

      {data.length === 0 ? (
        <div className="rounded-2xl bg-muted/50 p-12 text-center text-muted-foreground">
          暂无指数数据，请先运行 Pipeline
        </div>
      ) : (
        <div ref={containerRef} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div data-gsap-stat className="rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 p-5 ring-1 ring-blue-100">
              <div className="text-sm text-blue-600/70 mb-1">最新指数</div>
              <p className="text-2xl font-bold text-blue-900">{latest?.index_value.toFixed(2)}</p>
            </div>
            <div data-gsap-stat className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 p-5 ring-1 ring-emerald-100">
              <div className="text-sm text-emerald-600/70 mb-1">今日涨跌</div>
              <p className={`text-2xl font-bold ${(latest?.change_pct ?? 0) >= 0 ? "text-red-600" : "text-green-600"}`}>
                {(latest?.change_pct ?? 0) >= 0 ? "+" : ""}{latest?.change_pct.toFixed(2)}%
              </p>
            </div>
            <div data-gsap-stat className="rounded-2xl bg-gradient-to-br from-purple-50 to-pink-50 p-5 ring-1 ring-purple-100">
              <div className="text-sm text-purple-600/70 mb-1">区间收益</div>
              <p className={`text-2xl font-bold ${Number(totalReturn) >= 0 ? "text-red-600" : "text-green-600"}`}>
                {Number(totalReturn) >= 0 ? "+" : ""}{totalReturn}%
              </p>
            </div>
          </div>

          <div data-gsap-chart className="rounded-2xl bg-white ring-1 ring-black/5 shadow-sm p-6">
            <h3 className="text-base font-semibold mb-4">指数走势（近 {data.length} 天）</h3>
              <ResponsiveContainer width="100%" height={350}>
                <LineChart data={data}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12 }}
                    tickFormatter={(v) => v.slice(5)}
                  />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 12 }} />
                  <Tooltip
                    labelFormatter={(v) => `日期: ${v}`}
                    formatter={(v) => [Number(v).toFixed(2), "指数"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="index_value"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
