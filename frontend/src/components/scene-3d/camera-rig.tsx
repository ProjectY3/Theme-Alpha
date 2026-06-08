"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

export interface GalaxyPose {
  pos: [number, number, number];
  target: [number, number, number];
}

interface CameraRigProps {
  galaxyPoses: GalaxyPose[];
  galaxyPositions: Array<[number, number, number]>;
  overviewPose: GalaxyPose;
  initialFocus?: number;
  initialZoomT?: number;
  /** 改变此值（递增）触发 reset 到 initialFocus + initialZoomT */
  resetSignal?: number;
}

export function CameraRig({
  galaxyPoses,
  galaxyPositions,
  overviewPose,
  initialFocus = 0,
  initialZoomT = 0.45,
  resetSignal = 0,
}: CameraRigProps) {
  const { camera } = useThree();

  const focusIdx = useRef(initialFocus);
  const zoomT = useRef(initialZoomT);
  const hoveredIdx = useRef(-1);

  const mouse = useRef({ ndcX: 0, ndcY: 0 });

  const tmpVec = useMemo(() => new THREE.Vector3(), []);
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const lookSmooth = useMemo(
    () => new THREE.Vector3(...overviewPose.target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const galaxyVec3s = useMemo(
    () => galaxyPositions.map((p) => new THREE.Vector3(...p)),
    [galaxyPositions]
  );
  const poseVec3 = useMemo(
    () =>
      galaxyPoses.map((p) => ({
        pos: new THREE.Vector3(...p.pos),
        target: new THREE.Vector3(...p.target),
      })),
    [galaxyPoses]
  );
  const overviewVec3 = useMemo(
    () => ({
      pos: new THREE.Vector3(...overviewPose.pos),
      target: new THREE.Vector3(...overviewPose.target),
    }),
    [overviewPose]
  );

  // resetSignal 变化时复位
  useEffect(() => {
    if (resetSignal === 0) return;
    focusIdx.current = initialFocus;
    zoomT.current = initialZoomT;
  }, [resetSignal, initialFocus, initialZoomT]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.ndcX = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.current.ndcY = -((e.clientY / window.innerHeight) * 2 - 1);
    };

    const onWheel = (e: WheelEvent) => {
      // 只在页面位于顶部时拦截 wheel；否则让页面自然滚动
      if (window.scrollY > 0) return;

      // 已到全景边界 + 滚轮向下：释放给页面
      if (e.deltaY > 0 && zoomT.current >= 0.999) return;

      // 已到聚焦极限 + 滚轮向上 + 没悬停其他星系：拦截但不动
      if (e.deltaY < 0 && zoomT.current <= 0.001) {
        // 只有鼠标悬停的是【其他】星系且 zoomT 还有空间允许切换时才切；
        // 否则锁死在当前位置，避免跳回初始视角
        e.preventDefault();
        return;
      }

      e.preventDefault();

      const sensitivity = 0.0009;

      if (e.deltaY < 0) {
        // ===== 滚轮向上：放大推进 =====
        // 仅在尚未深度聚焦时（zoomT > 0.4）允许切换 focus，避免深聚焦后误跳
        const canSwitchFocus = zoomT.current > 0.4;
        if (
          canSwitchFocus &&
          hoveredIdx.current >= 0 &&
          hoveredIdx.current !== focusIdx.current
        ) {
          focusIdx.current = hoveredIdx.current;
        }
        zoomT.current = Math.max(0, zoomT.current + e.deltaY * sensitivity);
      } else {
        // ===== 滚轮向下：拉远 =====
        zoomT.current = Math.min(1, zoomT.current + e.deltaY * sensitivity);
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("wheel", onWheel);
    };
  }, []);

  useFrame((_, delta) => {
    // ===== 鼠标悬停命中检测（屏幕空间最近距离 + 过滤相机后方/远超画面外） =====
    let closestIdx = -1;
    let closestDist = 0.4;
    for (let i = 0; i < galaxyVec3s.length; i++) {
      tmpVec.copy(galaxyVec3s[i]).project(camera);
      // tmpVec.z > 1 → 物体在相机后方（perspective divide 后的 NDC 深度 > 1）
      // |x|/|y| > 1.2 → 远超画面外，悬停无意义
      if (tmpVec.z > 1 || tmpVec.z < -1) continue;
      if (Math.abs(tmpVec.x) > 1.2 || Math.abs(tmpVec.y) > 1.2) continue;

      const dx = tmpVec.x - mouse.current.ndcX;
      const dy = tmpVec.y - mouse.current.ndcY;
      const d = Math.hypot(dx, dy);
      if (d < closestDist) {
        closestDist = d;
        closestIdx = i;
      }
    }
    hoveredIdx.current = closestIdx;

    // ===== 计算理想相机姿态 =====
    const focused = poseVec3[focusIdx.current];
    desiredPos.lerpVectors(focused.pos, overviewVec3.pos, zoomT.current);
    const desiredLook = focused.target.clone().lerp(overviewVec3.target, zoomT.current);

    // 鼠标视差
    const parallaxScale = 1 - zoomT.current * 0.5;
    desiredLook.x += mouse.current.ndcX * 1.5 * parallaxScale;
    desiredLook.y += mouse.current.ndcY * 0.8 * parallaxScale;

    // 平滑跟随
    const lerpRate = Math.min(delta * 4.5, 1);
    camera.position.lerp(desiredPos, lerpRate);
    lookSmooth.lerp(desiredLook, lerpRate);
    camera.lookAt(lookSmooth);
  });

  return null;
}
