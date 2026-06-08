"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface ShapeProps {
  color: string;
  size: number;
}

/* === AI: 20 面体水晶（数据晶体）=== */
function IcosahedronShape({ color, size }: ShapeProps) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.x += delta * 0.25;
      ref.current.rotation.y += delta * 0.35;
    }
  });
  return (
    <mesh ref={ref} scale={size}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.0}
        metalness={0.4}
        roughness={0.2}
        flatShading
      />
    </mesh>
  );
}

/* === 半导体: 扁平芯片 + 顶部 die + 边上 pin === */
function ChipShape({ color, size }: ShapeProps) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.3;
  });

  // 4 个金色引脚位置（前后左右各一对）
  const pinPositions: Array<[number, number, number]> = [];
  for (let i = -1; i <= 1; i += 2) {
    for (let j = -0.5; j <= 0.5; j += 0.5) {
      pinPositions.push([i * 0.95, 0, j * 1.2]);
      pinPositions.push([j * 1.2, 0, i * 0.95]);
    }
  }

  return (
    <group ref={ref} scale={size}>
      {/* 芯片本体 */}
      <mesh>
        <boxGeometry args={[1.6, 0.25, 1.6]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          metalness={0.7}
          roughness={0.3}
        />
      </mesh>
      {/* 顶部 die（晶圆） */}
      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[0.7, 0.08, 0.7]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={color}
          emissiveIntensity={1.4}
          metalness={0.3}
          roughness={0.1}
        />
      </mesh>
      {/* 引脚 */}
      {pinPositions.map((p, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={[0.08, 0.05, 0.08]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/* === 创新药: 胶囊药丸（半白半彩）=== */
function CapsuleShape({ color, size }: ShapeProps) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.z += delta * 0.4;
      ref.current.rotation.x += delta * 0.15;
    }
  });

  return (
    <group ref={ref} scale={size}>
      {/* 半身彩色 */}
      <mesh position={[-0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.5, 0.0, 8, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.9}
          metalness={0.3}
          roughness={0.4}
        />
      </mesh>
      {/* 半身白色 */}
      <mesh position={[0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.5, 0.0, 8, 16]} />
        <meshStandardMaterial
          color="#fafafa"
          emissive="#ffffff"
          emissiveIntensity={0.4}
          metalness={0.2}
          roughness={0.5}
        />
      </mesh>
      {/* 中间连接体 */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.5, 0.5, 0.9, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.7}
          metalness={0.3}
          roughness={0.4}
        />
      </mesh>
    </group>
  );
}

/* === 机器人: 8 面体核心 === */
function OctahedronShape({ color, size }: ShapeProps) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.x += delta * 0.4;
      ref.current.rotation.z += delta * 0.3;
    }
  });
  return (
    <mesh ref={ref} scale={size * 1.1}>
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.1}
        metalness={0.5}
        roughness={0.2}
        flatShading
      />
    </mesh>
  );
}

/* === 默认: 球形 === */
function SphereShape({ color, size }: ShapeProps) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.3;
  });
  return (
    <mesh ref={ref} scale={size}>
      <sphereGeometry args={[1, 24, 24]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.0}
        metalness={0.3}
        roughness={0.25}
      />
    </mesh>
  );
}

/* === 主题→形状映射（按 theme.name 或 display_name 匹配）=== */
function pickShape(themeName: string, displayName: string): string {
  const all = `${themeName} ${displayName}`.toLowerCase();
  if (all.includes("ai") || all.includes("人工智能") || all.includes("智能")) return "icosahedron";
  if (all.includes("半导体") || all.includes("semiconductor") || all.includes("chip") || all.includes("芯片")) return "chip";
  if (all.includes("药") || all.includes("医") || all.includes("pharma") || all.includes("drug") || all.includes("biotech")) return "capsule";
  if (all.includes("机器人") || all.includes("robot")) return "octahedron";
  return "sphere";
}

interface ThemeShapeProps {
  themeName: string;
  displayName: string;
  color: string;
  size: number;
}

export function ThemeShape({ themeName, displayName, color, size }: ThemeShapeProps) {
  const shape = pickShape(themeName, displayName);
  switch (shape) {
    case "icosahedron": return <IcosahedronShape color={color} size={size} />;
    case "chip": return <ChipShape color={color} size={size} />;
    case "capsule": return <CapsuleShape color={color} size={size} />;
    case "octahedron": return <OctahedronShape color={color} size={size} />;
    default: return <SphereShape color={color} size={size} />;
  }
}
