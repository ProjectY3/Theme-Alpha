"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AINode } from "./ai-node";
import { Connections, type ConnectionItem } from "./connections";

export interface Satellite {
  label: string;
  ticker?: string;
  hot?: boolean;
  /** 今日涨跌幅 (%) */
  change_pct?: number;
}

export interface HoveredSatellitePayload {
  label: string;
  change_pct?: number;
  themeName: string;
  themeLabel: string;
  themeColor: string;
}

interface ThemeGalaxyProps {
  position: [number, number, number];
  themeName: string;
  themeLabel: string;
  color: string;
  satellites: Satellite[];
  orbitRadius?: number;
  orbitTilt?: [number, number, number];
  rotationSpeed?: number;
  onSunClick?: () => void;
  onSatelliteClick?: (label: string) => void;
  onSatelliteHover?: (payload: HoveredSatellitePayload | null) => void;
}

function placeSatellites(count: number, radius: number): Array<[number, number, number]> {
  const positions: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const elevation = Math.sin(i * 1.7) * 0.4;
    positions.push([
      Math.cos(angle) * radius,
      elevation,
      Math.sin(angle) * radius,
    ]);
  }
  return positions;
}

/**
 * 涨跌幅 → 体积倍率
 * 0% (持平)   → 1.0x（最小，作为基准）
 * ±5%         → 1.3x
 * ±10% (涨/跌停) → 1.6x
 * 涨跌都放大，方向只通过文字色区分
 */
function changeToSizeMul(change?: number): number {
  if (change === undefined) return 1;
  const mag = Math.min(10, Math.abs(change));
  return 1 + mag * 0.06;
}

function formatChange(c?: number): string {
  if (c === undefined) return "";
  const sign = c >= 0 ? "+" : "";
  return `${sign}${c.toFixed(2)}%`;
}

/** A 股惯例：涨红跌绿（用于文字色） */
function changeLabelColor(c?: number): string {
  if (c === undefined || Math.abs(c) < 0.5) return "#ffffff";
  return c > 0 ? "#fda4af" : "#86efac";
}

/** 连线 intensity = |change_pct|/10（资金活跃度代理，未来接 volume） */
function changeIntensity(c?: number): number {
  if (c === undefined) return 0.2;
  return Math.max(0.1, Math.min(1, Math.abs(c) / 10));
}

export function ThemeGalaxy({
  position,
  themeName,
  themeLabel,
  color,
  satellites,
  orbitRadius = 4.5,
  orbitTilt = [0.3, 0, 0.15],
  rotationSpeed = 0.06,
  onSunClick,
  onSatelliteClick,
  onSatelliteHover,
}: ThemeGalaxyProps) {
  const orbitRef = useRef<THREE.Group>(null);

  const satPositions = useMemo(
    () => placeSatellites(satellites.length, orbitRadius),
    [satellites.length, orbitRadius]
  );

  const connections: ConnectionItem[] = useMemo(
    () =>
      satPositions.map((p, i) => ({
        from: [0, 0, 0] as [number, number, number],
        to: p,
        intensity: changeIntensity(satellites[i]?.change_pct),
      })),
    [satPositions, satellites]
  );

  useFrame((_, delta) => {
    if (orbitRef.current) {
      orbitRef.current.rotation.y += delta * rotationSpeed;
    }
  });

  return (
    <group position={position}>
      {/* 中心恒星：保留主题色 + 轨道环（突出主体地位） */}
      <AINode
        position={[0, 0, 0]}
        label={themeLabel}
        color={color}
        size={1.2}
        hasIndicator
        showRings
        onClick={onSunClick}
      />

      {/* 倾斜轨道面 */}
      <group rotation={orbitTilt}>
        <group ref={orbitRef}>
          {satellites.map((sat, i) => {
            const sizeMul = changeToSizeMul(sat.change_pct);
            const changeStr = formatChange(sat.change_pct);
            const fullLabel = changeStr ? `${sat.label}  ${changeStr}` : sat.label;
            return (
              <AINode
                key={sat.label + i}
                position={satPositions[i]}
                label={fullLabel}
                labelColor={changeLabelColor(sat.change_pct)}
                color={color}
                size={0.32 * sizeMul}
                hasIndicator={!!sat.hot}
                showRings={false}
                onClick={() => onSatelliteClick?.(sat.label)}
                onHoverChange={(hovered) => {
                  if (hovered) {
                    onSatelliteHover?.({
                      label: sat.label,
                      change_pct: sat.change_pct,
                      themeName,
                      themeLabel,
                      themeColor: color,
                    });
                  } else {
                    onSatelliteHover?.(null);
                  }
                }}
              />
            );
          })}

          <Connections connections={connections} />
        </group>
      </group>
    </group>
  );
}
