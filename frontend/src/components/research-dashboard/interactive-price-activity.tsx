"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type {
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  SeriesMarker,
  Time,
} from "lightweight-charts";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";
import {
  createWorkspaceEntranceCoordinator,
  type WorkspaceOpeningSnapshot,
} from "@/lib/research-dashboard/workspace-presentation";
import { formatWorkspaceAmount } from "@/lib/research-dashboard/stock-presentation";
import {
  resolvePriceRevealFrame,
  type ExactPricePoint,
  type PriceMarketStructure,
  type PriceRevealFrame,
} from "@/lib/research-evidence/price-presentation";
import {
  projectChartChronology,
  projectInspectionChartState,
  reconcileInspectionPreviewContext,
  resolveContextualCrosshairPreview,
  resolveInspectionChartDate,
  resolveInspectionChartKeyDecision,
  resolveInspectionPreviewForContext,
} from "@/lib/research-dashboard/inspection";
import {
  resolveWorkspaceAnalysisChartRange,
  WORKSPACE_ANALYSIS_CHART_EVENT,
  type WorkspaceAnalysisChartLink,
} from "@/lib/research-dashboard/stock-presentation";

type AvailablePriceView = Extract<PriceMarketStructure, { state: "available" }>;

const PRICE_CHART_HEALTH_TIMEOUT_MS = 8000;

function candleCover(frame: PriceRevealFrame): string {
  return `inset(0 0 0 ${frame.candleCoverLeftPercent}%)`;
}

function activityCover(frame: PriceRevealFrame): string {
  return `inset(0 0 ${frame.activityCoverBottomPercent}% 0)`;
}

function pointDate(time: Time | undefined): string | null {
  if (typeof time === "string") return time;
  if (time && typeof time === "object" && "year" in time) {
    return `${time.year}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}`;
  }
  return null;
}

function PriceReadout({ point, mode, locale }: { point: ExactPricePoint; mode: "latest" | "selected" | "preview"; locale: WorkspaceLocale }) {
  const copy = getWorkspaceCopy(locale).priceActivity;
  const dateLabel = mode === "preview" ? copy.previewDate : mode === "selected" ? copy.selectedDate : copy.latestDate;
  return (
    <div id="price-activity-readout" data-chart-chrome className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-cyan-100/15 px-1 pb-2 text-[0.6875rem] text-slate-300" aria-live="polite">
      <span className="font-semibold text-slate-100">{dateLabel} · <span className="font-mono">{point.date}</span></span>
      <span>{copy.open} <b className="font-mono font-medium text-slate-100">{point.open.toFixed(2)}</b></span>
      <span>{copy.high} <b className="font-mono font-medium text-slate-100">{point.high.toFixed(2)}</b></span>
      <span>{copy.low} <b className="font-mono font-medium text-slate-100">{point.low.toFixed(2)}</b></span>
      <span>{copy.close} <b className="font-mono font-medium text-slate-100">{point.close.toFixed(2)}</b></span>
      <span>{copy.volume} <b className="font-mono font-medium text-slate-100">{point.volume?.toLocaleString() ?? copy.unavailable}</b></span>
      <span>{point.changePct === null ? copy.changeUnavailable : `${point.changePct.toFixed(2)}% ${copy.change}`}</span>
      <span>{point.turnover === null ? copy.unavailable : `${point.turnover.toFixed(2)}% ${copy.turnover}`}</span>
      <span>{point.amount === null ? copy.amountUnavailable : formatWorkspaceAmount(point.amount, locale)}</span>
    </div>
  );
}

export function InteractivePriceActivity({
  view,
  selectedDate,
  onPinDate,
  onReturnLatest,
  locale,
}: {
  view: AvailablePriceView;
  selectedDate: string;
  onPinDate: (date: string) => void;
  onReturnLatest?: () => void;
  locale: WorkspaceLocale;
}) {
  const copy = getWorkspaceCopy(locale).priceActivity;
  const container = useRef<HTMLDivElement | null>(null);
  const revealHost = useRef<HTMLDivElement | null>(null);
  const candleRevealMask = useRef<HTMLDivElement | null>(null);
  const activityRevealMask = useRef<HTMLDivElement | null>(null);
  const chartApi = useRef<IChartApi | null>(null);
  const candleApi = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markerApi = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const reducedMotion = useReducedMotion();
  const chronological = useMemo(
    () => projectChartChronology(view.points),
    [view.points],
  );
  const [previewState, setPreviewState] = useState<{
    contextDate: string;
    previewDate: string | null;
    contextPoints: readonly ExactPricePoint[];
  }>(() => ({ contextDate: selectedDate, previewDate: null, contextPoints: chronological }));
  const contextualPreviewState = reconcileInspectionPreviewContext(previewState, selectedDate);
  const currentPreviewState = contextualPreviewState === previewState && previewState.contextPoints === chronological
    ? previewState
    : { contextDate: selectedDate, previewDate: null, contextPoints: chronological };
  if (currentPreviewState !== previewState) setPreviewState(currentPreviewState);
  const previewDate = resolveInspectionPreviewForContext(currentPreviewState, selectedDate);
  // One event-time owner for hover, touch/click and keyboard; rendering is a
  // projection, not the source for the next input in a burst before React commits.
  type PreviewOwner = "none" | "pointer" | "keyboard" | "pin";
  const inspectionOwner = useRef<{
    contextDate: string;
    points: readonly ExactPricePoint[];
    previewDate: string | null;
    source: PreviewOwner;
  }>({ contextDate: selectedDate, points: chronological, previewDate: null, source: "none" });
  const readInspection = useCallback(() => {
    const current = inspectionOwner.current;
    if (current.contextDate !== selectedDate || current.points !== chronological) {
      inspectionOwner.current = { contextDate: selectedDate, points: chronological, previewDate: null, source: "none" };
    }
    return inspectionOwner.current;
  }, [chronological, selectedDate]);
  const previewInspection = useCallback((date: string | null, source: PreviewOwner) => {
    if (date !== null && !chronological.some((point) => point.date === date)) return false;
    inspectionOwner.current = { contextDate: selectedDate, points: chronological, previewDate: date, source };
    setPreviewState((current) => current.contextDate === selectedDate && current.previewDate === date && current.contextPoints === chronological
      ? current
      : { contextDate: selectedDate, previewDate: date, contextPoints: chronological });
    return true;
  }, [chronological, selectedDate]);
  const chartState = useMemo(
    () => projectInspectionChartState(chronological, selectedDate, previewDate, copy.pinnedInspectionDate),
    [chronological, copy.pinnedInspectionDate, previewDate, selectedDate],
  );
  const activePoint = chartState.activePoint ?? chronological[0];
  const pinnedMarker = useMemo(
    () => onReturnLatest
      ? projectInspectionChartState(chronological, selectedDate, null, copy.pinnedInspectionDate).pinnedMarker
      : null,
    [chronological, copy.pinnedInspectionDate, onReturnLatest, selectedDate],
  );
  const latestPinnedMarker = useRef<typeof pinnedMarker>(null);
  const latestActivePoint = useRef<ExactPricePoint | null>(null);
  const pointerPreviewIntent = useRef({ contextDate: selectedDate, active: false });
  const crosshairFrame = useRef<number | null>(null);

  useEffect(() => {
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
  }, [chronological, selectedDate]);

  useEffect(() => {
    const handleAnalysisChartLink = (event: Event) => {
      const detail = (event as CustomEvent<{
        active: boolean;
        chartLink: WorkspaceAnalysisChartLink;
      }>).detail;
      const chart = chartApi.current;
      if (!chart || !detail) return;
      const range = resolveWorkspaceAnalysisChartRange(
        chronological.map((point) => point.date),
        detail.chartLink,
      );
      if (!range) return;
      if (detail.active) {
        chart.timeScale().setVisibleRange({ from: range.from as Time, to: range.to as Time });
        revealHost.current?.setAttribute("data-ai-chart-highlight", `${range.from}:${range.to}`);
      } else {
        chart.timeScale().fitContent();
        revealHost.current?.removeAttribute("data-ai-chart-highlight");
      }
    };
    window.addEventListener(WORKSPACE_ANALYSIS_CHART_EVENT, handleAnalysisChartLink);
    return () => window.removeEventListener(WORKSPACE_ANALYSIS_CHART_EVENT, handleAnalysisChartLink);
  }, [chronological]);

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

  // Imperative subscriptions read the current inspection context without making
  // inspect-only navigation tear down/recreate the chart or reset its range.
  const previewCrosshair = useEffectEvent((time: Time | undefined) => {
    const nextPreview = resolveContextualCrosshairPreview(pointDate(time), pointerPreviewIntent.current);
    if (nextPreview !== null) previewInspection(nextPreview.previewDate, "pointer");
  });
  const pinChartPoint = useEffectEvent((time: Time | undefined) => {
    const date = pointDate(time);
    if (date && previewInspection(date, "pin")) {
      pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
      onPinDate(date);
    }
  });

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let disposed = false;
    let chartFailed = false;
    let chartHealthTimer: number | null = null;
    let cleanup = () => {};
    const revealElement = revealHost.current;
    const candleMask = candleRevealMask.current;
    const activityMask = activityRevealMask.current;
    const entranceRoot = revealElement?.closest<HTMLElement>("[data-workspace-entrance]") ?? null;
    const coordinator = entranceRoot ? createWorkspaceEntranceCoordinator(entranceRoot) : null;
    const applySnapshot = (snapshot: WorkspaceOpeningSnapshot) => {
      if (revealElement) {
        revealElement.dataset.priceRevealState = snapshot.phase === "stable" ? "final" : snapshot.phase;
        revealElement.dataset.priceRevealProgress = String(snapshot.progress);
      }
      if (candleMask) candleMask.style.clipPath = candleCover(resolvePriceRevealFrame(snapshot.klineProgress, false));
      if (activityMask) activityMask.style.clipPath = activityCover(resolvePriceRevealFrame(snapshot.volumeProgress, false));
    };
    const unsubscribeCoordinator = coordinator?.subscribe(applySnapshot) ?? (() => {});
    if (!coordinator) {
      applySnapshot({
        phase: "stable",
        progress: 1,
        klineProgress: 1,
        volumeProgress: 1,
        chartSemanticState: "ready",
        dockPhase: "stable",
        dockVisibility: "visible",
        reason: null,
      });
    }
    if (revealElement) revealElement.dataset.priceChartLoadState = "loading";
    const showChartFallback = () => {
      if (disposed || chartFailed) return;
      chartFailed = true;
      if (chartHealthTimer !== null) {
        window.clearTimeout(chartHealthTimer);
        chartHealthTimer = null;
      }
      if (revealElement) revealElement.dataset.priceChartLoadState = "error";
      host.replaceChildren();
      const fallback = document.createElement("p");
      fallback.dataset.priceChartFallback = "true";
      fallback.className = "flex h-full items-center justify-center px-6 text-center text-sm text-slate-300";
      fallback.textContent = `${copy.chartAria} · ${copy.unavailable}.`;
      host.append(fallback);
      coordinator?.resolveChartError();
    };
    chartHealthTimer = window.setTimeout(showChartFallback, PRICE_CHART_HEALTH_TIMEOUT_MS);
    void import("lightweight-charts").then(({ CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, createChart, createSeriesMarkers }) => {
      if (disposed || chartFailed) return;
      const chart = createChart(host, {
        autoSize: true,
        height: 480,
        layout: { background: { type: ColorType.Solid, color: "#07111f" }, textColor: "#94a3b8" },
        grid: { vertLines: { color: "rgba(148,163,184,.10)" }, horzLines: { color: "rgba(148,163,184,.10)" } },
        crosshair: { mode: CrosshairMode.Normal },
        handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
        handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
        kineticScroll: { mouse: !reducedMotion, touch: !reducedMotion },
        timeScale: { borderColor: "rgba(148,163,184,.28)", timeVisible: false, fixLeftEdge: true, fixRightEdge: true },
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
      if (chartHealthTimer !== null) {
        window.clearTimeout(chartHealthTimer);
        chartHealthTimer = null;
      }
      if (revealElement) revealElement.dataset.priceChartLoadState = "ready";
      coordinator?.resolveChart({
        activityAvailable: chronological.some((point) => point.volume !== null),
      });
      const crosshair = (parameter: { time?: Time }) => {
        previewCrosshair(parameter.time);
      };
      const click = (parameter: { time?: Time }) => {
        pinChartPoint(parameter.time);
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
    }).catch(showChartFallback);
    return () => {
      disposed = true;
      if (chartHealthTimer !== null) window.clearTimeout(chartHealthTimer);
      unsubscribeCoordinator();
      cleanup();
    };
  }, [chronological, copy.chartAria, copy.unavailable, onPinDate, reducedMotion]);

  const clearPointerPreview = () => {
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
    // Scrolling can move the chart out from under a stationary pointer. It must
    // not erase a date that a keyboard event (or a tap pin) now owns.
    if (readInspection().source === "pointer") previewInspection(null, "none");
  };

  const settleOpening = () => {
    const entranceRoot = revealHost.current?.closest<HTMLElement>("[data-workspace-entrance]");
    if (entranceRoot) createWorkspaceEntranceCoordinator(entranceRoot).requestInteractionSettle();
  };

  const handleKey = (
    key: string,
    modifiers: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) => {
    const decision = resolveInspectionChartKeyDecision(key, modifiers);
    if (decision === "IGNORE") return false;
    pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
    const currentDate = projectInspectionChartState(
      chronological, selectedDate, readInspection().previewDate,
    ).activePoint?.date ?? selectedDate;
    if (decision === "PIN") {
      if (previewInspection(currentDate, "pin")) onPinDate(currentDate);
      return true;
    }
    if (decision === "CLEAR") {
      previewInspection(null, "none");
      return true;
    }
    const nextDate = resolveInspectionChartDate(chronological, currentDate, key);
    if (nextDate !== null) previewInspection(nextDate, "keyboard");
    // Recognized keys are handled even at an endpoint: native End/Home scrolling
    // would otherwise trigger pointer leave and disrupt the inspection sequence.
    return true;
  };

  return (
    <div className="space-y-3 text-slate-100" data-price-chart>
      <PriceReadout point={activePoint} mode={chartState.previewPoint ? "preview" : onReturnLatest ? "selected" : "latest"} locale={locale} />
      {onReturnLatest && (
        <div data-pinned-inspection-date className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-cyan-200">
          <p>{copy.selectedDate} · <span className="font-mono">{selectedDate}</span></p>
          {onReturnLatest && <button type="button" onClick={onReturnLatest} className="min-h-11 rounded-full border border-cyan-100/25 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">{copy.returnToSnapshot}</button>}
        </div>
      )}
      <div
        ref={revealHost}
        data-price-chart-owner
        data-reduced-motion={reducedMotion ? "true" : "false"}
        data-price-reveal-state={reducedMotion ? "final" : "initial"}
        data-price-reveal-progress={reducedMotion ? "1" : "0"}
        data-price-reveal-record-count={view.points.length}
        tabIndex={0}
        role="application"
        aria-label={`${copy.chartAria}, ${view.points.length} ${copy.persistedDates}. ${copy.pinnedInspectionDate} ${chartState.pinnedPoint?.date ?? copy.unavailableLower}.`}
        aria-describedby="price-activity-readout price-activity-instructions"
        onPointerDownCapture={settleOpening}
        onPointerMoveCapture={() => {
          pointerPreviewIntent.current = { contextDate: selectedDate, active: true };
        }}
        onPointerUp={clearPointerPreview}
        onPointerCancel={clearPointerPreview}
        onPointerLeave={clearPointerPreview}
        onFocus={() => {
          pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
          previewInspection(null, "none");
        }}
        onBlur={() => {
          pointerPreviewIntent.current = { contextDate: selectedDate, active: false };
          previewInspection(null, "none");
        }}
        onMouseLeave={clearPointerPreview}
        onKeyDown={(event) => {
          settleOpening();
          if (handleKey(event.key, event)) event.preventDefault();
        }}
        className="relative h-[clamp(360px,52vw,560px)] min-w-0 overflow-hidden border-y border-cyan-100/20 bg-[#07111f] shadow-[0_24px_70px_rgba(0,0,0,.3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 [&_#tv-attr-logo]:min-h-11 [&_#tv-attr-logo]:min-w-11"
      >
        <div ref={container} className="absolute inset-0" />
        <div
          ref={candleRevealMask}
          data-price-candle-reveal-mask
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 bottom-[22%] z-10 bg-[#07111f]"
          style={{ clipPath: candleCover(resolvePriceRevealFrame(reducedMotion ? 1 : 0, reducedMotion)) }}
        />
        <div
          ref={activityRevealMask}
          data-price-activity-reveal-mask
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[22%] bg-[#07111f]"
          style={{ clipPath: activityCover(resolvePriceRevealFrame(reducedMotion ? 1 : 0, reducedMotion)) }}
        />
      </div>
      <p id="price-activity-instructions" className="text-xs text-slate-400">
        {copy.instructions}
      </p>
      <p className="text-xs font-semibold text-amber-200">{copy.activityDisclaimer}</p>
    </div>
  );
}
