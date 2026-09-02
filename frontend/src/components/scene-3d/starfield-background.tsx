"use client";

import { Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { Galaxy } from "./galaxy";

const DEPTH_BACKGROUND =
  "radial-gradient(ellipse at 58% 42%, #071426 0%, #030914 50%, #01030a 100%)";
const VERTICAL_VIGNETTE =
  "linear-gradient(to bottom, rgba(0,0,0,0.18) 0%, transparent 28%, transparent 68%, rgba(0,0,0,0.48) 100%)";

/**
 * 全局固定星空背景层
 * 使用 Galaxy 组件，静态不旋转
 */
export function StarfieldBackground() {
  const reducedMotion = useReducedMotion();

  if (reducedMotion) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: DEPTH_BACKGROUND,
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none"
      style={{
        background: DEPTH_BACKGROUND,
      }}
    >
      <Canvas
        aria-hidden="true"
        camera={{ position: [0, 3, 12], fov: 60, near: 0.1, far: 300 }}
        dpr={[1, 1.5]}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
        performance={{ min: 0.5 }}
      >
        <fogExp2 attach="fog" args={["#01030a", 0.022]} />
        <ambientLight intensity={0.2} />
        <Galaxy />
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.28} luminanceThreshold={0.6} luminanceSmoothing={0.85} />
        </EffectComposer>
      </Canvas>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{ background: VERTICAL_VIGNETTE }}
      />
    </div>
  );
}
