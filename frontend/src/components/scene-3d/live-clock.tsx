"use client";

import { useEffect, useState } from "react";

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatLocal(d: Date): { date: string; time: string } {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { date, time };
}

export function LiveClock() {
  // 不在初始 state 设置 Date，避免 SSR/CSR 不一致；mount 后再启动
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const initialId = window.setTimeout(() => setNow(new Date()), 0);
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(initialId);
      clearInterval(id);
    };
  }, []);

  if (!now) return null;
  const { date, time } = formatLocal(now);

  return (
    <div className="pointer-events-none fixed top-6 right-6 z-30">
      <div className="flex items-center gap-2 px-3 py-2 rounded-full backdrop-blur-xl bg-black/30 ring-1 ring-white/10">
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
        <span className="text-white/30">|</span>
        <span
          className="text-xs text-white/70 font-mono"
          style={{ letterSpacing: "0.1em" }}
        >
          {date}
        </span>
        <span
          className="text-xs text-white font-mono tabular-nums"
          style={{ letterSpacing: "0.05em" }}
        >
          {time}
        </span>
      </div>
    </div>
  );
}
