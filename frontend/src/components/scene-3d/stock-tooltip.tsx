"use client";

import { useEffect, useState } from "react";
import type { HoveredSatellitePayload } from "./theme-galaxy";

interface StockTooltipProps {
  data: HoveredSatellitePayload | null;
}

function formatChange(change?: number): string {
  if (change === undefined) return "-";
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(2)}%`;
}

function changeColor(change?: number): string {
  if (change === undefined || Math.abs(change) < 0.5) return "#cbd5e1";
  return change > 0 ? "#ff8a96" : "#5eead4";
}

function getAICommentary(change?: number): string {
  if (change === undefined) return "-";
  if (change > 7) return "Main move extended / watch for pullback";
  if (change > 3) return "Capital still flowing / trend improving";
  if (change > 0.5) return "Mild advance / confirm with volume";
  if (change > -0.5) return "Sideways / wait for direction";
  if (change > -3) return "Weak pullback / watch support";
  if (change > -7) return "Pressure rising / wait for stabilization";
  return "Deep adjustment / risk alert";
}

export function StockTooltip({ data }: StockTooltipProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);
  const [renderData, setRenderData] = useState<HoveredSatellitePayload | null>(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      setPos({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  useEffect(() => {
    const showId = window.setTimeout(() => {
      if (data) {
        setRenderData(data);
        setVisible(true);
      } else {
        setVisible(false);
      }
    }, 0);
    if (data) {
      return () => clearTimeout(showId);
    }

    const clearId = window.setTimeout(() => setRenderData(null), 200);
    return () => {
      clearTimeout(showId);
      if (clearId !== undefined) clearTimeout(clearId);
    };
  }, [data]);

  if (!renderData) return null;

  const change = renderData.change_pct;
  const sizeOffsetX = 18;
  const sizeOffsetY = 18;
  const cardWidth = 240;
  const cardHeight = 110;

  let left = pos.x + sizeOffsetX;
  let top = pos.y + sizeOffsetY;
  if (typeof window !== "undefined") {
    if (left + cardWidth > window.innerWidth) left = pos.x - sizeOffsetX - cardWidth;
    if (top + cardHeight > window.innerHeight) top = pos.y - sizeOffsetY - cardHeight;
  }

  return (
    <div
      className="pointer-events-none fixed z-50 transition-opacity duration-150 ease-out"
      style={{
        left,
        top,
        opacity: visible ? 1 : 0,
        width: cardWidth,
      }}
    >
      <div
        className="rounded-xl px-4 py-3 ring-1 ring-white/15"
        style={{
          backdropFilter: "blur(20px) saturate(180%)",
          background: "rgba(8, 10, 20, 0.55)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.05)",
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <span
            className="text-sm font-semibold text-white truncate"
            style={{ letterSpacing: "0.05em" }}
          >
            {renderData.label}
          </span>
          <span
            className="text-base font-mono font-semibold tabular-nums whitespace-nowrap"
            style={{ color: changeColor(change), letterSpacing: "0.02em" }}
          >
            {formatChange(change)}
          </span>
        </div>

        <div className="my-2 h-px bg-white/10" />

        <div className="flex items-center gap-2 mb-1.5">
          <span
            className="inline-block w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: renderData.themeColor }}
          />
          <span
            className="text-[10px] uppercase text-white/50 font-mono"
            style={{ letterSpacing: "0.2em" }}
          >
            {renderData.themeLabel}
          </span>
        </div>

        <p
          className="text-[11px] text-white/75 italic"
          style={{ letterSpacing: "0.05em" }}
        >
          * {getAICommentary(change)}
        </p>
      </div>
    </div>
  );
}
