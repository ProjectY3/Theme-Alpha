'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

function lerp(start: number, end: number, factor: number): number {
  return start + (end - start) * factor;
}

export function RouteAwareCustomCursor() {
  const pathname = usePathname();
  if (pathname === "/") return null;
  return <CustomCursor />;
}

export function CustomCursor() {
  const reducedMotion = useReducedMotion();
  const [isPointerFine, setIsPointerFine] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: fine)').matches : false
  );
  const [isHovering, setIsHovering] = useState<boolean>(false);

  const innerRef = useRef<HTMLDivElement | null>(null);
  const outerRef = useRef<HTMLDivElement | null>(null);

  const mousePos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const outerPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafId = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') return;

    const mq = window.matchMedia('(pointer: fine)');
    const onChange = (e: MediaQueryListEvent) => setIsPointerFine(e.matches);
    mq.addEventListener('change', onChange);

    return () => mq.removeEventListener('change', onChange);
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !isPointerFine) return;

    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = 'none';

    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current.x = e.clientX;
      mousePos.current.y = e.clientY;

      if (innerRef.current) {
        innerRef.current.style.transform = `translate3d(${e.clientX - 6}px, ${e.clientY - 6}px, 0)`;
      }
    };

    const HOVER_SELECTOR = 'button, a, [role="button"], [data-cursor="hover"]';

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest(HOVER_SELECTOR)) {
        setIsHovering(true);
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest(HOVER_SELECTOR)) {
        setIsHovering(false);
      }
    };

    const tick = () => {
      outerPos.current.x = lerp(outerPos.current.x, mousePos.current.x, 0.15);
      outerPos.current.y = lerp(outerPos.current.y, mousePos.current.y, 0.15);

      if (outerRef.current) {
        outerRef.current.style.transform = `translate3d(${outerPos.current.x - 18}px, ${outerPos.current.y - 18}px, 0)`;
      }

      rafId.current = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mouseout', handleMouseOut);
    rafId.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseover', handleMouseOver);
      document.removeEventListener('mouseout', handleMouseOut);
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      document.body.style.cursor = previousCursor;
    };
  }, [isPointerFine, reducedMotion]);

  if (reducedMotion || !isPointerFine) return null;

  return (
    <>
      <div
        ref={innerRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] h-3 w-3 rounded-full bg-white"
        style={{ mixBlendMode: 'difference', willChange: 'transform' }}
        aria-hidden="true"
      />
      <div
        ref={outerRef}
        className={`pointer-events-none fixed left-0 top-0 z-[9999] h-9 w-9 rounded-full border border-white/40 transition-[transform,background-color,scale] duration-200 ease-out ${
          isHovering ? 'scale-[1.6] bg-white/10' : 'scale-100 bg-transparent'
        }`}
        style={{ mixBlendMode: 'difference', willChange: 'transform' }}
        aria-hidden="true"
      />
    </>
  );
}
