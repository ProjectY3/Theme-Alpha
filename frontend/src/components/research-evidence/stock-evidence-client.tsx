"use client";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { buildHomeSectionHref } from "@/lib/research-dashboard/navigation";
import { EvidenceClientError, fetchResearchEvidence } from "@/lib/research-evidence/client";
import { beginEvidenceRequest, cancelEvidenceRequest, focusTargetForState, initialEvidenceRequestState, initialRequestLifecycle, reduceEvidenceRequest, shouldApplyRequestSuccessFocus, type EvidenceRequestLifecycle } from "@/lib/research-evidence/request-machine";
import { STOCK_DETAIL_FOCUS_REQUEST_EVENT, STOCK_DETAIL_TARGET_READY_EVENT, detailFocusDecision, resolveDetailReadyFocus, resolveMountedDetailFocusTarget, scheduleOwnedFocus, shouldApplyMountedDetailFocus } from "@/lib/research-evidence/navigation";
import { StockResearchDashboard } from "@/components/research-dashboard/stock-research-dashboard";
import { resolveProductRouteLocale } from "@/lib/research-dashboard/homepage";
import { RequestStatePanel } from "./request-state-panel";
export function StockEvidenceClient({ code }: {
    code: string;
}) {
    const search = useSearchParams();
    const pathname = usePathname();
    const theme = search.get("theme") ?? "AI";
    const date = search.get("date") ?? undefined;
    const locale = resolveProductRouteLocale(pathname, search.getAll("lang"));
    const [state, dispatch] = useReducer(reduceEvidenceRequest, initialEvidenceRequestState);
    const sequence = useRef(0);
    const lifecycle = useRef<EvidenceRequestLifecycle>(initialRequestLifecycle);
    const focusFrame = useRef<number | null>(null);
    const load = useCallback(() => {
        const requestId = ++sequence.current;
        const controller = new AbortController();
        lifecycle.current = beginEvidenceRequest(lifecycle.current, requestId, controller);
        dispatch({ type: "start", requestId });
        void fetchResearchEvidence({ theme, date, code, signal: controller.signal }).then((response) => dispatch(response.state === "data" ? { type: "resolveData", requestId, workspace: response.data } : { type: "resolveEmpty", requestId, empty: response.empty })).catch((error) => {
            if (error instanceof DOMException && error.name === "AbortError")
                return;
            const client = error instanceof EvidenceClientError ? error : new EvidenceClientError(0, { code: "CLIENT_ERROR", message: "Research evidence request failed", retryable: true, request_id: "client" });
            dispatch({ type: "reject", requestId, status: client.status, error: client.detail });
        });
    }, [code, date, theme]);
    useEffect(() => { load(); return () => { lifecycle.current = cancelEvidenceRequest(lifecycle.current); if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current); }; }, [load]);
    useEffect(() => {
        const scheduleFocus = (callback: () => void) => { focusFrame.current = scheduleOwnedFocus(focusFrame.current, cancelAnimationFrame, requestAnimationFrame, () => { focusFrame.current = null; callback(); }); };
        if (state.kind !== "data") {
            const target = focusTargetForState(state);
            if (target) scheduleFocus(() => document.getElementById(target)?.focus());
            return () => { if (focusFrame.current !== null) { cancelAnimationFrame(focusFrame.current); focusFrame.current = null; } };
        }
        const focusLocation = (hash = window.location.hash) => {
            const decision = detailFocusDecision(hash);
            if ("homeSection" in decision) {
                window.location.replace(buildHomeSectionHref({ theme, date, lang: locale, section: "research-outputs" }));
                return;
            }
            scheduleFocus(() => {
                if (decision.disclosureId) {
                    const disclosure = document.getElementById(decision.disclosureId);
                    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
                }
                const focusTargetId = resolveMountedDetailFocusTarget(
                    decision,
                    decision.internalTargetId ? Boolean(document.getElementById(decision.internalTargetId)) : false,
                );
                if (!focusTargetId) return;
                const hasOwnedHashTarget = focusTargetId !== "research-workspace-heading";
                if (!shouldApplyRequestSuccessFocus(document.activeElement?.tagName ?? null, hasOwnedHashTarget)) return;
                if (!shouldApplyMountedDetailFocus(document.activeElement?.id ?? null, focusTargetId)) return;
                const focusTarget = document.getElementById(focusTargetId);
                if (!focusTarget) return;
                focusTarget.tabIndex = -1;
                if (decision.scroll) focusTarget.scrollIntoView({ block: "start" });
                focusTarget.focus({ preventScroll: decision.scroll });
            });
        };
        const focusRequested = (event: Event) => {
            const hash = (event as CustomEvent<{ hash?: string }>).detail?.hash;
            if (hash === window.location.hash) focusLocation(hash);
        };
        const focusHashChange = () => focusLocation();
        const targetReady = (event: Event) => {
            const readyHash = (event as CustomEvent<{ hash?: string }>).detail?.hash ?? "";
            const hash = resolveDetailReadyFocus(readyHash, window.location.hash);
            if (hash) focusLocation(hash);
        };
        focusLocation();
        window.addEventListener("hashchange", focusHashChange);
        window.addEventListener(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequested);
        window.addEventListener(STOCK_DETAIL_TARGET_READY_EVENT, targetReady);
        return () => {
            window.removeEventListener("hashchange", focusHashChange);
            window.removeEventListener(STOCK_DETAIL_FOCUS_REQUEST_EVENT, focusRequested);
            window.removeEventListener(STOCK_DETAIL_TARGET_READY_EVENT, targetReady);
            if (focusFrame.current !== null) { cancelAnimationFrame(focusFrame.current); focusFrame.current = null; }
        };
    }, [date, locale, state, theme]);
    if (state.kind === "data")
        return <StockResearchDashboard workspace={state.workspace} theme={theme} locale={locale}/>;
    return <div className="mx-auto min-h-screen max-w-[1540px] px-4 pt-24 sm:px-6"><RequestStatePanel state={state} onRetry={load} locale={locale}/></div>;
}
