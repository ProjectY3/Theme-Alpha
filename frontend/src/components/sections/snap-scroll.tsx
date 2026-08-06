"use client";

import { useEffect } from "react";
import { createSnapScrollController } from "./snap-scroll-controller.mjs";

const HERO_ID = "section-themes";
const DASHBOARD_ENTRY_ID = "section-report";

/**
 * 区块吸附滚动控制器。
 * 不是匀速连续滚动，而是：滚动停下后，判断当前滚动位置离哪个区块更近，
 * 过了临界点(约半屏)就平滑加速吸附到目标区块居中。
 *
 * 注意：第一屏(主题3D)的滚轮被 CameraRig 拦截控制相机，
 * 只有当 3D 已拉到全景、滚轮事件冒泡到 window 时，这里才会接管吸附。
 */
export function SnapScroll() {
  useEffect(() => {
    const controller = createSnapScrollController({
      now: () => Date.now(),
      getScrollY: () => window.scrollY,
      getOffsets: () => {
        const hero = document.getElementById(HERO_ID);
        const entry = document.getElementById(DASHBOARD_ENTRY_ID);
        return {
          start: hero?.offsetTop ?? 0,
          end: entry?.offsetTop ?? 0,
        };
      },
      scrollTo: (options: ScrollToOptions) => window.scrollTo(options),
      setTimer: (callback: () => void, delay: number) => window.setTimeout(callback, delay),
      clearTimer: (timer: number) => window.clearTimeout(timer),
    });

    const onScroll = () => controller.onScroll();
    const onWheel = (event: WheelEvent) => controller.onWheel(event.deltaY);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onWheel);
      controller.dispose();
    };
  }, []);

  return null;
}
