"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { EvidenceClientError, fetchResearchEvidence } from "@/lib/research-evidence/client";
import {
  beginEvidenceRequest,
  cancelEvidenceRequest,
  focusTargetForState,
  initialEvidenceRequestState,
  initialRequestLifecycle,
  reduceEvidenceRequest,
  shouldApplyRequestSuccessFocus,
  shouldScheduleRequestStateFocus,
  type EvidenceRequestLifecycle,
} from "@/lib/research-evidence/request-machine";
import { scheduleOwnedFocus } from "@/lib/research-evidence/navigation";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  buildHomepageRequestKey,
  resolveHomepageLinkFocusTarget,
  resolveHomepageFocusBehavior,
  resolveHomepageStateFocusTarget,
} from "@/lib/research-dashboard/homepage";
import { HomepageV2 } from "./homepage-v2";

export function ResearchSystemClient({ theme, date }: { theme: string; date?: string }) {
  const [state, dispatch] = useReducer(reduceEvidenceRequest, initialEvidenceRequestState);
  const sequence = useRef(0);
  const lifecycle = useRef<EvidenceRequestLifecycle>(initialRequestLifecycle);
  const focusFrame = useRef<number | null>(null);
  const load = useCallback(() => {
    buildHomepageRequestKey({ theme, date });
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
  }, [theme, date]);

  useEffect(() => {
    load();
    return () => {
      lifecycle.current = cancelEvidenceRequest(lifecycle.current);
    };
  }, [load]);

  useEffect(() => {
    const scheduleFocus = (callback: () => void) => {
      focusFrame.current = scheduleOwnedFocus(
        focusFrame.current,
        cancelAnimationFrame,
        requestAnimationFrame,
        () => {
          focusFrame.current = null;
          callback();
        },
      );
    };
    const focusLocation = () => {
      const ownedHashTarget = resolveHomepageLinkFocusTarget(
        `/${window.location.hash}`,
        window.location.href,
      );
      const stateTarget = focusTargetForState(state);
      if (!shouldScheduleRequestStateFocus(Boolean(ownedHashTarget), stateTarget)) return;
      const id = resolveHomepageStateFocusTarget(
        window.location.hash,
        stateTarget,
      );
      if (!id) return;
      scheduleFocus(() => {
        if (
          id === "research-workspace-heading" &&
          !shouldApplyRequestSuccessFocus(
            document.activeElement?.tagName ?? null,
            Boolean(ownedHashTarget),
          )
        ) return;
        const target = document.getElementById(id);
        const behavior = resolveHomepageFocusBehavior(id, Boolean(ownedHashTarget));
        if (behavior.scroll) {
          target?.scrollIntoView({ behavior: "auto", block: "start" });
          if (behavior.scrollOffset && target) {
            window.scrollBy({ top: -behavior.scrollOffset, behavior: "auto" });
          }
        }
        if (behavior.focus) {
          target?.focus({ preventScroll: true });
        }
      });
    };
    const focusAnnouncedLink = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail !== "string") return;
      const id = resolveHomepageLinkFocusTarget(`/#${detail}`, window.location.href);
      if (!id) return;
      scheduleFocus(() => {
        const target = document.getElementById(id);
        const behavior = resolveHomepageFocusBehavior(id, true);
        if (behavior.scroll) {
          target?.scrollIntoView({ behavior: "auto", block: "start" });
        }
        if (behavior.focus) {
          target?.focus({ preventScroll: true });
        }
      });
    };
    focusLocation();
    window.addEventListener("hashchange", focusLocation);
    window.addEventListener("popstate", focusLocation);
    window.addEventListener(HOMEPAGE_LINK_FOCUS_EVENT, focusAnnouncedLink);
    return () => {
      window.removeEventListener("hashchange", focusLocation);
      window.removeEventListener("popstate", focusLocation);
      window.removeEventListener(HOMEPAGE_LINK_FOCUS_EVENT, focusAnnouncedLink);
      if (focusFrame.current !== null) {
        cancelAnimationFrame(focusFrame.current);
        focusFrame.current = null;
      }
    };
  }, [state]);

  return <HomepageV2 theme={theme} date={date} state={state} onRetry={load} />;
}
