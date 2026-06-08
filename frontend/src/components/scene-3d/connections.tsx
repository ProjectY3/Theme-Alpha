"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";

export interface ConnectionItem {
  from: [number, number, number];
  to: [number, number, number];
  /** 0..1 — 驱动线条粗细 + 数据流速度 + 光点亮度（建议接 |change_pct|/10 或 volume 归一化） */
  intensity?: number;
  /** 线条颜色，默认淡蓝 */
  color?: string;
}

interface ConnectionsProps {
  connections: ConnectionItem[];
}

const POINTS_PER_LINE = 2;
const BASE_FLOW_SPEED = 0.15;
const DEFAULT_LINE_COLOR = "#93c5fd";

function createSoftCircleTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.Texture();
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.55)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function Connections({ connections }: ConnectionsProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const pointTexture = useMemo(() => createSoftCircleTexture(), []);

  // 数据流光点：所有线段共用一个 Points buffer，每光点带 speed multiplier
  const flowGeometry = useMemo(() => {
    const totalPoints = connections.length * POINTS_PER_LINE;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(totalPoints * 3);
    for (let i = 0; i < connections.length; i++) {
      const c = connections[i];
      for (let j = 0; j < POINTS_PER_LINE; j++) {
        const idx = i * POINTS_PER_LINE + j;
        const t = j / POINTS_PER_LINE;
        positions[idx * 3 + 0] = c.from[0] + (c.to[0] - c.from[0]) * t;
        positions[idx * 3 + 1] = c.from[1] + (c.to[1] - c.from[1]) * t;
        positions[idx * 3 + 2] = c.from[2] + (c.to[2] - c.from[2]) * t;
      }
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geometry;
  }, [connections]);

  // 每条线的光点 offset + speed multiplier
  const flowMeta = useMemo(() => {
    const offsets = new Float32Array(connections.length * POINTS_PER_LINE);
    const speeds = new Float32Array(connections.length * POINTS_PER_LINE);
    for (let i = 0; i < connections.length; i++) {
      const intensity = Math.max(0, Math.min(1, connections[i].intensity ?? 0.3));
      // 速度倍率：低活跃 0.4x，高活跃 2.4x
      const speedMul = 0.4 + intensity * 2.0;
      for (let j = 0; j < POINTS_PER_LINE; j++) {
        const idx = i * POINTS_PER_LINE + j;
        offsets[idx] = j / POINTS_PER_LINE + (i * 0.13) % 0.5;
        speeds[idx] = speedMul;
      }
    }
    return { offsets, speeds };
  }, [connections]);

  const flowMaterial = useMemo(() => {
    return new THREE.PointsMaterial({
      size: 0.22,
      map: pointTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xffffff,
      sizeAttenuation: true,
      alphaTest: 0.001,
    });
  }, [pointTexture]);

  useFrame((state) => {
    const points = pointsRef.current;
    if (!points) return;
    const time = state.clock.getElapsedTime();
    const positionAttr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const positions = positionAttr.array as Float32Array;
    const { offsets, speeds } = flowMeta;

    for (let i = 0; i < connections.length; i++) {
      const c = connections[i];
      const fx = c.from[0];
      const fy = c.from[1];
      const fz = c.from[2];
      const dx = c.to[0] - fx;
      const dy = c.to[1] - fy;
      const dz = c.to[2] - fz;
      for (let j = 0; j < POINTS_PER_LINE; j++) {
        const idx = i * POINTS_PER_LINE + j;
        const offset = offsets[idx];
        const speed = speeds[idx];
        const t = (time * BASE_FLOW_SPEED * speed + offset) % 1;
        const baseIdx = idx * 3;
        positions[baseIdx + 0] = fx + dx * t;
        positions[baseIdx + 1] = fy + dy * t;
        positions[baseIdx + 2] = fz + dz * t;
      }
    }

    positionAttr.needsUpdate = true;
  });

  return (
    <group>
      {/* 每条连线独立渲染：drei Line 支持 lineWidth (像素) */}
      {connections.map((c, i) => {
        const intensity = Math.max(0, Math.min(1, c.intensity ?? 0.3));
        const lineWidth = 0.4 + intensity * 2.4; // 0.4 ~ 2.8 px
        const opacity = 0.18 + intensity * 0.4;  // 越活跃越显眼
        return (
          <Line
            key={i}
            points={[c.from, c.to]}
            color={c.color ?? DEFAULT_LINE_COLOR}
            lineWidth={lineWidth}
            transparent
            opacity={opacity}
            depthWrite={false}
          />
        );
      })}

      {/* 资金流光点：单 Points 渲染所有点 */}
      <points ref={pointsRef} geometry={flowGeometry} material={flowMaterial} />
    </group>
  );
}
