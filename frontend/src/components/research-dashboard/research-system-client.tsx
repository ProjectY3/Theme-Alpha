"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  focusTargetForState,
  resolveHomepageRequestFocusIntent,
  shouldApplyRequestSuccessFocus,
  shouldScheduleRequestStateFocus,
} from "@/lib/research-evidence/request-machine";
import { scheduleOwnedFocus } from "@/lib/research-evidence/navigation";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID,
  HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT,
  HOMEPAGE_STAGE_SETTLED_EVENT,
  coordinateHomepageGenericFocus,
  coordinateHomepageSearchIntent,
  createHomepageSearchPairedGenericFocusGuard,
  focusHomepageSearchTarget,
  initialHomepageSearchFocusState,
  isHomepageSearchFocusDestinationCurrent,
  reduceHomepageSearchFocus,
  resolveHomepageLinkFocusTarget,
  resolveHomepageFocusBehavior,
  resolveHomepageStateFocusTarget,
  shouldSuppressHomepageSearchGenericFocus,
  type HomepageSearchFocusEvent,
} from "@/lib/research-dashboard/homepage";
import { useHomepageRequest } from "@/lib/research-dashboard/use-homepage-request";
import { HomepageV2 } from "./homepage-v2";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage";
import type { Stage1RestoreContext } from "@/lib/byod/provider-graph-history";
import { resolveJawadStageOneReadingTail, resolveJawadReadingProgress, resolveJawadStageMotion } from "@/components/homepage-jawad/jawad-stage-progress";

export function useHomepageFocus({ theme, date, locale, state, retry, getStage1Return }: {theme:string;date?:string;locale:HomepageLocale;state:Parameters<typeof focusTargetForState>[0];retry:()=>void;getStage1Return?:()=>Stage1RestoreContext|null}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const focusFrame = useRef<number | null>(null);
  const retryFocusRequested = useRef(false);
  const searchFocusState = useRef(initialHomepageSearchFocusState);
  const pendingSearchSettle = useRef<string | null>(null);
  const lastFocusLocation = useRef<string | null>(null);
  const themeSelectorLocation = useRef<string | null>(null);
  const pendingThemeSelection = useRef<string | null>(null);
  const restoredReading = useRef<string | null>(null);
  const releasedReading = useRef<string | null>(null);
  const pairedSearchGenericFocus = useRef<ReturnType<
    typeof createHomepageSearchPairedGenericFocusGuard
  > | null>(null);

  useEffect(() => {
    retryFocusRequested.current = false;
  }, [date, locale, theme]);

  useEffect(() => {
    if (pairedSearchGenericFocus.current === null) {
      pairedSearchGenericFocus.current = createHomepageSearchPairedGenericFocusGuard();
    }
    const pairedSearchGenericFocusGuard = pairedSearchGenericFocus.current;
    const focusSearchInput = (
      targetId: string | null,
      fallbackState = searchFocusState.current,
      retryHash: string | null = null,
    ) => focusHomepageSearchTarget(targetId, {
      lookupTarget: (id) => document.getElementById(id),
      activeElementId: () => document.activeElement?.id ?? null,
      onFocused: () => { pendingSearchSettle.current = null; },
      onFocusMiss: () => {
        searchFocusState.current = fallbackState;
        pendingSearchSettle.current = retryHash;
      },
    });
    const transitionSearchFocus = (event: HomepageSearchFocusEvent) => {
      const transition = reduceHomepageSearchFocus(searchFocusState.current, event);
      searchFocusState.current = transition.state;
      return transition.focusTargetId;
    };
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
    const readingContext = () => {
      const value=getStage1Return?.();
      return value && value.key!==releasedReading.current && window.location.hash==="#research-network" ? value : null;
    };
    const restoreReading = () => {
      const value=readingContext();
      if(!value)return false;
      const root=document.querySelector<HTMLElement>("[data-jawad-stage-controller]");
      const rail=document.querySelector<HTMLElement>("[data-active-stage]");
      if(rail?.dataset.activeStage!=="0"||root?.dataset.jawadSettledHref!==window.location.href)return false;
      const hero=document.querySelector<HTMLElement>("[data-jawad-hero-copy]");
      const next=document.querySelector<HTMLElement>('[data-workspace-stage="happening"]');
      const link=Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-opportunity-pulse] a[href]"))
        .find(a=>a.getAttribute("href")===value.href);
      if(!hero||!next||!link)return false;
      const top=(element:HTMLElement)=>{let y=0;let node:HTMLElement|null=element;while(node){y+=node.offsetTop;node=node.offsetParent as HTMLElement|null;}return y;};
      const start=top(root),focusEntry=top(next);
      const tail=resolveJawadStageOneReadingTail({shortViewport:window.matchMedia("(max-width: 47.99rem) and (max-height: 30rem)").matches,start,contentBottom:top(hero)+hero.offsetHeight,viewportHeight:window.innerHeight,bottomInset:32});
      const target=Math.max(start,Math.min(value.scrollY,tail));
      if(focusEntry<=start||resolveJawadStageMotion(resolveJawadReadingProgress(target,{start,focusEntry,focusTail:focusEntry,evidenceEntry:focusEntry+1})).activeStageProgress!==0)return false;
      const box=link.getBoundingClientRect(),delta=target-window.scrollY;
      if(box.top-delta<0||box.bottom-delta>window.innerHeight)return false;
      if(Math.abs(window.scrollY-target)>1)window.scrollTo({top:target,behavior:"instant"});
      if(restoredReading.current!==value.key){link.focus({preventScroll:true});restoredReading.current=value.key;}
      return true;
    };
    const releaseReading = (event:Event) => {
      if(!event.isTrusted)return;
      const value=readingContext();
      if(value)releasedReading.current=value.key;
    };
    const focusLocation = (event?: Event) => {
      if(getStage1Return?.() && window.location.hash==="#research-network") {
        if(focusFrame.current!==null){cancelAnimationFrame(focusFrame.current);focusFrame.current=null;}
        restoreReading();
        return;
      }
      const currentHref = window.location.href;
      const previousHref = lastFocusLocation.current;
      lastFocusLocation.current = currentHref;
      const selectorOwnsFocus = Boolean(document.activeElement?.closest?.('[data-ta-select-owner="theme-view-selector"]'));
      let themeOnlyChange = false;
      const selectionOrigin = pendingThemeSelection.current ?? previousHref;
      if (selectionOrigin && (selectorOwnsFocus || pendingThemeSelection.current) && !event) {
        const previous = new URL(selectionOrigin);
        const current = new URL(currentHref);
        const themeChanged = previous.searchParams.get("theme") !== current.searchParams.get("theme");
        previous.searchParams.delete("theme");
        current.searchParams.delete("theme");
        previous.searchParams.sort();
        current.searchParams.sort();
        themeOnlyChange = themeChanged && previous.href === current.href
          && current.pathname === "/" && current.hash === "#theme-strength";
      }
      // A committed local selection is not another anchor arrival. Once the
      // user leaves its menu/trigger, request completion must not steal focus.
      if (!event && !retryFocusRequested.current
        && (themeOnlyChange || themeSelectorLocation.current === currentHref)) {
        themeSelectorLocation.current = currentHref;
        pendingThemeSelection.current = null;
        return;
      }
      pendingThemeSelection.current = null;
      themeSelectorLocation.current = null;
      const priorSearchFocusState = searchFocusState.current;
      const searchFocusTargetId = transitionSearchFocus({
        type: "LOCATION_COMMITTED",
        currentUrl: window.location.href,
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
      if (window.location.hash !== "#configured-research-search") {
        pendingSearchSettle.current = null;
      }
      const ownedHashTarget = resolveHomepageLinkFocusTarget(
        `/${window.location.hash}`,
        window.location.href,
      );
      const stateTarget = focusTargetForState(state);
      const hasOwnedHashTarget = Boolean(ownedHashTarget);
      const requestFocusIntent = resolveHomepageRequestFocusIntent({
        hasOwnedHashTarget,
        stateTarget,
        retryFocusRequested: retryFocusRequested.current,
      });
      if (requestFocusIntent.consumeRetryFocus) retryFocusRequested.current = false;
      if (
        !shouldScheduleRequestStateFocus(Boolean(ownedHashTarget), stateTarget)
        || !requestFocusIntent.shouldSchedule
      ) return;
      const id = resolveHomepageStateFocusTarget(window.location.hash, stateTarget);
      if (!id) return;
      scheduleFocus(() => {
        if (
          id === "research-workspace-heading"
          && !shouldApplyRequestSuccessFocus(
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
        if (behavior.focus && id !== "configured-research-search") {
          target?.focus({ preventScroll: true });
        }
        focusSearchInput(searchFocusTargetId, priorSearchFocusState);
      });
    };
    const focusAnnouncedLink = (event: Event) => {
      themeSelectorLocation.current = null;
      pendingThemeSelection.current = null;
      const detail = (event as CustomEvent<unknown>).detail;
      coordinateHomepageGenericFocus(detail, {
        currentUrl: window.location.href,
        consume: (id) => pairedSearchGenericFocusGuard.consume(id),
        shouldSuppress: (id) => shouldSuppressHomepageSearchGenericFocus(searchFocusState.current, id),
        schedule: scheduleFocus,
        complete: (id, suppressGenericFocus) => {
          // Rail announces before pushState. Its scheduled landing observes the
          // committed hash even though pushState emits no hashchange event.
          if (window.location.hash === `#${id}`) {
            lastFocusLocation.current = window.location.href;
          }
          const target = document.getElementById(id);
          const behavior = resolveHomepageFocusBehavior(id, true);
          if (behavior.scroll) {
            target?.scrollIntoView({ behavior: "auto", block: "start" });
          }
          if (behavior.focus && !suppressGenericFocus) {
            target?.focus({ preventScroll: true });
          }
        },
      });
    };
    const requestSearchFocus = (event: Event) => {
      themeSelectorLocation.current = null;
      pendingThemeSelection.current = null;
      const detail = (event as CustomEvent<unknown>).detail;
      const coordinated = coordinateHomepageSearchIntent(detail, {
        begin: () => pairedSearchGenericFocusGuard.begin(),
        transition: (searchEvent) => { transitionSearchFocus(searchEvent); },
      });
      if (!coordinated.accepted) return;
      if (isHomepageSearchFocusDestinationCurrent(searchFocusState.current, window.location.href)) {
        const priorSearchFocusState = searchFocusState.current;
        focusSearchInput(transitionSearchFocus({
          type: "LOCATION_COMMITTED",
          currentUrl: window.location.href,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        }), priorSearchFocusState);
      }
    };
    const settleSearchFocus = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail !== "string") return;
      if(detail==="#research-network"&&restoreReading()){event.preventDefault();return;}
      if (!document.getElementById(HOMEPAGE_CONFIGURED_SEARCH_INPUT_ID)) {
        if (
          searchFocusState.current.phase === "awaiting-settle"
          && window.location.hash === "#configured-research-search"
        ) pendingSearchSettle.current = detail;
        return;
      }
      const priorSearchFocusState = searchFocusState.current;
      focusSearchInput(transitionSearchFocus({
        type: "STAGE_SETTLED",
        currentUrl: window.location.href,
        hash: detail,
      }), priorSearchFocusState, detail);
    };

    const recordSelectIntent = (event: Event) => {
      if ((event as CustomEvent<unknown>).detail !== "theme-view-selector"
        || !document.activeElement?.closest?.('[data-ta-select-owner="theme-view-selector"]')) return;
      pendingThemeSelection.current = window.location.href;
      if (focusFrame.current !== null) { cancelAnimationFrame(focusFrame.current); focusFrame.current = null; }
    };
    focusLocation();
    if (
      pendingSearchSettle.current !== null
      && window.location.hash === "#configured-research-search"
    ) {
      settleSearchFocus(new CustomEvent(HOMEPAGE_STAGE_SETTLED_EVENT, {
        detail: pendingSearchSettle.current,
      }));
    }
    window.addEventListener("hashchange", focusLocation);
    window.addEventListener("popstate", focusLocation);
    window.addEventListener("theme-alpha:select-commit", recordSelectIntent);
    window.addEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, requestSearchFocus);
    window.addEventListener(HOMEPAGE_LINK_FOCUS_EVENT, focusAnnouncedLink);
    window.addEventListener(HOMEPAGE_STAGE_SETTLED_EVENT, settleSearchFocus);
    window.addEventListener("wheel",releaseReading,{passive:true});
    window.addEventListener("pointerdown",releaseReading,true);
    window.addEventListener("keydown",releaseReading,true);
    window.addEventListener("resize",restoreReading);
    return () => {
      window.removeEventListener("resize",restoreReading);
      window.removeEventListener("wheel",releaseReading);
      window.removeEventListener("pointerdown",releaseReading,true);
      window.removeEventListener("keydown",releaseReading,true);
      window.removeEventListener("hashchange", focusLocation);
      window.removeEventListener("popstate", focusLocation);
      window.removeEventListener("theme-alpha:select-commit", recordSelectIntent);
      window.removeEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, requestSearchFocus);
      window.removeEventListener(HOMEPAGE_LINK_FOCUS_EVENT, focusAnnouncedLink);
      window.removeEventListener(HOMEPAGE_STAGE_SETTLED_EVENT, settleSearchFocus);
      if (focusFrame.current !== null) {
        cancelAnimationFrame(focusFrame.current);
        focusFrame.current = null;
      }
    };
  }, [pathname, query, state, getStage1Return]);

  const retryWithFocusIntent = () => {
    themeSelectorLocation.current = null;
    pendingThemeSelection.current = null;
    retryFocusRequested.current = true;
    retry();
  };

  return retryWithFocusIntent;
}

export function ResearchSystemClient({ theme, date, locale }: { theme: string; date?: string; locale: HomepageLocale }) {
  const {state,retry}=useHomepageRequest({theme,date});
  const retryWithFocusIntent=useHomepageFocus({theme,date,locale,state,retry});
  return <HomepageV2 theme={theme} date={date} locale={locale} state={state} onRetry={retryWithFocusIntent}/>;
}
