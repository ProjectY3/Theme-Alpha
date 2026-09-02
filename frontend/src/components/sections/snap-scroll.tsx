"use client";

import { useEffect } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const SECTION_IDS = ["section-themes", "section-report", "section-assistant", "section-signals"];

/**
 * 区块吸附滚动控制器。
 * 不是匀速连续滚动，而是：滚动停下后，判断当前滚动位置离哪个区块更近，
 * 过了临界点(约半屏)就平滑加速吸附到目标区块居中。
 *
 * 注意：第一屏(主题3D)的滚轮被 CameraRig 拦截控制相机，
 * 只有当 3D 已拉到全景、滚轮事件冒泡到 window 时，这里才会接管吸附。
 */
export function SnapScroll() {
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;

    let snapTimer: ReturnType<typeof setTimeout> | null = null;
    let isSnapping = false;
    let lastWheelTime = 0;

    const getSectionTops = () =>
      SECTION_IDS.map((id) => {
        const el = document.getElementById(id);
        return el ? el.offsetTop : 0;
      });

    const snapToNearest = () => {
      if (isSnapping) return;

      // 如果距离上次滚轮时间太近，说明用户还在滚，不要触发吸附
      if (Date.now() - lastWheelTime < 100) return;

      const tops = getSectionTops();
      const y = window.scrollY;
      const vh = window.innerHeight;

      // 找到当前所在的区块区间 [tops[i], tops[i+1])
      let i = 0;
      for (let k = 0; k < tops.length; k++) {
        if (y >= tops[k] - vh * 0.5) i = k;
      }
      const curTop = tops[i];
      const nextTop = tops[i + 1] ?? curTop;

      // 当前位置在 [curTop, nextTop] 之间的进度
      const range = nextTop - curTop;
      if (range <= 0) return;
      const progress = (y - curTop) / range;

      // 只在过了临界点(40%)时吸附到下一屏，否则什么都不做
      if (progress > 0.4 && i < SECTION_IDS.length - 1) {
        if (Math.abs(y - nextTop) < 4) return; // 已经在目标位置了

        isSnapping = true;
        window.scrollTo({ top: nextTop, behavior: "smooth" });
        setTimeout(() => {
          isSnapping = false;
        }, 650);
      }
      // 没过临界点：不做任何事，让页面停在当前位置
    };

    const onScroll = () => {
      if (snapTimer) clearTimeout(snapTimer);
      // 滚动停止 350ms 后触发吸附判断（确保真的停了）
      snapTimer = setTimeout(snapToNearest, 350);
    };

    const onWheel = () => {
      lastWheelTime = Date.now();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onWheel);
      if (snapTimer) clearTimeout(snapTimer);
    };
  }, [reducedMotion]);

  return null;
}
