"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { Theme } from "@/lib/api";
import { ThemeGalaxy } from "./theme-galaxy";
import { CameraRig, type GalaxyPose } from "./camera-rig";
import { CapsuleBar } from "./glass-controls";
import { LiveClock } from "./live-clock";

interface Hero3DProps {
  themes: Theme[];
}

interface SatelliteSeed {
  label: string;
  hot?: boolean;
}

interface ThemeGalaxyConfig {
  themeName: string;
  themeLabel: string;
  color: string;
  position: [number, number, number];
  orbitTilt: [number, number, number];
  satellites: SatelliteSeed[];
}

const THEME_GALAXIES: ThemeGalaxyConfig[] = [
  {
    themeName: "AI",
    themeLabel: "AI 主题",
    color: "#a5d8ff",
    position: [0, 0, -2],          // 居中前景
    orbitTilt: [0.25, 0, 0.1],
    satellites: [
      { label: "NVDA", hot: true },
      { label: "中际旭创", hot: true },
      { label: "寒武纪", hot: false },
      { label: "工业富联", hot: false },
    ],
  },
  {
    themeName: "medical",
    themeLabel: "医疗主题",
    color: "#fbcfe8",
    position: [-13, 5, -8],        // 左上前景，X/Y 拉开但 Z 浅
    orbitTilt: [-0.4, 0, -0.2],
    satellites: [
      { label: "恒瑞医药", hot: true },
      { label: "迈瑞医疗", hot: false },
      { label: "药明康德", hot: false },
      { label: "百济神州", hot: false },
    ],
  },
  {
    themeName: "robotics",
    themeLabel: "机器人主题",
    color: "#c4b5fd",
    position: [12, -4, -12],       // 右下前景，开屏可见
    orbitTilt: [0.55, 0, 0.3],
    satellites: [
      { label: "汇川技术", hot: true },
      { label: "埃斯顿", hot: false },
      { label: "绿的谐波", hot: false },
      { label: "拓斯达", hot: false },
    ],
  },
];

const GALAXY_POSES: GalaxyPose[] = [
  { pos: [0, 1, 4], target: [0, 0, -2] },          // AI 贴近
  { pos: [-13, 6, -1], target: [-13, 5, -8] },     // 医疗 贴近
  { pos: [12, -3, -5], target: [12, -4, -12] },    // 机器人 贴近
];

const OVERVIEW_POSE: GalaxyPose = {
  pos: [0, 4, 18],
  target: [0, 0, -8],
};

function mockChangePct(stockName: string, refreshSeed: number): number {
  let h = 0;
  const s = `${stockName}:${refreshSeed}`;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  const x = Math.sin(h) * 10000;
  const fract = x - Math.floor(x);
  return fract * 20 - 10;
}

export function Hero3D({ themes }: Hero3DProps) {
  const router = useRouter();

  const [refreshSeed, setRefreshSeed] = useState(1);
  const [resetSignal, setResetSignal] = useState(0);

  const galaxies = useMemo(() => {
    const out = THEME_GALAXIES.map((g) => ({
      ...g,
      satellites: g.satellites.map((s) => ({
        ...s,
        change_pct: mockChangePct(s.label, refreshSeed),
      })),
    }));
    if (themes.length > 0) {
      out[0] = {
        ...out[0],
        themeName: themes[0].name,
        themeLabel: themes[0].display_name,
      };
    }
    return out;
  }, [themes, refreshSeed]);

  const handleCapsuleSelect = (item: string) => {
    if (item === "重置视角") setResetSignal((s) => s + 1);
    else if (item === "刷新行情") setRefreshSeed((s) => s + 1);
    else if (item === "数据看板") {
      window.scrollTo({ top: window.innerHeight, behavior: "smooth" });
    }
  };

  return (
    <div className="relative h-screen w-screen left-1/2 -translate-x-1/2">
      <div className="absolute inset-0 overflow-hidden">
        <Canvas
          camera={{ position: [0, 3, 12], fov: 60, near: 0.1, far: 300 }}
          dpr={[1, 1.5]}
          gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
          performance={{ min: 0.5 }}
          style={{
            background: "transparent",
          }}
        >
          {/* 黑色指数雾化 — 因为星系都在前景，密度调低让全部可见 */}
          <fogExp2 attach="fog" args={["#000000", 0.012]} />

          <ambientLight intensity={0.3} />
          <pointLight position={[0, 5, -10]} intensity={0.6} color="#ffffff" />

          {/* Galaxy 已移至全局 StarfieldBackground */}

          {galaxies.map((g) => (
            <ThemeGalaxy
              key={g.themeName}
              position={g.position}
              themeName={g.themeName}
              themeLabel={g.themeLabel}
              color={g.color}
              orbitTilt={g.orbitTilt}
              satellites={g.satellites}
              onSunClick={() => router.push(`/themes/${g.themeName}/ranking`)}
              onSatelliteClick={(label) => {
                router.push(`/themes/${g.themeName}/ranking`);
                console.log(`Clicked satellite: ${label}`);
              }}
            />
          ))}

          <CameraRig
            galaxyPoses={GALAXY_POSES}
            galaxyPositions={galaxies.map((g) => g.position)}
            overviewPose={OVERVIEW_POSE}
            initialFocus={0}
            initialZoomT={0.45}
            resetSignal={resetSignal}
          />

          <EffectComposer multisampling={0}>
            <Bloom intensity={0.5} luminanceThreshold={0.45} luminanceSmoothing={0.75} />
          </EffectComposer>
        </Canvas>

        {/* 实时时钟 + DEMO 状态灯（右上） */}
        <LiveClock />

        {/* 底部胶囊条 */}
        <CapsuleBar
          items={["重置视角", "刷新行情", "数据看板"]}
          onSelect={handleCapsuleSelect}
        />

        {/* 顶部极简标识（左上，避开右上角的时钟） */}
        <div className="pointer-events-none absolute top-6 left-6 z-30">
          <div>
            <p
              className="font-orbitron text-xs text-white/60 uppercase"
              style={{ letterSpacing: "0.4em" }}
            >
              Theme Alpha · AI Advisor
            </p>
            <p
              className="text-[10px] text-white/30 mt-1"
              style={{ letterSpacing: "0.3em" }}
            >
              主题星系 · 资金流可视化
            </p>
            <p
              className="text-[9px] text-white/20 mt-2 font-mono"
              style={{ letterSpacing: "0.15em" }}
            >
              QUOTE #{refreshSeed} · MOCK FEED
            </p>
          </div>
        </div>

        {/* 底部交互提示 */}
        <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 z-30">
          <p
            className="text-[10px] text-white/40 uppercase animate-pulse"
            style={{ letterSpacing: "0.3em" }}
          >
            Wheel Up · Zoom Into Hover · Wheel Down · Pull Back
          </p>
        </div>
      </div>
    </div>
  );
}
