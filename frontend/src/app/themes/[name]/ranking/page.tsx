"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { fetchRanking, Stock } from "@/lib/api";
import { RatingBadge } from "@/components/rating-badge";
import { RatingPieChart } from "@/components/rating-pie-chart";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { gsap, useGSAP } from "@/lib/gsap";

export default function RankingPage() {
  const params = useParams<{ name: string }>();
  const router = useRouter();
  const [stocks, setStocks] = useState<Stock[]>([]);
  const [loading, setLoading] = useState(true);
  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchRanking(params.name)
      .then((res) => setStocks(res.stocks))
      .finally(() => setLoading(false));
  }, [params.name]);

  useGSAP(
    () => {
      if (loading || !tableRef.current) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-gsap-row]", {
          x: -15,
          autoAlpha: 0,
          duration: 0.35,
          ease: "power2.out",
          stagger: 0.02,
        });
        gsap.from("[data-gsap-sidebar]", {
          y: 30,
          autoAlpha: 0,
          duration: 0.6,
          ease: "power2.out",
          delay: 0.3,
        });
      });
    },
    { scope: tableRef, dependencies: [loading, stocks] }
  );

  if (loading) return <div className="rounded-2xl bg-muted/50 p-8 animate-pulse h-60" />;

  const RANK_BG: Record<number, string> = {
    1: "bg-gradient-to-r from-yellow-50 to-amber-50",
    2: "bg-gradient-to-r from-slate-50 to-gray-100",
    3: "bg-gradient-to-r from-orange-50 to-amber-50",
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          &larr; 返回
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{params.name} 主题评分排名</h1>
        <Link
          href={`/themes/${params.name}/index`}
          className="text-sm font-medium text-purple-600 hover:text-purple-800 transition-colors ml-auto"
        >
          查看指数走势
        </Link>
      </div>

      {stocks.length === 0 ? (
        <div className="rounded-2xl bg-muted/50 p-12 text-center text-muted-foreground">
          暂无评分数据，请先运行 Pipeline
        </div>
      ) : (
        <div ref={tableRef} className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className="rounded-2xl bg-white ring-1 ring-black/5 shadow-sm overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>股票</TableHead>
                  <TableHead>代码</TableHead>
                  <TableHead>评级</TableHead>
                  <TableHead className="text-right">总分</TableHead>
                  <TableHead className="text-right">相关性</TableHead>
                  <TableHead className="text-right">技术面</TableHead>
                  <TableHead className="text-right">概念</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stocks.map((s) => (
                  <TableRow
                    key={s.code}
                    data-gsap-row
                    className={`cursor-pointer hover:bg-blue-50/50 transition-colors ${RANK_BG[s.rank] || ""}`}
                    onClick={() => router.push(`/stocks/${s.code}`)}
                  >
                    <TableCell className="font-mono font-semibold">
                      {s.rank <= 3 ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold text-white gradient-blue">
                          {s.rank}
                        </span>
                      ) : s.rank}
                    </TableCell>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">{s.code}</TableCell>
                    <TableCell><RatingBadge rating={s.rating} /></TableCell>
                    <TableCell className="text-right font-mono font-semibold">
                      {s.final_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      {s.correlation_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      {s.tech_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      {s.overlap_score.toFixed(1)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-4" data-gsap-sidebar>
            <div className="rounded-2xl bg-white ring-1 ring-black/5 shadow-sm overflow-hidden">
              <div className="h-1 gradient-blue" />
              <div className="p-5">
                <h3 className="text-sm font-semibold mb-3">评级分布</h3>
                <RatingPieChart stocks={stocks} />
              </div>
            </div>
            <div className="rounded-2xl bg-white ring-1 ring-black/5 shadow-sm overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-purple-500 to-pink-500" />
              <div className="p-5 text-sm space-y-2">
                <h3 className="font-semibold mb-3">统计</h3>
                <div className="flex justify-between"><span className="text-muted-foreground">参与评分</span><span className="font-mono font-medium">{stocks.length} 只</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">AAA</span><span className="font-mono font-medium">{stocks.filter((s) => s.rating === "AAA").length} 只</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">AA</span><span className="font-mono font-medium">{stocks.filter((s) => s.rating === "AA").length} 只</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">最高分</span><span className="font-mono font-medium">{stocks[0]?.final_score.toFixed(2)}</span></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
