"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatLocal(d: Date): { date: string; time: string } {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { date, time };
}

export function LiveClock() {
  const reducedMotion = useReducedMotion();
  // 不在初始 state 设置 Date，避免 SSR/CSR 不一致；mount 后再启动
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    if (reducedMotion) return;

    const initialId = window.setTimeout(() => setNow(new Date()), 0);
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(initialId);
      clearInterval(id);
    };
  }, [reducedMotion]);

  if (reducedMotion || !now) return null;
  const { date, time } = formatLocal(now);

  return (
    <div className="pointer-events-none fixed right-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-40 sm:right-4 md:right-6">
      <div className="flex items-center gap-2 rounded-full bg-black/30 px-2.5 py-2 ring-1 ring-white/10 backdrop-blur-xl sm:px-3">
        {/* 状态灯：绿色，呼吸式发光 */}
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        <span
          className="text-[10px] text-emerald-300 uppercase font-mono"
          style={{ letterSpacing: "0.25em" }}
        >
          DEMO · 模拟行情
        </span>
        <span className="hidden text-white/30 sm:inline">|</span>
        <span
          className="hidden text-xs text-white/70 font-mono sm:inline"
          style={{ letterSpacing: "0.1em" }}
        >
          {date}
        </span>
        <span
          className="hidden text-xs text-white font-mono tabular-nums sm:inline"
          style={{ letterSpacing: "0.05em" }}
        >
          {time}
        </span>
      </div>
    </div>
  );
}
