'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text, Billboard } from '@react-three/drei';
import * as THREE from 'three';

interface AINodeProps {
  position: [number, number, number];
  label: string;
  color?: string;
  size?: number;
  hasIndicator?: boolean;
  labelColor?: string;
  /** 是否显示装饰轨道环（恒星 true，卫星 false） */
  showRings?: boolean;
  onClick?: () => void;
  onHoverChange?: (hovered: boolean) => void;
}

/**
 * 软渐变圆形贴图：5 段 alpha stop，平滑过渡无硬边
 */
function createSoftGlowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Texture();
  const cx = size / 2;
  const gradient = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.12, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.32, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(0.85, 'rgba(255,255,255,0.025)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 菲涅尔着色器：球体中心实色，silhouette 边缘 alpha 渐变到 0
 * 让球体跟外面的光晕无缝融合，看不出多边形轮廓
 */
const FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRESNEL_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uIntensity;
  void main() {
    vec3 viewDir = normalize(vViewPosition);
    float facing = max(0.0, dot(viewDir, vNormal));
    // bodyAlpha: 1 center, 0 silhouette；pow 让中心更稳定饱满
    float bodyAlpha = pow(facing, uPower);
    vec3 col = uColor * uIntensity * (0.55 + 0.45 * bodyAlpha);
    gl_FragColor = vec4(col, bodyAlpha);
  }
`;

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223;
    return (state >>> 0) / 4294967296;
  };
}

export function AINode({
  position,
  label,
  color = '#ffffff',
  size = 0.5,
  hasIndicator = false,
  labelColor = '#ffffff',
  showRings = true,
  onClick,
  onHoverChange,
}: AINodeProps) {
  const groupRef = useRef<THREE.Group>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const innerGlowMatRef = useRef<THREE.SpriteMaterial>(null);
  const outerGlowMatRef = useRef<THREE.SpriteMaterial>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    onHoverChange?.(hovered);
  }, [hovered, onHoverChange]);

  const randomSeed = useMemo(
    () => hashSeed(`${label}:${position.join(',')}`),
    [label, position]
  );
  const phase = useMemo(() => seededRandom(randomSeed)() * Math.PI * 2, [randomSeed]);
  const glowTexture = useMemo(() => createSoftGlowTexture(), []);

  // 菲涅尔 uniforms — color 变化时重建
  const fresnelUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uPower: { value: 1.6 },
      uIntensity: { value: 0.65 },
    }),
    [color]
  );

  const indicatorPos = useMemo<[number, number, number]>(() => {
    const rand = seededRandom(randomSeed + 17);
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 1.02;
    return [
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.sin(phi) * Math.sin(theta),
      r * Math.cos(phi),
    ];
  }, [randomSeed]);

  const scaleTarget = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => glowTexture.dispose();
  }, [glowTexture]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    if (groupRef.current) {
      groupRef.current.position.y = position[1] + Math.sin(t + phase) * 0.1;
      const target = hovered ? 1.2 : 1;
      scaleTarget.set(target, target, target);
      groupRef.current.scale.lerp(scaleTarget, 0.1);
    }

    if (coreRef.current) {
      coreRef.current.rotation.y += delta * 0.2;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.x += delta * 0.3;
      ring1Ref.current.rotation.y += delta * 0.15;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z += delta * 0.4;
      ring2Ref.current.rotation.x -= delta * 0.2;
    }

    // 内层 sprite 光晕：呼吸 + hover 加强（已调暗）
    if (innerGlowMatRef.current) {
      const breath = 0.92 + 0.08 * Math.sin(t * 1.8 + phase);
      const target = (hovered ? 0.55 : 0.38) * breath;
      innerGlowMatRef.current.opacity = THREE.MathUtils.lerp(
        innerGlowMatRef.current.opacity,
        target,
        0.12,
      );
    }
    // 外层 sprite 光晕（已调暗）
    if (outerGlowMatRef.current) {
      const breath = 0.88 + 0.12 * Math.sin(t * 1.2 + phase * 1.3);
      const target = (hovered ? 0.32 : 0.18) * breath;
      outerGlowMatRef.current.opacity = THREE.MathUtils.lerp(
        outerGlowMatRef.current.opacity,
        target,
        0.1,
      );
    }
  });

  return (
    <group
      ref={groupRef}
      position={position}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      <group scale={size}>
        {/* === 核心球（菲涅尔着色，silhouette alpha 渐变到 0） === */}
        <mesh ref={coreRef}>
          <sphereGeometry args={[1, 48, 48]} />
          <shaderMaterial
            uniforms={fresnelUniforms}
            vertexShader={FRESNEL_VERT}
            fragmentShader={FRESNEL_FRAG}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>

        {/* === 内层 sprite 软光晕（已调暗） === */}
        <sprite scale={[2.2, 2.2, 1]} renderOrder={1} raycast={() => null}>
          <spriteMaterial
            ref={innerGlowMatRef}
            map={glowTexture}
            color={color}
            transparent
            opacity={0.38}
            depthWrite={false}
            depthTest={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>

        {/* === 外层 sprite 软光晕（缩小并禁用 raycast） === */}
        <sprite scale={[3.5, 3.5, 1]} renderOrder={0} raycast={() => null}>
          <spriteMaterial
            ref={outerGlowMatRef}
            map={glowTexture}
            color={color}
            transparent
            opacity={0.18}
            depthWrite={false}
            depthTest={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>

        {/* === 装饰轨道环（仅恒星显示） === */}
        {showRings && (
          <>
            <mesh ref={ring1Ref} rotation={[Math.PI / 3, 0, Math.PI / 4]}>
              <torusGeometry args={[1.6, 0.012, 8, 64]} />
              <meshBasicMaterial color={color} transparent opacity={0.45} />
            </mesh>

            <mesh ref={ring2Ref} rotation={[Math.PI / 6, Math.PI / 3, 0]}>
              <torusGeometry args={[2, 0.008, 8, 64]} />
              <meshBasicMaterial color={color} transparent opacity={0.3} />
            </mesh>
          </>
        )}

        {hasIndicator && (
          <mesh position={indicatorPos}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
          </mesh>
        )}

      </group>

      <Billboard
        position={[0, size * 1.8, 0]}
        follow
        lockX={false}
        lockY={false}
        lockZ={false}
      >
        <Text
          fontSize={size * 0.4}
          color={labelColor}
          outlineWidth={0.012}
          outlineColor="#000000"
          anchorX="center"
          anchorY="middle"
        >
          {label}
        </Text>
      </Billboard>
    </group>
  );
}
