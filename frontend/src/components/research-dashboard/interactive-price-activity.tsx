"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  SeriesMarker,
  Time,
} from "lightweight-charts";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import type { ExactPricePoint, PriceMarketStructure } from "@/lib/research-evidence/price-presentation";
import {
  projectChartChronology,
  projectInspectionChartState,
  reconcileInspectionPreviewContext,
  resolveContextualCrosshairPreview,
  resolveInspectionChartDate,
  resolveInspectionChartKeyDecision,
  resolveInspectionPreviewForContext,
} from "@/lib/research-dashboard/inspection";

type AvailablePriceView = Extract<PriceMarketStructure, { state: "available" }>;

function pointDate(time: Time | undefined): string | null {
  if (typeof time === "string") return time;
  if (time && typeof time === "object" && "year" in time) {
    return `${time.year}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}`;
  }
  return null;
}

function PriceReadout({ point, selected }: { point: ExactPricePoint; selected: boolean }) {
  return (
    <div id="price-activity-readout" className="grid gap-px bg-slate-200 sm:grid-cols-4" aria-live="polite">
      <div className="bg-white p-3 sm:col-span-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{selected ? "Selected date" : "Preview date"}</p>
        <p className="mt-1 font-mono text-lg font-semibold">{point.date}</p>
        <p className="mt-1 text-xs text-slate-600">Open {point.open.toFixed(2)} · High {point.high.toFixed(2)} · Low {point.low.toFixed(2)} · Close {point.close.toFixed(2)}</p>
      </div>
      <div className="bg-white p-3">
        <p className="text-[10px] uppercase tracking-wider text-slate-500">Observed activity</p>
        <p className="mt-1 font-mono text-sm font-semibold">{point.volume?.toLocaleString() ?? "Unavailable"} volume</p>
        <p className="mt-1 text-xs text-slate-600">{point.changePct === null ? "Change unavailable" : `${point.changePct.toFixed(2)}% change`}</p>
      </div>
      <div className="bg-white p-3">
        <p className="text-[10px] uppercase tracking-wider text-slate-500">Secondary activity</p>
        <p className="mt-1 font-mono text-sm font-semibold">{point.turnover === null ? "Unavailable" : `${point.turnover.toFixed(2)}% turnover`}</p>
        <p className="mt-1 text-xs text-slate-600">{point.amount === null ? "Amount unavailable" : `${point.amount.toLocaleString()} CNY amount`}</p>
      </div>
    </div>
  );
}

export function InteractivePriceActivity({
  view,
  selectedDate,
  onPinDate,
}: {
  view: AvailablePriceView;
  selectedDate: string;
  onPinDate: (date: string) => void;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const chartApi = useRef<IChartApi | null>(null);
  const candleApi = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markerApi = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const reducedMotion = useReducedMotion();
  const [previewState, setPreviewState] = useState<{
    contextDate: string;
    previewDate: string | null;
  }>(() => ({ contextDate: selectedDate, previewDate: null }));
  const currentPreviewState = reconcileInspectionPreviewContext(previewState, selectedDate);
  if (currentPreviewState !== previewState) setPreviewState(currentPreviewState);
  const previewDate = resolveInspectionPreviewForContext(currentPreviewState, selectedDate);
  const chronological = useMemo(
    () => projectChartChronology(view.points),
    [view.points],
  );
  const chartState = useMemo(
    () => projectInspectionChartState(chronological, selectedDate, previewDate),
    [chronological, previewDate, selectedDate],
  );
  const activePoint = chartState.activePoint ?? chronological[0];
  const pinnedMarker = useMemo(
    () => projectInspectionChartState(chronological, selectedDate, null).pinnedMarker,
    [chronological, selectedDate],
  );
  const latestPinnedMarker = useRef<typeof pinnedMarker>(null);
  const latestActivePoint = useRef<ExactPricePoint | null>(null);
  const pointerPreviewIntent = useRef({ contextDate: selectedDate, active: false });
  const crosshairFrame = useRef<number | null>(null);

  useEffect(() => {
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
  }, [selectedDate]);

  useEffect(() => {
    latestPinnedMarker.current = pinnedMarker;
    markerApi.current?.setMarkers(pinnedMarker ? [{
      ...pinnedMarker,
      time: pinnedMarker.time as Time,
    } satisfies SeriesMarker<Time>] : []);
  }, [pinnedMarker]);

  useEffect(() => {
    latestActivePoint.current = chartState.activePoint;
    const point = chartState.activePoint;
    if (!point || !chartApi.current || !candleApi.current) return;
    if (crosshairFrame.current !== null) {
      cancelAnimationFrame(crosshairFrame.current);
      crosshairFrame.current = null;
    }
    chartApi.current.setCrosshairPosition(point.close, point.date as Time, candleApi.current);
  }, [chartState.activePoint]);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};
    void import("lightweight-charts").then(({ CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, createChart, createSeriesMarkers }) => {
      if (disposed) return;
      const chart = createChart(host, {
        autoSize: true,
        height: 480,
        layout: { background: { type: ColorType.Solid, color: "#f8fafc" }, textColor: "#334155" },
        grid: { vertLines: { color: "#e2e8f0" }, horzLines: { color: "#e2e8f0" } },
        crosshair: { mode: CrosshairMode.Normal },
        handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
        kineticScroll: { mouse: !reducedMotion, touch: !reducedMotion },
        timeScale: { borderColor: "#cbd5e1", timeVisible: false, fixLeftEdge: true, fixRightEdge: true },
      });
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: "#0e7490", downColor: "#b45309", borderVisible: false,
        wickUpColor: "#0e7490", wickDownColor: "#b45309",
      });
      const volume = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" }, priceScaleId: "volume",
      });
      candles.setData(chronological.map((point) => ({
        time: point.date, open: point.open, high: point.high, low: point.low, close: point.close,
      })));
      volume.setData(chronological.flatMap((point) => point.volume === null ? [] : [{
        time: point.date,
        value: point.volume,
        color: point.close >= point.open ? "rgba(14,116,144,.38)" : "rgba(180,83,9,.32)",
      }]));
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
      const initialMarker = latestPinnedMarker.current;
      const markers = createSeriesMarkers(candles, initialMarker ? [{
        ...initialMarker,
        time: initialMarker.time as Time,
      }] : []);
      chart.timeScale().fitContent();
      const crosshair = (parameter: { time?: Time }) => {
        const nextPreview = resolveContextualCrosshairPreview(
          pointDate(parameter.time),
          pointerPreviewIntent.current,
        );
        if (nextPreview !== null) setPreviewState(nextPreview);
      };
      const click = (parameter: { time?: Time }) => {
        const date = pointDate(parameter.time);
        if (date) {
          pointerPreviewIntent.current = { contextDate: date, active: false };
          onPinDate(date);
          setPreviewState({ contextDate: date, previewDate: null });
        }
      };
      chart.subscribeCrosshairMove(crosshair);
      chart.subscribeClick(click);
      chartApi.current = chart;
      candleApi.current = candles;
      markerApi.current = markers;
      crosshairFrame.current = requestAnimationFrame(() => {
        crosshairFrame.current = requestAnimationFrame(() => {
          crosshairFrame.current = null;
          const initialActivePoint = latestActivePoint.current;
          if (!initialActivePoint || chartApi.current !== chart || candleApi.current !== candles) return;
          chart.setCrosshairPosition(
            initialActivePoint.close,
            initialActivePoint.date as Time,
            candles,
          );
        });
      });
      cleanup = () => {
        if (crosshairFrame.current !== null) {
          cancelAnimationFrame(crosshairFrame.current);
          crosshairFrame.current = null;
        }
        chart.unsubscribeCrosshairMove(crosshair);
        chart.unsubscribeClick(click);
        markers.detach();
        chart.remove();
        chartApi.current = null;
        candleApi.current = null;
        markerApi.current = null;
      };
    });
    return () => { disposed = true; cleanup(); };
  }, [chronological, onPinDate, reducedMotion]);

  const clearPointerPreview = () => {
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
    setPreviewState({ contextDate: selectedDate, previewDate: null });
  };

  const handleKey = (
    key: string,
    modifiers: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) => {
    const decision = resolveInspectionChartKeyDecision(key, modifiers);
    if (decision === "IGNORE") return false;
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
    if (decision === "PIN") {
      const date = chartState.activePoint?.date ?? selectedDate;
      onPinDate(date);
      setPreviewState({ contextDate: date, previewDate: null });
      return true;
    }
    if (decision === "CLEAR") {
      setPreviewState({ contextDate: selectedDate, previewDate: null });
      return true;
    }
    const currentDate = chartState.activePoint?.date ?? selectedDate;
    const nextDate = resolveInspectionChartDate(chronological, currentDate, key);
    if (nextDate === null || nextDate === currentDate) return false;
    setPreviewState({ contextDate: selectedDate, previewDate: nextDate });
    return true;
  };

  return (
    <div className="space-y-3" data-price-chart>
      <PriceReadout point={activePoint} selected={chartState.previewPoint === null} />
      <p data-pinned-inspection-date className="flex flex-wrap items-center gap-x-2 text-xs text-slate-700">
        <span className="font-semibold text-cyan-800">Pinned inspection date</span>
        <span className="font-mono">{chartState.pinnedPoint?.date ?? "No persisted date pinned"}</span>
        {chartState.previewPoint && chartState.previewPoint.date !== chartState.pinnedPoint?.date && (
          <span>Previewing {chartState.previewPoint.date}; the pinned marker remains on {chartState.pinnedPoint?.date}.</span>
        )}
      </p>
      <div
        ref={container}
        data-price-chart-owner
        data-reduced-motion={reducedMotion ? "true" : "false"}
        tabIndex={0}
        role="application"
        aria-label={`Interactive price and trading activity chart, ${view.points.length} persisted dates. Pinned inspection date ${chartState.pinnedPoint?.date ?? "unavailable"}.`}
        aria-describedby="price-activity-readout price-activity-instructions"
        onPointerMoveCapture={() => {
          pointerPreviewIntent.current = { contextDate: selectedDate, active: true };
        }}
        onPointerUp={clearPointerPreview}
        onPointerCancel={clearPointerPreview}
        onPointerLeave={clearPointerPreview}
        onFocus={() => {
          pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
          setPreviewState({ contextDate: selectedDate, previewDate: selectedDate });
        }}
        onBlur={clearPointerPreview}
        onMouseLeave={clearPointerPreview}
        onKeyDown={(event) => {
          if (handleKey(event.key, event)) event.preventDefault();
        }}
        className="h-[480px] min-w-0 border-y border-slate-300 bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 [&_#tv-attr-logo]:min-h-11 [&_#tv-attr-logo]:min-w-11"
      />
      <p id="price-activity-instructions" className="text-xs text-slate-600">
        Arrow keys inspect real dates; Home and End move to the first and latest record; Enter or Space pins the focused date.
      </p>
      <p className="text-xs font-semibold text-amber-900">Trading Activity, not capital flow. Amount and turnover are observed activity fields only.</p>
      <details className="border-t border-slate-200 pt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-2">
          Exact price and activity records
        </summary>
        <div
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          tabIndex={0}
          aria-label="Scrollable exact price and activity records"
        >
          <table className="w-full min-w-[900px] text-left text-xs">
            <caption className="py-2 text-left">All {view.points.length} validated records in backend order; no dates or values are filled.</caption>
            <thead><tr><th>Date</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>Amount</th><th>Change</th><th>Turnover</th><th>Sources</th></tr></thead>
            <tbody>{view.points.map((point) => (
              <tr key={point.date} className="border-t border-slate-200 font-mono">
                <td className="py-2">{point.date}</td><td>{point.open}</td><td>{point.high}</td><td>{point.low}</td><td>{point.close}</td><td>{point.volume ?? "Unavailable"}</td><td>{point.amount ?? "Unavailable"}</td><td>{point.changePct ?? "Unavailable"}</td><td>{point.turnover ?? "Unavailable"}</td><td>{point.sourceRefs.join(" · ") || "None persisted"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
