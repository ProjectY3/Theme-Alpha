"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

function createSoftCircleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.3, "rgba(255,255,255,0.7)");
  gradient.addColorStop(0.6, "rgba(255,255,255,0.18)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223;
    return (state >>> 0) / 4294967296;
  };
}

function generateStarField(count: number, radius: number, colors: string[], seed = 1) {
  const rand = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const colorArr = new Float32Array(count * 3);
  const palette = colors.map((color) => new THREE.Color(color));

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = radius * Math.cbrt(rand());
    const i3 = i * 3;

    positions[i3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i3 + 2] = r * Math.cos(phi);

    const color = palette[Math.floor(rand() * palette.length)];
    colorArr[i3] = color.r;
    colorArr[i3 + 1] = color.g;
    colorArr[i3 + 2] = color.b;
  }

  return { positions, colors: colorArr };
}

function createGeometry(positions: Float32Array, colors: Float32Array, sizes?: Float32Array) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (sizes) geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  return geometry;
}

function generateDataStarGeometry(count: number): THREE.BufferGeometry {
  const rand = seededRandom(7);
  const positions = new Float32Array(count * 3);
  const colorArr = new Float32Array(count * 3);
  const sizeArr = new Float32Array(count);
  const palette = [
    new THREE.Color("#ef4444"),
    new THREE.Color("#f59e0b"),
    new THREE.Color("#fde047"),
    new THREE.Color("#60a5fa"),
    new THREE.Color("#94a3b8"),
  ];

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 12 + rand() * 18;
    const i3 = i * 3;

    positions[i3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i3 + 2] = -2 - rand() * 25;

    const u = rand();
    sizeArr[i] = 0.3 + Math.pow(u, 3) * 2.5;

    let tier = 0;
    if (u > 0.7) tier = 0;
    else if (u > 0.5) tier = 1;
    else if (u > 0.3) tier = 2;
    else if (u > 0.1) tier = 3;
    else tier = 4;

    const color = palette[tier];
    colorArr[i3] = color.r;
    colorArr[i3 + 1] = color.g;
    colorArr[i3 + 2] = color.b;
  }

  return createGeometry(positions, colorArr, sizeArr);
}

interface StarLayerProps {
  count: number;
  radius: number;
  size: number;
  colors: string[];
  opacity?: number;
  twinkle?: boolean;
  seed?: number;
  texture: THREE.CanvasTexture;
}

function StarLayer({
  count,
  radius,
  size,
  colors,
  opacity = 0.85,
  twinkle = false,
  seed = 1,
  texture,
}: StarLayerProps) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const data = useMemo(() => generateStarField(count, radius, colors, seed), [count, radius, colors, seed]);
  const geometry = useMemo(() => createGeometry(data.positions, data.colors), [data]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    if (twinkle && matRef.current) {
      matRef.current.opacity = opacity * (0.75 + Math.sin(clock.elapsedTime * 1.3) * 0.18);
    }
  });

  return (
    <points geometry={geometry}>
      <pointsMaterial
        ref={matRef}
        size={size}
        sizeAttenuation
        vertexColors
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        map={texture}
      />
    </points>
  );
}

interface DataStarsProps {
  count: number;
  texture: THREE.CanvasTexture;
}

function DataStars({ count, texture }: DataStarsProps) {
  const matRef = useRef<THREE.PointsMaterial>(null);
  const geometry = useMemo(() => generateDataStarGeometry(count), [count]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    if (matRef.current) {
      matRef.current.opacity = 0.85 + Math.sin(clock.elapsedTime * 0.8) * 0.1;
    }
  });

  return (
    <points geometry={geometry}>
      <pointsMaterial
        ref={matRef}
        size={1.0}
        sizeAttenuation
        vertexColors
        transparent
        opacity={0.9}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        map={texture}
      />
    </points>
  );
}

export function Universe() {
  const texture = useMemo(() => createSoftCircleTexture(), []);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      <StarLayer
        count={6000}
        radius={150}
        size={0.35}
        opacity={0.5}
        colors={["#ffffff", "#f0f4ff", "#fff8f0"]}
        seed={11}
        texture={texture}
      />
      <StarLayer
        count={1800}
        radius={85}
        size={0.6}
        opacity={0.8}
        colors={["#ffffff", "#ffffff", "#e8efff", "#fff4e8"]}
        twinkle
        seed={37}
        texture={texture}
      />
      <StarLayer
        count={300}
        radius={45}
        size={1.0}
        opacity={0.95}
        colors={["#ffffff", "#ffffff", "#ffffff", "#dde7ff", "#fff0dd"]}
        twinkle
        seed={73}
        texture={texture}
      />
      <DataStars count={91} texture={texture} />
    </group>
  );
}
