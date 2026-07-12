"use client";

import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

export function AnimatedCards({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-gsap-card]", {
          y: 40,
          autoAlpha: 0,
          duration: 0.6,
          ease: "power2.out",
          stagger: 0.1,
          delay: 0.15,
        });
      });
    },
    { scope: ref }
  );

  return <div ref={ref}>{children}</div>;
}

export function AnimatedHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(ref.current!, {
          y: -20,
          autoAlpha: 0,
          duration: 0.5,
          ease: "power2.out",
        });
      });
    },
    { scope: ref }
  );

  return <div ref={ref}>{children}</div>;
}
