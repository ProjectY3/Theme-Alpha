"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { ResearchStage } from "./research-network";

export interface ConnectionItem {
  fromStage?: ResearchStage;
  toStage?: ResearchStage;
  from: [number, number, number];
  to: [number, number, number];
  intensity?: number;
  color?: string;
  primary?: boolean;
}

interface ConnectionsProps {
  connections: ConnectionItem[];
  activeStage?: ResearchStage | null;
}

interface FlowPointLayout {
  connectionIndex: number;
  phase: number;
}

const PRIMARY_POINTS_PER_LINE = 4;
const SECONDARY_POINTS_PER_LINE = 2;
const BASE_FLOW_SPEED = 0.17;
const DEFAULT_LINE_COLOR = "#93c5fd";

function createSoftCircleTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.Texture();
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.38, "rgba(255,255,255,0.55)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function Connections({ connections, activeStage = null }: ConnectionsProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const pointTexture = useMemo(() => createSoftCircleTexture(), []);
  const flowLayout = useMemo<FlowPointLayout[]>(
    () =>
      connections.flatMap((connection, connectionIndex) => {
        const count = connection.primary
          ? PRIMARY_POINTS_PER_LINE
          : SECONDARY_POINTS_PER_LINE;
        return Array.from({ length: count }, (_, pointIndex) => ({
          connectionIndex,
          phase: pointIndex / count + (connectionIndex * 0.11) % 0.45,
        }));
      }),
    [connections],
  );

  const flowGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(flowLayout.length * 3);
    flowLayout.forEach((point, pointIndex) => {
      const connection = connections[point.connectionIndex];
      positions[pointIndex * 3] = connection.from[0];
      positions[pointIndex * 3 + 1] = connection.from[1];
      positions[pointIndex * 3 + 2] = connection.from[2];
    });
    const colors = new Float32Array(flowLayout.length * 3).fill(1);
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, [connections, flowLayout]);

  const flowMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.18,
        map: pointTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        color: 0xffffff,
        sizeAttenuation: true,
        alphaTest: 0.001,
        vertexColors: true,
      }),
    [pointTexture],
  );

  useEffect(() => () => flowGeometry.dispose(), [flowGeometry]);
  useEffect(() => () => flowMaterial.dispose(), [flowMaterial]);
  useEffect(() => () => pointTexture.dispose(), [pointTexture]);

  useFrame((state) => {
    const points = pointsRef.current;
    if (!points) return;
    const positionAttribute = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colorAttribute = points.geometry.getAttribute("color") as THREE.BufferAttribute;
    const positions = positionAttribute.array as Float32Array;
    const colors = colorAttribute.array as Float32Array;
    const time = state.clock.getElapsedTime();

    flowLayout.forEach((point, pointIndex) => {
      const connection = connections[point.connectionIndex];
      const intensity = Math.max(0, Math.min(1, connection.intensity ?? 0.3));
      const speed = 0.75 + intensity * 0.5;
      const progress = (time * BASE_FLOW_SPEED * speed + point.phase) % 1;
      const baseIndex = pointIndex * 3;
      positions[baseIndex] =
        connection.from[0] + (connection.to[0] - connection.from[0]) * progress;
      positions[baseIndex + 1] =
        connection.from[1] + (connection.to[1] - connection.from[1]) * progress;
      positions[baseIndex + 2] =
        connection.from[2] + (connection.to[2] - connection.from[2]) * progress;
      const hasStages = connection.fromStage !== undefined && connection.toStage !== undefined;
      const adjacent =
        activeStage === null ||
        (hasStages &&
          (connection.fromStage === activeStage || connection.toStage === activeStage));
      const brightness = adjacent ? 1 : 0.35;
      colors[baseIndex] = brightness;
      colors[baseIndex + 1] = brightness;
      colors[baseIndex + 2] = brightness;
    });
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
  });

  return (
    <group>
      {connections.map((connection, index) => {
        const intensity = Math.max(0, Math.min(1, connection.intensity ?? 0.3));
        const primaryLineWidth = 1.4 + intensity * 0.8;
        const secondaryLineWidth = 0.45 + intensity * 0.45;
        const primaryOpacity = 0.45 + intensity * 0.25;
        const secondaryOpacity = 0.12 + intensity * 0.12;
        const adjacent =
          activeStage !== null &&
          connection.fromStage !== undefined &&
          connection.toStage !== undefined &&
          (connection.fromStage === activeStage || connection.toStage === activeStage);
        return (
          <Line
            key={index}
            points={[connection.from, connection.to]}
            color={connection.color ?? DEFAULT_LINE_COLOR}
            lineWidth={
              (connection.primary ? primaryLineWidth : secondaryLineWidth) *
              (adjacent ? 1.18 : 1)
            }
            transparent
            opacity={
              Math.min(
                1,
                (connection.primary ? primaryOpacity : secondaryOpacity) *
                  (adjacent ? 1.28 : activeStage ? 0.72 : 1),
              )
            }
            depthWrite={false}
          />
        );
      })}

      {connections.length > 0 && (
        <points ref={pointsRef} geometry={flowGeometry} material={flowMaterial} />
      )}
    </group>
  );
}
