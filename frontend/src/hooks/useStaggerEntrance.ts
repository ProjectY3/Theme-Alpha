"use client";

import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

interface StaggerOptions {
  selector: string;
  from?: gsap.TweenVars;
  to?: gsap.TweenVars;
  stagger?: number;
  delay?: number;
}

export function useStaggerEntrance({
  selector,
  from = { y: 30, autoAlpha: 0 },
  to = { y: 0, autoAlpha: 1, duration: 0.5, ease: "power2.out" },
  stagger = 0.08,
  delay = 0.1,
}: StaggerOptions) {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.set(selector, from);
        gsap.to(selector, { ...to, stagger, delay });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set(selector, { autoAlpha: 1 });
      });
    },
    { scope: containerRef }
  );

  return containerRef;
}
