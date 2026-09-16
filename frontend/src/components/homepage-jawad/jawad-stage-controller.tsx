"use client";

import { gsap, ScrollTrigger } from "@/lib/gsap";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT,
  HOMEPAGE_STAGE_SETTLED_EVENT,
  isHomepageSearchFocusHrefCurrent,
} from "@/lib/research-dashboard/homepage";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createJawadStageForegroundOwner } from "./jawad-stage-foreground";
import {
  createJawadAnchorOwnership,
  createJawadReadingRanges,
  resolveJawadReadingProgress,
  resolveJawadReadingEntry,
  resolveJawadReadingSnap,
  resolveJawadStageOneReadingTail,
  reconcileJawadReadingScroll,
  JAWAD_STAGE_SNAP_CONFIG,
  killJawadActiveSnapTween,
  resetJawadStageProgress,
  resolveJawadAnchorOwnershipAfterRawSample,
  resolveJawadAnchorPlayheadProgress,
  resolveJawadAnchorTarget,
  resolveJawadAnchorOwnedProgress,
  resolveJawadContentLanding,
  resolveJawadRailStageAuthority,
  resolveJawadStageMotion,
  setJawadStageProgress,
  setJawadRailActiveStage,
  type JawadAnchorOwnership,
} from "./jawad-stage-progress";

type StageConditions = {
  desktop: boolean;
  mobile: boolean;
  reduceMotion: boolean;
};

function interpolate(from: number, to: number, progress: number) {
  return from + (to - from) * progress;
}

export function JawadStageController({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = scope.current;
    if (!root) return;

    const heroCopy = root.querySelector<HTMLElement>("[data-jawad-hero-copy]");
    const focusPlane = root.querySelector<HTMLElement>("[data-jawad-focus-plane]");
    const evidencePlane = root.querySelector<HTMLElement>("[data-jawad-evidence-plane]");
    if (!heroCopy || !focusPlane || !evidencePlane) return;

    const foregroundOwner = createJawadStageForegroundOwner([heroCopy, focusPlane, evidencePlane]);
    const publishActiveStage = (activeStage: 0 | 1 | 2) => {
      foregroundOwner.apply(activeStage);
      setJawadRailActiveStage(activeStage);
    };

    const mm = gsap.matchMedia();
    let mediaInitialized = false;
    const ctx = gsap.context(() => {
      mm.add(
        {
          desktop: "(min-width: 48rem) and (prefers-reduced-motion: no-preference)",
          mobile: "(max-width: 47.99rem) and (prefers-reduced-motion: no-preference)",
          reduceMotion: "(prefers-reduced-motion: reduce)",
        },
        (context) => {
          const restoringMedia = mediaInitialized;
          mediaInitialized = true;
          const { desktop, reduceMotion } = context.conditions as StageConditions;
          const announceStageSettled = () => {
            root.dataset.jawadSettledHref=window.location.href;
            const event=new CustomEvent(HOMEPAGE_STAGE_SETTLED_EVENT, {
              detail: window.location.hash, cancelable:true,
            });
            window.dispatchEvent(event);
            return event.defaultPrevented;
          };
          // offset geometry excludes the animated plane transform and remains
          // stable while ResizeObserver measures disclosure/layout changes.
          const documentTop = (element: HTMLElement): number => {
            let top = 0;
            let current: HTMLElement | null = element;
            while (current) { top += current.offsetTop; current = current.offsetParent as HTMLElement | null; }
            return top;
          };
          const measureReadingRanges = () => {
            const focusStage = focusPlane.closest<HTMLElement>('[data-workspace-stage="happening"]');
            const evidenceStage = evidencePlane.closest<HTMLElement>('[data-workspace-stage="explore"]');
            const graph = evidencePlane.querySelector<HTMLElement>('[data-relationship-graph]');
            const shortViewport = window.matchMedia("(max-width: 47.99rem) and (max-height: 30rem)").matches;
            const evidenceEntry = shortViewport && graph && evidenceStage
              ? documentTop(graph) - (parseFloat(getComputedStyle(evidenceStage).scrollMarginTop) || 0)
              : documentTop(evidenceStage ?? evidencePlane);
            return createJawadReadingRanges({
              start: documentTop(root), focusEntry: documentTop(focusStage ?? focusPlane),
              focusBottom: documentTop(focusPlane) + focusPlane.offsetHeight,
              evidenceEntry, viewportHeight: window.innerHeight, bottomInset: 32,
            });
          };
          let readingRanges = measureReadingRanges();
          const measureStageOneReadingTail = () => resolveJawadStageOneReadingTail({
            shortViewport: window.matchMedia("(max-width: 47.99rem) and (max-height: 30rem)").matches,
            start: readingRanges.start,
            contentBottom: documentTop(heroCopy) + heroCopy.offsetHeight,
            viewportHeight: window.innerHeight,
            bottomInset: 32,
          });
          const resolveStageEnd = () => {
            readingRanges = measureReadingRanges();
            return `+=${readingRanges.evidenceEntry - readingRanges.start}`;
          };
          const observeReadingLayout = (refresh: () => void, apply: () => void) => {
            let frame: number | null = null;
            let disposed = false;
            let signature = JSON.stringify([readingRanges, evidencePlane.offsetHeight]);
            const observer = new ResizeObserver(() => {
              if (frame !== null) return;
              frame = requestAnimationFrame(() => {
                frame = null;
                if (disposed) return;
                const next = measureReadingRanges();
                const nextSignature = JSON.stringify([next, evidencePlane.offsetHeight]);
                if (nextSignature === signature) return;
                signature = nextSignature;
                const current = window.scrollY;
                const progress = resolveJawadReadingProgress(current, readingRanges);
                readingRanges = next;
                refresh();
                // Reflow can shorten the current disclosure. Retain its native
                // focused control and clamp once, never re-create anchor ownership.
                const focused = document.activeElement;
                const owner = focusPlane.contains(focused) ? 1 : evidencePlane.contains(focused) ? 2 : null;
                if (owner !== null && progress === owner) {
                  const target = reconcileJawadReadingScroll(owner, current, readingRanges);
                  if (Math.abs(target - window.scrollY) > 1) window.scrollTo({top:target,behavior:"instant"});
                }
                apply();
              });
            });
            observer.observe(focusPlane);
            observer.observe(evidencePlane);
            observer.observe(heroCopy);
            return {disconnect: () => { disposed = true; observer.disconnect(); if (frame !== null) cancelAnimationFrame(frame); }};
          };
          const resolveAnchorScrollTarget = (target: 0 | 1 | 2, _start: number, _end: number, currentScroll: number) => {
            const rangeTarget = resolveJawadReadingEntry(target, readingRanges);
            const lowHeightReflow = window.matchMedia("(max-width: 47.99rem) and (max-height: 30rem)").matches;
            if (target !== 2 || !lowHeightReflow) return rangeTarget;
            const graph = evidencePlane.querySelector<HTMLElement>("[data-relationship-graph]");
            const stageElement = evidencePlane.closest<HTMLElement>('[data-workspace-stage="explore"]');
            return resolveJawadContentLanding({
              stage: target, lowHeightReflow, rangeTarget,
              contentDocumentTop: graph ? graph.getBoundingClientRect().top + currentScroll : null,
              scrollMargin: stageElement ? parseFloat(getComputedStyle(stageElement).scrollMarginTop) || 0 : 0,
              maxScroll: document.documentElement.scrollHeight - window.innerHeight,
            });
          };

          if (reduceMotion) {
            gsap.set([heroCopy, focusPlane, evidencePlane], { clearProps: "all" });
            let pendingAnchorTarget = restoringMedia ? null : resolveJawadAnchorTarget(window.location.hash);
            let reducedAnchorTarget = pendingAnchorTarget;
            let reducedViewportWidth = window.innerWidth;
            let reducedViewportHeight = window.innerHeight;
            let reducedRefreshing = false;
            let reducedDisposed = false;
            let reducedActiveStage: 0 | 1 | 2 = pendingAnchorTarget ?? 0;
            let reducedRefreshFrame: number | null = null;
            const applyReducedMotionStage = (progress: number) => {
              const activeStage = resolveJawadStageMotion(progress).activeStageProgress;
              reducedActiveStage = activeStage;
              setJawadStageProgress(activeStage);
              publishActiveStage(activeStage);
            };
            const reducedMotionTrigger = ScrollTrigger.create({
              trigger: root,
              start: "top top",
              end: resolveStageEnd,
              invalidateOnRefresh: true,
              onRefresh: (instance) => {
                applyReducedMotionStage(resolveJawadReadingProgress(instance.scroll(), readingRanges));
              },
              onUpdate: (instance) => {
                if (reducedRefreshing) return;
                const progress = resolveJawadReadingProgress(instance.scroll(), readingRanges);
                if (!reducedRefreshing && pendingAnchorTarget === null
                  && window.innerWidth === reducedViewportWidth
                  && window.innerHeight === reducedViewportHeight
                  && resolveJawadStageMotion(progress).activeStageProgress !== reducedAnchorTarget) {
                  reducedAnchorTarget = null;
                }
                applyReducedMotionStage(progress);
              },
            });
            const isReducedContentPending = () => {
              if (root.closest<HTMLElement>('[data-request-state]')?.dataset.requestState === 'loading') return true;
              const zone = evidencePlane.querySelector<HTMLElement>('[data-relationship-graph-zone]');
              return Boolean(zone && zone.dataset.relationshipGraphActivated === 'false' && !zone.querySelector('[role="alert"]'));
            };
            const reconcileAnchorLanding = () => {
              const target = pendingAnchorTarget;
              if (target === null) return;
              applyReducedMotionStage(target);
              reducedMotionTrigger.scroll(resolveAnchorScrollTarget(
                target,
                reducedMotionTrigger.start,
                reducedMotionTrigger.end,
                reducedMotionTrigger.scroll(),
              ));
              reducedMotionTrigger.update();
              applyReducedMotionStage(target);
              // The range fallback can land before async graph content exists.
              if (target === 2 && isReducedContentPending()) return;
              pendingAnchorTarget = null;
              queueMicrotask(()=>{
                if(announceStageSettled()) {
                  reducedAnchorTarget=null;
                  pendingAnchorTarget=null;
                  if(reducedRefreshFrame!==null)cancelAnimationFrame(reducedRefreshFrame);
                  reducedRefreshFrame=null;
                }
              });
            };
            const handleHashChange = () => {
              delete root.dataset.jawadSettledHref;
              pendingAnchorTarget = resolveJawadAnchorTarget(window.location.hash);
              reducedAnchorTarget = pendingAnchorTarget;
              reconcileAnchorLanding();
            };
            const handleAnnouncedAnchor = (event: Event) => {
              const targetId = (event as CustomEvent<unknown>).detail;
              pendingAnchorTarget = typeof targetId === "string"
                ? resolveJawadAnchorTarget(`#${targetId}`)
                : null;
              reducedAnchorTarget = pendingAnchorTarget;
              reconcileAnchorLanding();
            };
            const handleSearchFocusIntent = (event: Event) => {
              const detail = (event as CustomEvent<unknown>).detail;
              if (
                typeof detail !== "object"
                || detail === null
                || !("href" in detail)
                || typeof detail.href !== "string"
                || !isHomepageSearchFocusHrefCurrent(detail.href, window.location.href)
              ) return;
              pendingAnchorTarget = resolveJawadAnchorTarget("#configured-research-search");
              reducedAnchorTarget = pendingAnchorTarget;
              reconcileAnchorLanding();
            };
            const beginReducedRefresh = () => { reducedRefreshing = true; };
            const finishReducedRefresh = () => {
              reducedRefreshing = false;
              pendingAnchorTarget = reducedAnchorTarget ?? pendingAnchorTarget;
              if (pendingAnchorTarget === null) return;
              queueMicrotask(() => {
                if (!reducedDisposed) reconcileAnchorLanding();
              });
            };
            ScrollTrigger.addEventListener("refreshInit", beginReducedRefresh);
            ScrollTrigger.addEventListener("refresh", finishReducedRefresh);
            window.addEventListener("hashchange", handleHashChange);
            window.addEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, handleSearchFocusIntent);
            window.addEventListener(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor);
            reducedMotionTrigger.refresh();
            applyReducedMotionStage(resolveJawadReadingProgress(reducedMotionTrigger.scroll(), readingRanges));
            reconcileAnchorLanding();
            const scheduleReducedRefresh = () => {
              if (reducedRefreshFrame !== null) cancelAnimationFrame(reducedRefreshFrame);
              reducedRefreshFrame = requestAnimationFrame(() => {
                reducedRefreshFrame = requestAnimationFrame(() => {
                  reducedRefreshFrame = null;
                  reducedMotionTrigger.refresh();
                  reconcileAnchorLanding();
                });
              });
            };
            const reducedContentObserver = (() => {
              let observedZone: HTMLElement | null = null;
              const observeZone = () => {
                const zone = evidencePlane.querySelector<HTMLElement>('[data-relationship-graph-zone]');
                if (zone && zone !== observedZone) {
                  observedZone = zone;
                  observer.observe(zone, {attributes:true, attributeFilter:['data-relationship-graph-activated'], childList:true});
                }
              };
              const observer = new MutationObserver(() => {
                observeZone();
                if (pendingAnchorTarget === 2 && !isReducedContentPending()) scheduleReducedRefresh();
              });
              const homepage = root.closest<HTMLElement>('[data-request-state]');
              if (homepage) observer.observe(homepage, {attributes:true, attributeFilter:['data-request-state']});
              observer.observe(evidencePlane, {childList:true});
              observeZone();
              return observer;
            })();
            const handleReducedResize = () => {
              pendingAnchorTarget = reducedAnchorTarget;
              reducedViewportWidth = window.innerWidth;
              reducedViewportHeight = window.innerHeight;
              scheduleReducedRefresh();
            };
            // MatchMedia teardown and viewport reflow can restore scroll after
            // the synchronous landing. Reconcile once against the final range.
            if (!restoringMedia) pendingAnchorTarget = reducedAnchorTarget ?? reducedActiveStage;
            scheduleReducedRefresh();
            window.addEventListener("resize", handleReducedResize);
            // Lazy graph mounting changes content height after the initial
            // range was sampled. Reconcile only while this anchor still owns
            // the landing; manual exploration must not be pulled back.
            const reducedLayoutObserver = observeReadingLayout(
              () => reducedMotionTrigger.refresh(),
              () => {
                if (pendingAnchorTarget !== null) reconcileAnchorLanding();
                else applyReducedMotionStage(resolveJawadReadingProgress(window.scrollY, readingRanges));
              },
            );
            const releaseReducedAnchor = (event: Event) => {
              if (!event.isTrusted) return;
              if (event.type === "keydown" && !["PageDown", "PageUp", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes((event as KeyboardEvent).key)) return;
              reducedAnchorTarget = null;
              pendingAnchorTarget = null;
              if (reducedRefreshFrame !== null) cancelAnimationFrame(reducedRefreshFrame);
              reducedRefreshFrame = null;
            };
            root.addEventListener("wheel", releaseReducedAnchor, { passive: true });
            root.addEventListener("touchstart", releaseReducedAnchor, { passive: true });
            root.addEventListener("keydown", releaseReducedAnchor);
            return () => {
              reducedDisposed = true;
              reducedContentObserver.disconnect();
              reducedLayoutObserver?.disconnect();
              root.removeEventListener("wheel", releaseReducedAnchor);
              root.removeEventListener("touchstart", releaseReducedAnchor);
              root.removeEventListener("keydown", releaseReducedAnchor);
              ScrollTrigger.removeEventListener("refreshInit", beginReducedRefresh);
              ScrollTrigger.removeEventListener("refresh", finishReducedRefresh);
              if (reducedRefreshFrame !== null) cancelAnimationFrame(reducedRefreshFrame);
              window.removeEventListener("resize", handleReducedResize);
              window.removeEventListener("hashchange", handleHashChange);
              window.removeEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, handleSearchFocusIntent);
              window.removeEventListener(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor);
              reducedMotionTrigger.kill();
              resetJawadStageProgress();
            };
          }

          const timelineStage = { progress: 0 };
          const stage = { progress: 0 };
          const initialReadingProgress = resolveJawadReadingProgress(window.scrollY, readingRanges);
          setJawadStageProgress(initialReadingProgress);
          publishActiveStage(resolveJawadStageMotion(initialReadingProgress).activeStageProgress);

          const focusEntry = {
            x: desktop ? 140 : 26,
            y: desktop ? 46 : 24,
            z: -80,
            scale: desktop ? 0.88 : 0.96,
          };
          const focusExit = {
            x: desktop ? -120 : -24,
            y: desktop ? -32 : -16,
            z: -60,
            scale: desktop ? 0.9 : 0.97,
          };
          const evidenceEntry = {
            x: desktop ? -140 : -26,
            y: desktop ? 42 : 22,
            z: -84,
            scale: desktop ? 0.88 : 0.96,
          };

          gsap.set(focusPlane, {
            autoAlpha: 0,
            x: desktop ? 140 : 26,
            y: desktop ? 46 : 24,
            z: -80,
            scale: desktop ? 0.88 : 0.96,
            filter: "blur(12px)",
            transformOrigin: "center center",
          });
          gsap.set(evidencePlane, {
            autoAlpha: 0,
            x: desktop ? -140 : -26,
            y: desktop ? 42 : 22,
            z: -84,
            scale: desktop ? 0.88 : 0.96,
            filter: "blur(12px)",
            transformOrigin: "center center",
          });

          const applyStageFrame = (progress: number) => {
            const motion = resolveJawadStageMotion(progress);
            const focusPresence = motion.focusProgress * (1 - motion.evidenceProgress);

            gsap.set(focusPlane, {
              autoAlpha: focusPresence,
              x: interpolate(interpolate(focusEntry.x, 0, motion.focusProgress), focusExit.x, motion.evidenceProgress),
              y: interpolate(interpolate(focusEntry.y, 0, motion.focusProgress), focusExit.y, motion.evidenceProgress),
              z: interpolate(interpolate(focusEntry.z, 0, motion.focusProgress), focusExit.z, motion.evidenceProgress),
              scale: interpolate(interpolate(focusEntry.scale, 1, motion.focusProgress), focusExit.scale, motion.evidenceProgress),
              filter: `blur(${12 * (1 - focusPresence)}px)`,
            });
            gsap.set(evidencePlane, {
              autoAlpha: motion.evidenceProgress,
              x: interpolate(evidenceEntry.x, 0, motion.evidenceProgress),
              y: interpolate(evidenceEntry.y, 0, motion.evidenceProgress),
              z: interpolate(evidenceEntry.z, 0, motion.evidenceProgress),
              scale: interpolate(evidenceEntry.scale, 1, motion.evidenceProgress),
              filter: `blur(${12 * (1 - motion.evidenceProgress)}px)`,
            });
          };

          const renderStageProgress = (progress: number) => {
            stage.progress = progress;
            setJawadStageProgress(progress, "continuous");
            applyStageFrame(progress);
          };

          applyStageFrame(initialReadingProgress);

          let anchorOwnership: JawadAnchorOwnership | null = createJawadAnchorOwnership(
            restoringMedia ? null : resolveJawadAnchorTarget(window.location.hash),
            performance.now(),
          );
          let normalRefreshing = false;
          let normalRefreshScroll: number | null = null;
          const beginNormalRefresh = () => {
            normalRefreshing = true;
            normalRefreshScroll = window.scrollY;
          };
          const finishNormalRefresh = () => {
            normalRefreshing = false;
            normalRefreshScroll = null;
          };
          ScrollTrigger.addEventListener("refreshInit", beginNormalRefresh);
          ScrollTrigger.addEventListener("refresh", finishNormalRefresh);

          const timeline = gsap.timeline({
            // Commit ownership after every child (including hero autoAlpha)
            // has rendered this frame; no child can reopen an inactive plane.
            onUpdate: () => {
              if (normalRefreshing) return;
              const instance = timeline.scrollTrigger;
              const progress = resolveJawadReadingProgress(instance?.scroll() ?? window.scrollY, readingRanges);
              renderStageProgress(resolveJawadAnchorOwnedProgress(anchorOwnership, progress));
              publishActiveStage(resolveJawadRailStageAuthority({
                ownedTarget: anchorOwnership?.target ?? null,
                rawProgress: timelineStage.progress,
                scrollPosition: instance?.scroll() ?? Number.NaN,
                triggerStart: instance?.start ?? Number.NaN,
                triggerEnd: instance?.end ?? Number.NaN,
                readingRanges,
              }));
            },
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: root,
              start: "top top",
              end: resolveStageEnd,
              scrub: true,
              // MatchMedia can kill the last trigger and clear GSAP's recorded
              // scroll before its measurement-time zero. Restore that physical
              // reading offset once, bounded by the new document, before any
              // pose/foreground publication can hide and blur its reader.
              onRefresh: (instance) => {
                if (normalRefreshScroll !== null) {
                  const target = Math.max(0, Math.min(normalRefreshScroll,
                    document.documentElement.scrollHeight - window.innerHeight));
                  if (Math.abs(instance.scroll() - target) > 1) instance.scroll(target);
                }
                const progress = resolveJawadAnchorOwnedProgress(anchorOwnership,
                  resolveJawadReadingProgress(instance.scroll(), readingRanges));
                renderStageProgress(progress);
                publishActiveStage(resolveJawadStageMotion(progress).activeStageProgress);
              },
              snap: {
                snapTo: (progress: number) => {
                  const span = readingRanges.evidenceEntry - readingRanges.start;
                  const scroll = readingRanges.start + progress * span;
                  return (resolveJawadReadingSnap(scroll, readingRanges, measureStageOneReadingTail()) - readingRanges.start) / span;
                },
                duration: {
                  min: JAWAD_STAGE_SNAP_CONFIG.minDurationSeconds,
                  max: JAWAD_STAGE_SNAP_CONFIG.maxDurationSeconds,
                },
                delay: JAWAD_STAGE_SNAP_CONFIG.delaySeconds,
                ease: "power3.out",
                inertia: false,
                directional: false,
              },
              invalidateOnRefresh: true,
            },
          });

          timeline
            .to(
              timelineStage,
              {
                progress: 2,
                duration: 2,
                ease: "none",
              },
              0,
            )
            .to(
              heroCopy,
              {
                autoAlpha: 0,
                x: desktop ? -72 : -24,
                y: desktop ? -24 : -12,
                scale: desktop ? 0.94 : 0.98,
                transformOrigin: "left center",
                duration: 0.72,
                ease: "none",
              },
              0,
            );

          let anchorSampleFrame: number | null = null;
          let pendingContentLanding = false;
          const settleStageAtTarget = (target: 0 | 1 | 2) => {
            stage.progress = target;
            setJawadStageProgress(target, "stable");
            applyStageFrame(target);
            publishActiveStage(target);
          };
          const settleAnchorAtCurrentRange = (ownership: JawadAnchorOwnership) => {
            const target = ownership.target;
            const instance = timeline.scrollTrigger;
            if (!instance) return false;
            killJawadActiveSnapTween(timeline.scrollTrigger?.getTween(true));
            settleStageAtTarget(target);
            pendingContentLanding = target === 2
              && window.matchMedia("(max-width: 47.99rem) and (max-height: 30rem)").matches
              && !evidencePlane.querySelector("[data-relationship-graph]");
            const targetScroll = resolveAnchorScrollTarget(target, instance.start, instance.end, instance.scroll());
            instance.scroll(targetScroll);
            instance.update();
            killJawadActiveSnapTween(instance.getTween());
            timeline.progress(resolveJawadAnchorPlayheadProgress(ownership), false);
            settleStageAtTarget(target);
            return true;
          };
          const sampleAnchorStability = (sampledAt: number) => {
            anchorSampleFrame = null;
            const ownership = anchorOwnership;
            if (!ownership) return;
            const retainedOwnership = resolveJawadAnchorOwnershipAfterRawSample(
              ownership,
              resolveJawadReadingProgress(window.scrollY, readingRanges),
              sampledAt,
            );
            if (retainedOwnership) {
              settleAnchorAtCurrentRange(retainedOwnership);
              anchorSampleFrame = requestAnimationFrame(sampleAnchorStability);
              return;
            }
            settleStageAtTarget(ownership.target);
            anchorOwnership = null;
            queueMicrotask(announceStageSettled);
          };
          const scheduleAnchorStableSample = () => {
            if (anchorSampleFrame !== null || !anchorOwnership) return;
            anchorSampleFrame = requestAnimationFrame(sampleAnchorStability);
          };
          const reconcileAnchorLanding = () => {
            const ownership = anchorOwnership;
            if (!ownership || !settleAnchorAtCurrentRange(ownership)) return;
            scheduleAnchorStableSample();
          };
    const beginAnchorLanding = (target: 0 | 1 | 2 | null) => {
      delete root.dataset.jawadSettledHref;
            if (anchorSampleFrame !== null) cancelAnimationFrame(anchorSampleFrame);
            anchorSampleFrame = null;
            anchorOwnership = createJawadAnchorOwnership(target, performance.now());
            reconcileAnchorLanding();
          };
          const handleHashChange = () => {
            beginAnchorLanding(resolveJawadAnchorTarget(window.location.hash));
          };
          const handleSearchFocusIntent = (event: Event) => {
            const detail = (event as CustomEvent<unknown>).detail;
            if (
              typeof detail !== "object"
              || detail === null
              || !("href" in detail)
              || typeof detail.href !== "string"
              || !isHomepageSearchFocusHrefCurrent(detail.href, window.location.href)
            ) return;
            beginAnchorLanding(resolveJawadAnchorTarget("#configured-research-search"));
          };
          const handleAnnouncedAnchor = (event: Event) => {
            const targetId = (event as CustomEvent<unknown>).detail;
            const target = typeof targetId === "string"
              ? resolveJawadAnchorTarget(`#${targetId}`)
              : null;
            beginAnchorLanding(target);
          };
    const settleMobileManualStage = () => {
      const instance = timeline.scrollTrigger;
      if (!instance) return;
      const targetScroll = resolveJawadReadingSnap(instance.scroll(), readingRanges, measureStageOneReadingTail());
            if (targetScroll === instance.scroll()) return;
            const target = resolveJawadStageMotion(resolveJawadReadingProgress(targetScroll, readingRanges)).activeStageProgress;
            killJawadActiveSnapTween(instance.getTween(true));
            settleStageAtTarget(target);
            if (Math.abs(instance.scroll() - targetScroll) > 1) {
              instance.scroll(targetScroll);
              instance.update();
            }
            killJawadActiveSnapTween(instance.getTween());
            timeline.progress(target / 2, false);
            settleStageAtTarget(target);
          };
          const handleScrollEnd = () => {
            if (anchorOwnership) {
              reconcileAnchorLanding();
              return;
            }
            if (!desktop) settleMobileManualStage();
          };

          const handleManualAnchorInput = (event: Event) => {
            if (!event.isTrusted
              || !(event.target instanceof Element) || !root.contains(event.target)) return;
            const manualWheel = event.type === "wheel" && (event as WheelEvent).deltaY !== 0;
            const readingGesture = event.type === "touchstart" || (event.type === "keydown"
              && ["PageDown", "PageUp", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes((event as KeyboardEvent).key));
            const nodePointer = event.type === "pointerdown" && (event as PointerEvent).button === 0
              && event.target.closest('[data-relationship-action][data-visible="true"]');
            if (!manualWheel && !nodePointer && !readingGesture) return;
            pendingContentLanding = false;
            // A real exploration gesture supersedes this one pending landing.
            // Release before React's node handler and before any queued RAF can
            // move its hit target between pointerdown and pointerup.
            anchorOwnership = null;
            if (anchorSampleFrame !== null) cancelAnimationFrame(anchorSampleFrame);
            anchorSampleFrame = null;
            killJawadActiveSnapTween(timeline.scrollTrigger?.getTween(true));
            killJawadActiveSnapTween(timeline.scrollTrigger?.getTween());
            renderStageProgress(resolveJawadReadingProgress(window.scrollY, readingRanges));
            publishActiveStage(resolveJawadStageMotion(stage.progress).activeStageProgress);
          };

          root.addEventListener("pointerdown", handleManualAnchorInput, { capture: true, passive: true });
          root.addEventListener("wheel", handleManualAnchorInput, { capture: true, passive: true });
          root.addEventListener("touchstart", handleManualAnchorInput, { capture: true, passive: true });
          root.addEventListener("keydown", handleManualAnchorInput, true);
          window.addEventListener("hashchange", handleHashChange);
          window.addEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, handleSearchFocusIntent);
          window.addEventListener(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor);
          ScrollTrigger.addEventListener("scrollEnd", handleScrollEnd);

          let refreshFrame: number | null = requestAnimationFrame(() => {
            refreshFrame = requestAnimationFrame(() => {
              refreshFrame = null;
              timeline.scrollTrigger?.refresh();
              reconcileAnchorLanding();
            });
          });
          const layoutObserver = observeReadingLayout(
              () => {
                killJawadActiveSnapTween(timeline.scrollTrigger?.getTween(true));
                timeline.scrollTrigger?.refresh();
              },
              () => {
                if (pendingContentLanding && evidencePlane.querySelector("[data-relationship-graph]")) {
                  beginAnchorLanding(2);
                } else if (anchorOwnership) reconcileAnchorLanding();
                else {
                  renderStageProgress(resolveJawadReadingProgress(window.scrollY, readingRanges));
                  publishActiveStage(resolveJawadStageMotion(stage.progress).activeStageProgress);
                }
              },
          );

          return () => {
            ScrollTrigger.removeEventListener("refreshInit", beginNormalRefresh);
            ScrollTrigger.removeEventListener("refresh", finishNormalRefresh);
            if (refreshFrame !== null) cancelAnimationFrame(refreshFrame);
            if (anchorSampleFrame !== null) cancelAnimationFrame(anchorSampleFrame);
            layoutObserver?.disconnect();
            root.removeEventListener("pointerdown", handleManualAnchorInput, true);
            root.removeEventListener("wheel", handleManualAnchorInput, true);
            root.removeEventListener("touchstart", handleManualAnchorInput, true);
            root.removeEventListener("keydown", handleManualAnchorInput, true);
            window.removeEventListener("hashchange", handleHashChange);
            window.removeEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, handleSearchFocusIntent);
            window.removeEventListener(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor);
            ScrollTrigger.removeEventListener("scrollEnd", handleScrollEnd);
            timeline.scrollTrigger?.kill();
            timeline.kill();
            gsap.set([heroCopy, focusPlane, evidencePlane], { clearProps: "all" });
            resetJawadStageProgress();
          };
        },
      );
    }, scope);

    return () => {
      mm.revert();
      ctx.revert();
      foregroundOwner.restore();
      resetJawadStageProgress();
    };
  }, []);

  return <div ref={scope} data-jawad-stage-controller>{children}</div>;
}
