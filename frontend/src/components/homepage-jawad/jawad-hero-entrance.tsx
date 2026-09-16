"use client";

import { gsap } from "gsap";
import { HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT } from "@/lib/research-dashboard/homepage";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function JawadHeroEntrance({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!scope.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let timeline: gsap.core.Timeline | null = null;
    const ctx = gsap.context(() => {
      timeline = gsap.timeline();
      timeline.add(
        gsap.from("[data-jawad-hero-line]", {
          y: 60,
          autoAlpha: 0,
          duration: 1,
          stagger: 0.12,
          ease: "power4.out",
          delay: 0.2,
        }),
        0,
      );
      timeline.add(
        gsap.from("[data-jawad-hero-search]", {
          y: 20,
          autoAlpha: 0,
          duration: 0.8,
          ease: "power3.out",
          delay: 0.72,
        }),
        0,
      );
    }, scope);

    const completeEntrance = () => {
      if (timeline) timeline.progress(1);
    };
    const completeSearchEntrance = () => completeEntrance();
    const completeDirectSearchEntrance = () => {
      if (window.location.hash === "#configured-research-search") completeEntrance();
    };
    window.addEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, completeSearchEntrance);
    window.addEventListener("hashchange", completeDirectSearchEntrance);
    completeDirectSearchEntrance();

    return () => {
      window.removeEventListener(HOMEPAGE_SEARCH_FOCUS_INTENT_EVENT, completeSearchEntrance);
      window.removeEventListener("hashchange", completeDirectSearchEntrance);
      ctx.revert();
    };
  }, []);

  return <div ref={scope}>{children}</div>;
}
