"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fetchSignals, Signal } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { gsap, useGSAP } from "@/lib/gsap";

const TYPE_LABEL: Record<string, string> = {
  market: "市场",
  buy: "买入",
  sell: "卖出",
  risk: "风险",
  theme: "主题",
};

const TYPE_COLOR: Record<string, string> = {
  market: "bg-gradient-to-r from-purple-500 to-indigo-500 text-white border-0",
  buy: "bg-gradient-to-r from-red-500 to-rose-500 text-white border-0",
  sell: "bg-gradient-to-r from-green-500 to-emerald-500 text-white border-0",
  risk: "bg-gradient-to-r from-orange-500 to-amber-500 text-white border-0",
  theme: "bg-gradient-to-r from-blue-500 to-cyan-500 text-white border-0",
};

const LEVEL_COLOR: Record<string, string> = {
  info: "bg-gray-200 text-gray-800",
  warning: "bg-orange-200 text-orange-900",
  critical: "bg-red-200 text-red-900",
};

const TYPE_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "全部" },
  { value: "buy", label: "买入" },
  { value: "sell", label: "卖出" },
  { value: "risk", label: "风险" },
  { value: "market", label: "市场" },
];

export default function SignalsPage() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("");
  const [days, setDays] = useState(30);
  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchSignals({ type: filterType || undefined, days })
      .then((res) => setSignals(res.signals))
      .finally(() => setLoading(false));
  }, [filterType, days]);

  useGSAP(
    () => {
      if (loading || !tableRef.current) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-gsap-row]", {
          x: -20,
          autoAlpha: 0,
          duration: 0.4,
          ease: "power2.out",
          stagger: 0.03,
        });
      });
    },
    { scope: tableRef, dependencies: [loading, signals] }
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
          &larr; 返回
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">信号中心</h1>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-sm text-muted-foreground mr-1">类型</span>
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
                : "bg-white ring-1 ring-black/10 text-muted-foreground hover:ring-black/20"
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="text-sm text-muted-foreground ml-3 mr-1">范围</span>
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            onClick={() => {
              setLoading(true);
              setDays(d);
            }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              days === d
                ? "gradient-blue text-white shadow-md"
                : "bg-white ring-1 ring-black/10 text-muted-foreground hover:ring-black/20"
            }`}
          >
            {d}天
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-muted/50 p-8 animate-pulse h-40" />
      ) : signals.length === 0 ? (
        <div className="rounded-2xl bg-white ring-1 ring-black/5 p-12 text-center text-muted-foreground shadow-sm">
          暂无信号
        </div>
      ) : (
        <div className="rounded-2xl bg-white ring-1 ring-black/5 shadow-sm overflow-hidden">
          <div ref={tableRef}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">日期</TableHead>
                  <TableHead className="w-16">类型</TableHead>
                  <TableHead className="w-16">级别</TableHead>
                  <TableHead className="w-16">主题</TableHead>
                  <TableHead className="w-20">代码</TableHead>
                  <TableHead>内容</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {signals.map((s) => (
                  <TableRow key={s.id} data-gsap-row>
                    <TableCell className="font-mono text-xs">{s.date}</TableCell>
                    <TableCell>
                      <Badge className={TYPE_COLOR[s.signal_type] || ""}>
                        {TYPE_LABEL[s.signal_type] || s.signal_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={LEVEL_COLOR[s.level] || ""}>{s.level}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{s.theme || "-"}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {s.code || "-"}
                    </TableCell>
                    <TableCell>{s.content}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
