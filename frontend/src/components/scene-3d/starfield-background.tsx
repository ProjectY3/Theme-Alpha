"use client";

import { Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { Galaxy } from "./galaxy";

/**
 * 全局固定星空背景层
 * 使用 Galaxy 组件，静态不旋转
 */
export function StarfieldBackground() {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none"
      style={{
        background:
          "radial-gradient(ellipse at center, #050510 0%, #020208 70%, #000000 100%)",
      }}
    >
      <Canvas
        camera={{ position: [0, 3, 12], fov: 60, near: 0.1, far: 300 }}
        dpr={[1, 1.5]}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
        performance={{ min: 0.5 }}
      >
        <fogExp2 attach="fog" args={["#000000", 0.012]} />
        <ambientLight intensity={0.3} />
        <Galaxy />
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.4} luminanceThreshold={0.5} luminanceSmoothing={0.75} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
