"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * 主题星系区块的滚动淡出包装。
 * 第一屏向上滚动时，星系内容随滚动进度渐隐 + 轻微上移，
 * 与下方日报区块的渐显形成丝滑交接。星空背景层不受影响。
 */
export function ThemeFadeOut({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [style, setStyle] = useState<{ opacity: number; transform: string }>({
    opacity: 1,
    transform: "translateY(0)",
  });

  useEffect(() => {
    if (reducedMotion) return;

    const onScroll = () => {
      const vh = window.innerHeight;
      const y = window.scrollY;
      // 滚动 0 → 1屏：opacity 1 → 0
      const progress = Math.min(1, Math.max(0, y / (vh * 0.85)));
      setStyle({
        opacity: 1 - progress,
        transform: `translateY(${-progress * 40}px)`,
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      className="min-h-[100dvh]"
      style={{
        opacity: reducedMotion ? 1 : style.opacity,
        transform: reducedMotion ? "none" : style.transform,
        pointerEvents: reducedMotion || style.opacity >= 0.05 ? "auto" : "none",
        willChange: reducedMotion ? "auto" : "opacity, transform",
      }}
    >
      {children}
    </div>
  );
}
