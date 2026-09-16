"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { RankingTable } from "@/components/research-evidence/ranking-table";
import { EvidenceClientError, fetchResearchEvidence } from "@/lib/research-evidence/client";
import {
  beginEvidenceRequest,
  cancelEvidenceRequest,
  initialEvidenceRequestState,
  initialRequestLifecycle,
  reduceEvidenceRequest,
  type EvidenceRequestLifecycle,
} from "@/lib/research-evidence/request-machine";
import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";
import { buildHomeSectionHref } from "@/lib/research-dashboard/navigation";
import { getFullRankingCopy, getHomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage";
import {
  mergeFullRankingScrollState,
  resolveFullRankingScrollTarget,
} from "@/lib/research-dashboard/ranking-scroll-memory";

const fullRankingDocumentKey = String(globalThis.performance.timeOrigin);

export function FullRankingClient({ theme, date, locale }: { theme: string; date?: string; locale: HomepageLocale }) {
  const copy = getFullRankingCopy(locale);
  const homepageCopy = getHomepageCopy(locale);
  const [state, dispatch] = useReducer(reduceEvidenceRequest, initialEvidenceRequestState);
  const sequence = useRef(0);
  const lifecycle = useRef<EvidenceRequestLifecycle>(initialRequestLifecycle);

  const load = useCallback(() => {
    const requestId = ++sequence.current;
    const controller = new AbortController();
    lifecycle.current = beginEvidenceRequest(lifecycle.current, requestId, controller);
    dispatch({ type: "start", requestId });
    void fetchResearchEvidence({ theme, date, signal: controller.signal })
      .then((response) => {
        dispatch(response.state === "data"
          ? { type: "resolveData", requestId, workspace: response.data }
          : { type: "resolveEmpty", requestId, empty: response.empty });
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        const client = error instanceof EvidenceClientError
          ? error
          : new EvidenceClientError(0, {
              code: "CLIENT_ERROR",
              message: "Research evidence request failed",
              retryable: true,
              request_id: "client",
            });
        dispatch({ type: "reject", requestId, status: client.status, error: client.detail });
      });
  }, [date, theme]);

  useEffect(() => {
    load();
    return () => {
      lifecycle.current = cancelEvidenceRequest(lifecycle.current);
    };
  }, [load]);

  const saveScrollPosition = useCallback(() => {
    const route = `${window.location.pathname}${window.location.search}`;
    const nextState = mergeFullRankingScrollState(
      window.history.state,
      route,
      window.scrollY,
      fullRankingDocumentKey,
    );
    window.history.replaceState(nextState, "");
  }, []);

  useLayoutEffect(() => {
    if (state.kind !== "data") return;
    const route = `${window.location.pathname}${window.location.search}`;
    const scrollY = resolveFullRankingScrollTarget(window.history.state, route, fullRankingDocumentKey);
    const frame = window.requestAnimationFrame(() => window.scrollTo(0, scrollY));
    return () => window.cancelAnimationFrame(frame);
  }, [state.kind]);

  if (state.kind === "idle" || state.kind === "loading") {
    return (
      <div data-full-ranking-state="loading" className="mx-auto min-h-screen max-w-[1540px] px-4 py-24 sm:px-6">
        <div role="status" className="min-h-72 animate-pulse border border-slate-200 bg-white p-8 text-sm text-slate-500 motion-reduce:animate-none">
          <h1 className="text-xl font-semibold text-slate-950">{copy.loadingTitle}</h1>
          <p className="mt-2">{copy.loadingDetail}</p>
        </div>
      </div>
    );
  }

  if (state.kind === "empty") {
    return (
      <div data-full-ranking-state="empty" className="mx-auto min-h-screen max-w-[1540px] px-4 py-24 sm:px-6">
        <section className="border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-semibold text-slate-950">{copy.emptyTitle}</h1>
          <p className="mt-2 text-sm text-slate-600">{copy.emptyDetail}</p>
          {state.empty.available_dates.length > 0 && (
            <p className="mt-4 text-xs text-slate-500">{copy.availableDates}: {state.empty.available_dates.join(" · ")}</p>
          )}
        </section>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div data-full-ranking-state="error" className="mx-auto min-h-screen max-w-[1540px] px-4 py-24 sm:px-6">
        <section role="alert" className="border border-rose-200 bg-rose-50 p-8">
          <h1 className="text-xl font-semibold text-rose-950">{copy.errorTitle}</h1>
          <p className="mt-2 text-sm text-rose-800">{copy.errorDetail}</p>
          <p className="mt-3 font-mono text-xs text-rose-700">{copy.requestId}: {state.error.request_id}</p>
          {state.canRetry && (
            <button type="button" onClick={load} className="mt-5 min-h-11 bg-slate-950 px-4 text-sm font-semibold text-white outline-offset-4 focus-visible:outline-2">
              {copy.retry}
            </button>
          )}
        </section>
      </div>
    );
  }

  const view = projectEvidenceOverview(state.workspace, theme, locale);
  const backHref = buildHomeSectionHref({ theme, date: view.summary.researchDate, lang: locale, section: "evidence-overview" });

  return (
    <div data-full-ranking-state="data" className="mx-auto min-h-screen max-w-[1540px] px-4 py-20 sm:px-6 lg:py-24">
      <Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 outline-offset-4 hover:text-slate-950 focus-visible:outline-2">
        {copy.back}
      </Link>
      <header className="mb-8 mt-8 border-b border-slate-200 pb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{copy.kicker}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{copy.heading}</h1>
        <p className="mt-4 max-w-3xl text-sm leading-6 text-slate-600">
          {copy.introBefore} {view.summary.researchDate}{copy.introAfter}
        </p>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-slate-500">
          <span>{copy.theme}: {theme}</span>
          <span>{copy.researchDate}: {view.summary.researchDate}</span>
        </div>
      </header>
      <RankingTable
        items={view.items}
        total={view.total}
        theme={theme}
        date={view.summary.researchDate}
        heading={copy.rankingHeading}
        copy={homepageCopy.ranking}
        onNavigate={saveScrollPosition}
      />
    </div>
  );
}
