"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectPriceMarketStructure } from "@/lib/research-evidence/price-presentation";
import {
  projectInspectionSnapshot,
  resolveInspectionDate,
  withInspectionDate,
  withoutInspectionDate,
} from "@/lib/research-dashboard/inspection";

function localHref(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function useLinkedInspection(workspace: EvidenceWorkspace) {
  const pathname = usePathname();
  const search = useSearchParams();
  const requestedInspect = search.get("inspect");
  const priceProjection = useMemo(
    () => projectPriceMarketStructure(workspace.selected_company.timeline),
    [workspace.selected_company.timeline],
  );
  const priceDates = useMemo(
    () => priceProjection.state === "available"
      ? priceProjection.points.map((point) => point.date)
      : [],
    [priceProjection],
  );
  const inspectDate = resolveInspectionDate(
    workspace.research_date,
    requestedInspect,
    priceDates,
  );
  const snapshot = useMemo(
    () => projectInspectionSnapshot(workspace, priceProjection, inspectDate),
    [inspectDate, priceProjection, workspace],
  );
  const focusFrame = useRef<number | null>(null);

  useEffect(() => {
    if (requestedInspect === null || requestedInspect === workspace.research_date || inspectDate !== null) return;
    window.history.replaceState(null, "", withoutInspectionDate(localHref()));
  }, [inspectDate, pathname, requestedInspect, workspace.research_date]);

  useEffect(() => () => {
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
  }, []);

  const pin = useCallback((date: string) => {
    if (!priceDates.includes(date)) return;
    const next = date === workspace.research_date
      ? withoutInspectionDate(localHref())
      : withInspectionDate(localHref(), date);
    window.history.pushState(null, "", next);
  }, [priceDates, workspace.research_date]);

  const returnToSnapshot = useCallback(() => {
    window.history.pushState(null, "", withoutInspectionDate(localHref()));
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => {
      focusFrame.current = null;
      document.querySelector<HTMLElement>("[data-price-chart-owner]")?.focus();
    });
  }, []);

  return {
    priceProjection,
    snapshot,
    pin,
    returnToSnapshot,
  };
}
