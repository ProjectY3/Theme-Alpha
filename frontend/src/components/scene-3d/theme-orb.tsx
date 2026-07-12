"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFrame } from "@react-three/fiber";
import { Float, Text } from "@react-three/drei";
import * as THREE from "three";
import { ThemeShape } from "./theme-shape";

interface ThemeOrbProps {
  position: [number, number, number];
  themeName: string;
  displayName: string;
  color: string;
  size?: number;
}

export function ThemeOrb({ position, themeName, displayName, color, size = 0.65 }: ThemeOrbProps) {
  const groupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const router = useRouter();
  const [hovered, setHovered] = useState(false);

  useFrame((_, delta) => {
    if (groupRef.current) {
      const target = hovered ? 1.3 : 1.0;
      const current = groupRef.current.scale.x;
      const next = THREE.MathUtils.lerp(current, target, Math.min(delta * 6, 1));
      groupRef.current.scale.setScalar(next);
    }
    if (haloRef.current) {
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      const targetOpacity = hovered ? 0.6 : 0.22;
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOpacity, Math.min(delta * 8, 1));
    }
  });

  return (
    <Float speed={1.5} rotationIntensity={0.25} floatIntensity={0.6}>
      <group
        ref={groupRef}
        position={position}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
        onClick={(e) => {
          e.stopPropagation();
          router.push(`/themes/${themeName}/ranking`);
        }}
      >
        {/* invisible hitbox — 2.5x bigger click area */}
        <mesh scale={size * 2.5} visible={false}>
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial transparent opacity={0} />
        </mesh>

        {/* outer halo (sphere — works for any inner shape) */}
        <mesh ref={haloRef} scale={size * 1.6}>
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial color={color} transparent opacity={0.22} />
        </mesh>

        {/* theme-specific shape */}
        <ThemeShape themeName={themeName} displayName={displayName} color={color} size={size} />

        <Text
          position={[0, -size * 1.7, 0]}
          fontSize={size * 0.38}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.012}
          outlineColor="#000000"
        >
          {displayName}
        </Text>
      </group>
    </Float>
  );
}
