"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import styles from "./theme-strength-chart.module.css";

export type ThemeStrengthPoint = Readonly<{ time: string; value: number }>;

function exactTime(value: unknown) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "year" in value && "month" in value && "day" in value) {
    const date = value as { year: number; month: number; day: number };
    return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  }
  return "";
}

export function ThemeStrengthChart({
  series,
  locale,
  label,
  active = true,
  revealDurationMs = 850,
  onPointChange,
}: {
  series: readonly ThemeStrengthPoint[];
  locale: "zh" | "en";
  label: string;
  active?: boolean;
  revealDurationMs?: number;
  onPointChange?: (point: ThemeStrengthPoint) => void;
}) {
  const reducedMotion = useReducedMotion();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const startedRef = useRef(false);
  const inspectedRef = useRef(Math.max(0, series.length - 1));
  const [inspected, setInspected] = useState<ThemeStrengthPoint | null>(() => series.at(-1) ?? null);

  useEffect(() => {
    const host = hostRef.current;
    const tooltip = tooltipRef.current;
    if (!host || !tooltip || series.length === 0) return;
    inspectedRef.current = series.length - 1;
    setInspected(series.at(-1)!);
    onPointChange?.(series.at(-1)!);
    let disposed = false;
    let cleanup = () => {};

    void import("lightweight-charts").then(({ ColorType, CrosshairMode, LineSeries, createChart, createSeriesMarkers }) => {
      if (disposed) return;
      const chart = createChart(host, {
        width: host.clientWidth,
        height: host.clientHeight,
        layout: {
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: "rgba(210, 225, 238, 0.68)",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          fontSize: 11,
          attributionLogo: false,
        },
        localization: { locale: locale === "zh" ? "zh-CN" : "en-US", timeFormatter: exactTime },
        grid: {
          vertLines: { color: "rgba(116, 148, 171, 0.08)" },
          horzLines: { color: "rgba(116, 148, 171, 0.11)" },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { visible: true, color: "rgba(122, 236, 228, 0.68)", width: 1, labelVisible: true },
          horzLine: { visible: false, labelVisible: false },
        },
        timeScale: { visible: true, borderColor: "rgba(148, 179, 199, 0.18)", fixLeftEdge: true, fixRightEdge: true, tickMarkFormatter: exactTime },
        rightPriceScale: { visible: true, borderColor: "rgba(148, 179, 199, 0.18)", scaleMargins: { top: 0.16, bottom: 0.14 } },
        leftPriceScale: { visible: false },
        handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { axisPressedMouseMove: false, mouseWheel: false, pinch: false },
        kineticScroll: { mouse: false, touch: false },
      });
      const line = chart.addSeries(LineSeries, {
        color: "#2ee6d6",
        lineWidth: 2,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 4,
        crosshairMarkerBorderColor: "#d9fffb",
        crosshairMarkerBackgroundColor: "#2ee6d6",
        priceLineVisible: false,
        lastValueVisible: true,
      });
      line.setData([...series]);
      const latest = series.at(-1)!;
      const markers = createSeriesMarkers(line, [{ time: latest.time, position: "inBar", color: "#d9fffb", shape: "circle" }]);
      chart.timeScale().fitContent();

      const showPoint = (point: ThemeStrengthPoint, x?: number, y?: number) => {
        const index = series.findIndex((candidate) => candidate.time === point.time);
        inspectedRef.current = index < 0 ? series.length - 1 : index;
        setInspected(point);
        onPointChange?.(point);
        tooltip.hidden = false;
        tooltip.innerHTML = `<span>${point.time}</span><strong>${point.value.toFixed(2)}</strong>`;
        const left = Math.min(Math.max((x ?? host.clientWidth - 150) + 12, 8), Math.max(8, host.clientWidth - 142));
        const top = Math.min(Math.max((y ?? 24) - 34, 8), Math.max(8, host.clientHeight - 62));
        tooltip.style.transform = `translate(${left}px, ${top}px)`;
      };
      const restoreLatest = () => {
        setInspected(latest);
        inspectedRef.current = series.length - 1;
        onPointChange?.(latest);
        tooltip.hidden = true;
        chart.clearCrosshairPosition();
      };
      const updateTooltip = (parameter: Parameters<Parameters<typeof chart.subscribeCrosshairMove>[0]>[0]) => {
        const datum = parameter.seriesData.get(line) as { value?: number } | undefined;
        const time = exactTime(parameter.time);
        if (!parameter.point || !time || datum?.value === undefined) return restoreLatest();
        showPoint({ time, value: datum.value }, parameter.point.x, parameter.point.y);
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? 0
          : event.key === "End" ? series.length - 1
            : Math.min(series.length - 1, Math.max(0, inspectedRef.current + (event.key === "ArrowLeft" ? -1 : 1)));
        const point = series[next]!;
        inspectedRef.current = next;
        setInspected(point);
        onPointChange?.(point);
        chart.setCrosshairPosition(point.value, point.time, line);
        showPoint(point);
      };
      chart.subscribeCrosshairMove(updateTooltip);
      host.addEventListener("mouseleave", restoreLatest);
      host.addEventListener("blur", restoreLatest);
      host.addEventListener("keydown", handleKeyDown);

      const resizeObserver = new ResizeObserver(() => {
        chart.applyOptions({ width: host.clientWidth, height: host.clientHeight });
        chart.timeScale().fitContent();
      });
      resizeObserver.observe(host);

      cleanup = () => {
        chart.unsubscribeCrosshairMove(updateTooltip);
        host.removeEventListener("mouseleave", restoreLatest);
        host.removeEventListener("blur", restoreLatest);
        host.removeEventListener("keydown", handleKeyDown);
        resizeObserver.disconnect();
        markers.detach();
        chart.remove();
      };
    });
    return () => { disposed = true; cleanup(); };
  }, [locale, onPointChange, series]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !active || startedRef.current) return;
    startedRef.current = true;
    if (reducedMotion) {
      host.style.clipPath = "none";
      host.style.opacity = "1";
      return;
    }
    const animation = host.animate([
      { clipPath: "inset(0 100% 0 0)", opacity: 0.72 },
      { clipPath: "inset(0 0 0 0)", opacity: 1 },
    ], { duration: revealDurationMs, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    return () => animation.cancel();
  }, [active, reducedMotion, revealDurationMs]);

  const current = inspected && series.some((point) => point.time === inspected.time && point.value === inspected.value)
    ? inspected
    : series.at(-1);
  return (
    <figure className={styles.figure} aria-label={label} data-theme-strength-chart-owner data-reduced-motion={reducedMotion ? "true" : "false"}>
      <div ref={hostRef} className={styles.chart} tabIndex={0} role="application" aria-label={label} />
      <div ref={tooltipRef} className={styles.tooltip} data-theme-tooltip role="status" aria-live="polite" hidden />
      <figcaption className={styles.caption}>
        <span>{series[0]?.time}</span>
        <span data-theme-strength-point-date>{current?.time}</span>
        <span data-theme-strength-point-value>{current?.value.toFixed(2)}</span>
      </figcaption>
    </figure>
  );
}
