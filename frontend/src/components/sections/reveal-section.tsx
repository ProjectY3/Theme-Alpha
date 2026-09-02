"use client";

import { useEffect, useRef, useState, Children } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

interface RevealSectionProps {
  children: React.ReactNode;
  stagger?: number;
}

/**
 * 简单的渐显动画包装
 * 当组件滚动进入视口时，子元素依次渐显
 */
export function RevealSection({ children, stagger = 100 }: RevealSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (reducedMotion) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
        }
      },
      { threshold: 0.1 }
    );

    if (ref.current) {
      observer.observe(ref.current);
    }

    return () => observer.disconnect();
  }, [reducedMotion]);

  const childArray = Children.toArray(children);

  return (
    <div ref={ref}>
      {childArray.map((child, index) => (
        <div
          key={index}
          style={{
            opacity: reducedMotion ? 1 : isVisible ? 1 : 0,
            transform: reducedMotion ? "none" : isVisible ? "translateY(0)" : "translateY(20px)",
            transition: reducedMotion
              ? "none"
              : `opacity 0.6s ease-out ${index * stagger}ms, transform 0.6s ease-out ${index * stagger}ms`,
          }}
        >
          {child}
        </div>
      ))}
    </div>
  );
}
