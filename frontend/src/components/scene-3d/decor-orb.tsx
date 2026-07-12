"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";

interface DecorOrbProps {
  position: [number, number, number];
  color: string;
  size?: number;
}

export function DecorOrb({ position, color, size = 0.4 }: DecorOrbProps) {
  const ref = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.15;
  });

  return (
    <Float speed={1} rotationIntensity={0.2} floatIntensity={0.4}>
      <mesh ref={ref} position={position} scale={size}>
        <sphereGeometry args={[1, 12, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          roughness={0.5}
          transparent
          opacity={0.7}
        />
      </mesh>
    </Float>
  );
}
