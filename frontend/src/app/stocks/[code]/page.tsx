"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area,
} from "recharts";
import { fetchStockDetail, StockDetail } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RatingBadge } from "@/components/rating-badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { gsap, useGSAP } from "@/lib/gsap";

export default function StockDetailPage() {
  const params = useParams<{ code: string }>();
  const [stock, setStock] = useState<StockDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchStockDetail(params.code)
      .then(setStock)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [params.code]);

  useGSAP(
    () => {
      if (loading || !containerRef.current) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-gsap-section]", {
          y: 30,
          autoAlpha: 0,
          duration: 0.5,
          ease: "power2.out",
          stagger: 0.12,
        });
      });
    },
    { scope: containerRef, dependencies: [loading, stock] }
  );

  if (loading) return <p className="text-muted-foreground">加载中...</p>;
  if (error) return <p className="text-red-500">{error}</p>;
  if (!stock) return null;

  const latestScore = stock.scores_history[0];
  const priceData = stock.daily.map((d) => ({
    date: d.date,
    close: d.close,
    volume: d.volume,
    change_pct: d.change_pct,
  }));

  return (
    <div ref={containerRef}>
      <div className="flex items-center gap-4 mb-6">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
          &larr; 返回
        </Link>
        <h1 className="text-2xl font-bold">
          {stock.name}
          <span className="text-base font-normal text-muted-foreground ml-2">
            {stock.code}
          </span>
        </h1>
        {latestScore && (
          <RatingBadge rating={latestScore.rating} />
        )}
      </div>

      {/* Stats row */}
      <div data-gsap-section className="grid gap-4 sm:grid-cols-4 mb-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">最新价</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold">
              {stock.daily.length > 0 ? stock.daily[stock.daily.length - 1].close.toFixed(2) : "-"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">今日涨跌</CardTitle>
          </CardHeader>
          <CardContent>
            {stock.daily.length > 0 ? (
              <p className={`text-xl font-bold ${stock.daily[stock.daily.length - 1].change_pct >= 0 ? "text-red-500" : "text-green-500"}`}>
                {stock.daily[stock.daily.length - 1].change_pct >= 0 ? "+" : ""}
                {stock.daily[stock.daily.length - 1].change_pct.toFixed(2)}%
              </p>
            ) : <p>-</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">综合评分</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold">
              {latestScore ? latestScore.final_score.toFixed(1) : "-"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">所属主题</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1">
              {stock.themes.map((t) => (
                <Badge key={t.name} variant="secondary">{t.display_name}</Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Price chart */}
      <Card data-gsap-section className="mb-6">
        <CardHeader>
          <CardTitle>股价走势（近 {priceData.length} 天）</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={priceData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => v.slice(5)} />
              <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11 }} />
              <Tooltip
                labelFormatter={(v) => `日期: ${v}`}
                formatter={(v) => [Number(v).toFixed(2), "收盘价"]}
              />
              <Area type="monotone" dataKey="close" stroke="#3b82f6" fill="#3b82f620" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Score history */}
      {stock.scores_history.length > 0 && (
        <Card data-gsap-section className="mb-6">
          <CardHeader>
            <CardTitle>评分历史</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>日期</TableHead>
                  <TableHead>评级</TableHead>
                  <TableHead className="text-right">总分</TableHead>
                  <TableHead className="text-right">相关性</TableHead>
                  <TableHead className="text-right">技术面</TableHead>
                  <TableHead className="text-right">概念</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stock.scores_history.slice(0, 20).map((s) => (
                  <TableRow key={s.date + s.theme}>
                    <TableCell className="font-mono text-xs">{s.date}</TableCell>
                    <TableCell><RatingBadge rating={s.rating} /></TableCell>
                    <TableCell className="text-right font-mono">{s.final_score.toFixed(1)}</TableCell>
                    <TableCell className="text-right font-mono">{s.correlation_score.toFixed(1)}</TableCell>
                    <TableCell className="text-right font-mono">{s.tech_score.toFixed(1)}</TableCell>
                    <TableCell className="text-right font-mono">{s.overlap_score.toFixed(1)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Signals */}
      {stock.signals.length > 0 && (
        <Card data-gsap-section>
          <CardHeader>
            <CardTitle>相关信号</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>日期</TableHead>
                  <TableHead>类型</TableHead>
                  <TableHead>内容</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stock.signals.slice(0, 10).map((sig) => (
                  <TableRow key={sig.id}>
                    <TableCell className="font-mono text-xs">{sig.date}</TableCell>
                    <TableCell>
                      <Badge variant={sig.signal_type === "buy" ? "destructive" : "secondary"}>
                        {sig.signal_type}
                      </Badge>
                    </TableCell>
                    <TableCell>{sig.content}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
