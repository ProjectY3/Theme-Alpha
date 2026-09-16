'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Billboard, Text } from '@react-three/drei';
import * as THREE from 'three';
import {
  shouldStartHeroActivation,
  type HeroActivationInput,
} from './hero-interaction';

export type AINodeKind = "core" | "stage";

const STAGE_LABEL_FONT_SCALE = 0.3;
const CORE_LABEL_FONT_SCALE = 0.22;

interface AINodeProps {
  position: [number, number, number];
  label: string;
  color?: string;
  size?: number;
  kind?: AINodeKind;
  hasIndicator?: boolean;
  labelColor?: string;
  /** Retained for compatibility with the archived galaxy component. */
  showRings?: boolean;
  onClick?: (input: HeroActivationInput) => void;
  onHoverChange?: (hovered: boolean) => void;
  onPressChange?: (pressed: boolean) => void;
  active?: boolean;
  pressed?: boolean;
}

function createSoftGlowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Texture();
  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.16, 'rgba(255,255,255,0.7)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.24)');
  gradient.addColorStop(0.74, 'rgba(255,255,255,0.045)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

const RIM_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const RIM_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  uniform vec3 uColor;
  uniform float uPower;
  void main() {
    vec3 viewDirection = normalize(vViewPosition);
    float facing = max(0.0, dot(viewDirection, vNormal));
    float rim = pow(1.0 - facing, uPower);
    float alpha = 0.08 + rim * 0.52;
    vec3 color = uColor * (0.26 + rim * 1.1);
    gl_FragColor = vec4(color, alpha);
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
  kind = "stage",
  hasIndicator = false,
  labelColor = '#ffffff',
  onClick,
  onHoverChange,
  onPressChange,
  active = false,
  pressed = false,
}: AINodeProps) {
  const isNarrowViewport = useThree((state) => state.size.width < 768);
  const groupRef = useRef<THREE.Group>(null);
  const moduleShellRef = useRef<THREE.Mesh>(null);
  const innerCoreRef = useRef<THREE.Mesh>(null);
  const wireframeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const innerCoreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const structureRingRef = useRef<THREE.Mesh>(null);
  const innerGlowMatRef = useRef<THREE.SpriteMaterial>(null);
  const outerGlowMatRef = useRef<THREE.SpriteMaterial>(null);
  const onHoverChangeRef = useRef(onHoverChange);
  const onPressChangeRef = useRef(onPressChange);
  const hoverOwnedRef = useRef(false);
  const pressOwnedRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  const randomSeed = useMemo(
    () => hashSeed(`${label}:${position.join(',')}`),
    [label, position],
  );
  const phase = useMemo(() => seededRandom(randomSeed)() * Math.PI * 2, [randomSeed]);
  const glowTexture = useMemo(() => createSoftGlowTexture(), []);
  const rimUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uPower: { value: 2.1 },
    }),
    [color],
  );
  const indicatorPosition = useMemo<[number, number, number]>(() => {
    const random = seededRandom(randomSeed + 17);
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 1.02;
    return [
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
    ];
  }, [randomSeed]);
  const scaleTarget = useMemo(() => new THREE.Vector3(), []);
  const labelFontScale =
    kind === "core" ? CORE_LABEL_FONT_SCALE : STAGE_LABEL_FONT_SCALE;
  const labelPosition: [number, number, number] =
    kind === "core"
      ? [size * 0.45, size * 1.5, 0]
      : [0, size * 1.65, 0];

  useEffect(() => {
    onHoverChangeRef.current = onHoverChange;
  }, [onHoverChange]);
  useEffect(() => {
    onPressChangeRef.current = onPressChange;
  }, [onPressChange]);
  useEffect(() => () => glowTexture.dispose(), [glowTexture]);
  useEffect(() => () => {
    document.body.style.cursor = 'auto';
  }, []);
  useEffect(() => () => {
    if (hoverOwnedRef.current) {
      hoverOwnedRef.current = false;
      onHoverChangeRef.current?.(false);
    }
    if (pressOwnedRef.current) {
      pressOwnedRef.current = false;
      onPressChangeRef.current?.(false);
    }
  }, []);
  useEffect(() => {
    if (isNarrowViewport && hoverOwnedRef.current) {
      setHovered(false);
      hoverOwnedRef.current = false;
      onHoverChangeRef.current?.(false);
      document.body.style.cursor = 'auto';
    }
  }, [hovered, isNarrowViewport]);
  useEffect(() => {
    if (isNarrowViewport && pressOwnedRef.current) {
      pressOwnedRef.current = false;
      onPressChangeRef.current?.(false);
    }
  }, [isNarrowViewport]);

  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;
    const emphasized = active || hovered || pressed;
    const compactTactile = size < 0.9;
    const hoverScale = compactTactile ? 1.16 : 1.1;
    const pressedScale = compactTactile ? 1.08 : 1.04;
    if (groupRef.current) {
      groupRef.current.position.y = position[1] + Math.sin(time + phase) * 0.04;
      const target = pressed ? pressedScale : emphasized ? hoverScale : 1;
      scaleTarget.set(target, target, target);
      groupRef.current.scale.lerp(scaleTarget, 0.1);
    }
    if (moduleShellRef.current) moduleShellRef.current.rotation.y += delta * 0.12;
    if (innerCoreRef.current) innerCoreRef.current.rotation.y -= delta * 0.18;
    if (wireframeMatRef.current) {
      const wireOpacity = pressed ? (compactTactile ? 0.4 : 0.34) : emphasized ? (compactTactile ? 0.36 : 0.28) : 0.18;
      wireframeMatRef.current.opacity = THREE.MathUtils.lerp(
        wireframeMatRef.current.opacity,
        wireOpacity,
        0.1,
      );
    }
    if (innerCoreMatRef.current) {
      const coreOpacity = pressed ? (compactTactile ? 0.99 : 0.94) : emphasized ? (compactTactile ? 0.96 : 0.88) : 0.72;
      innerCoreMatRef.current.opacity = THREE.MathUtils.lerp(
        innerCoreMatRef.current.opacity,
        coreOpacity,
        0.1,
      );
    }
    if (structureRingRef.current) {
      structureRingRef.current.rotation.z += delta * 0.12;
    }
    if (innerGlowMatRef.current) {
      const breath = 0.96 + 0.04 * Math.sin(time * 1.4 + phase);
      const innerGlowOpacity = pressed ? (compactTactile ? 0.46 : 0.38) : emphasized ? (compactTactile ? 0.42 : 0.32) : 0.22;
      const target = innerGlowOpacity * breath;
      innerGlowMatRef.current.opacity = THREE.MathUtils.lerp(
        innerGlowMatRef.current.opacity,
        target,
        0.1,
      );
    }
    if (outerGlowMatRef.current) {
      const breath = 0.95 + 0.05 * Math.sin(time + phase * 1.3);
      const outerGlowOpacity = pressed ? (compactTactile ? 0.27 : 0.2) : emphasized ? (compactTactile ? 0.23 : 0.16) : 0.08;
      const target = outerGlowOpacity * breath;
      outerGlowMatRef.current.opacity = THREE.MathUtils.lerp(
        outerGlowMatRef.current.opacity,
        target,
        0.08,
      );
    }
  });

  return (
    <group
      ref={groupRef}
      position={position}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (!isNarrowViewport && shouldStartHeroActivation({
          kind: "pointer",
          button: event.button,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
        })) {
          pressOwnedRef.current = true;
          onPressChangeRef.current?.(true);
        }
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (pressOwnedRef.current) {
          pressOwnedRef.current = false;
          onPressChangeRef.current?.(false);
        }
      }}
      onPointerCancel={(event) => {
        event.stopPropagation();
        if (pressOwnedRef.current) {
          pressOwnedRef.current = false;
          onPressChangeRef.current?.(false);
        }
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        if (!isNarrowViewport) {
          setHovered(true);
          hoverOwnedRef.current = true;
          onHoverChangeRef.current?.(true);
        }
        if (onClick) {
          document.body.style.cursor = 'pointer';
        } else {
          document.body.style.cursor = 'auto';
        }
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        if (pressOwnedRef.current) {
          pressOwnedRef.current = false;
          onPressChangeRef.current?.(false);
        }
        setHovered(false);
        if (hoverOwnedRef.current) {
          hoverOwnedRef.current = false;
          onHoverChangeRef.current?.(false);
        }
        document.body.style.cursor = 'auto';
      }}
      onClick={onClick ? (event) => {
        event.stopPropagation();
        onClick({
          kind: "pointer",
          button: event.button,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
        });
      } : undefined}
    >
      <group scale={size}>
        <mesh ref={moduleShellRef}>
          <icosahedronGeometry args={[1, 1]} />
          <shaderMaterial
            uniforms={rimUniforms}
            vertexShader={RIM_VERT}
            fragmentShader={RIM_FRAG}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>

        <mesh scale={1.06} raycast={() => null}>
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={wireframeMatRef}
            color={color}
            transparent
            opacity={0.18}
            wireframe
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <mesh ref={innerCoreRef} scale={0.3} raycast={() => null}>
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial
            ref={innerCoreMatRef}
            color={color}
            transparent
            opacity={0.72}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <sprite scale={[1.65, 1.65, 1]} renderOrder={1} raycast={() => null}>
          <spriteMaterial
            ref={innerGlowMatRef}
            map={glowTexture}
            color={color}
            transparent
            opacity={0.22}
            depthWrite={false}
            depthTest={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>

        <sprite scale={[2.35, 2.35, 1]} renderOrder={0} raycast={() => null}>
          <spriteMaterial
            ref={outerGlowMatRef}
            map={glowTexture}
            color={color}
            transparent
            opacity={0.08}
            depthWrite={false}
            depthTest={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>

        {kind === "core" && (
          <mesh
            ref={structureRingRef}
            rotation={[Math.PI / 2.8, 0, Math.PI / 4]}
            raycast={() => null}
          >
            <torusGeometry args={[1.35, 0.014, 6, 48]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={0.34}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        )}

        {hasIndicator && (
          <mesh position={indicatorPosition} raycast={() => null}>
            <sphereGeometry args={[0.1, 12, 12]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
          </mesh>
        )}
      </group>

      {!isNarrowViewport && (
        <Billboard
          position={labelPosition}
          follow
          lockX={false}
          lockY={false}
          lockZ={false}
        >
          <Text
            fontSize={size * labelFontScale}
            color={labelColor}
            outlineWidth={0.012}
            outlineColor="#000000"
            anchorX="center"
            anchorY="middle"
          >
            {label}
          </Text>
        </Billboard>
      )}
    </group>
  );
}
