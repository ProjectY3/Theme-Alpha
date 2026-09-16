"use client";

import {
  Float,
  Icosahedron,
  MeshDistortMaterial,
  PointMaterial,
  Points,
} from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import * as THREE from "three";
import {
  getJawadStageProgress,
  getJawadStageProgressMode,
  getJawadActiveStageSnapshot,
  resolveJawadSphereMotion,
  subscribeToJawadStageProgress,
} from "./jawad-stage-progress";
import {
  resolveJawadSceneFrameloop,
  resolveJawadSphereFrame,
  type JawadSphereFrame,
} from "./jawad-sphere-damping";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const mobileWorldQuery = "(max-width: 47.99rem)";
const DESKTOP_STAR_COUNT = 2200;
const MOBILE_STAR_COUNT = 900;

type StagePose = {
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: number;
  camera: readonly [number, number, number];
  lookAt: readonly [number, number, number];
};

const DESKTOP_STAGE_POSES = {
  hero: { position: [0, 0, 0], rotation: [0.04, -0.18, 0], scale: 1, camera: [0, 0, 6], lookAt: [0, 0, 0] },
  focus: { position: [1.3, 0.12, -0.3], rotation: [0.08, -1.75, 0.04], scale: 0.98, camera: [0.08, -0.03, 5.9], lookAt: [0.08, 0, 0] },
  evidence: { position: [-2.92, 0.08, -0.34], rotation: [-0.04, -4.3, -0.03], scale: 0.95, camera: [-0.05, 0.03, 5.94], lookAt: [-0.05, 0, 0] },
} satisfies Record<string, StagePose>;

const MOBILE_STAGE_POSES = {
  hero: { position: [0.34, 0.9, -0.5], rotation: [0.02, -0.1, 0], scale: 0.72, camera: [0, 0, 6.15], lookAt: [0.08, 0.2, 0] },
  focus: { position: [0.62, 1.15, -0.56], rotation: [0.08, -1.75, -0.08], scale: 0.7, camera: [0.03, -0.02, 6.1], lookAt: [0.08, 0.2, 0] },
  evidence: { position: [-0.22, 2.56, -0.62], rotation: [-0.04, -4.3, -0.03], scale: 0.66, camera: [-0.03, 0.02, 6.12], lookAt: [0.02, 0.2, 0] },
} satisfies Record<string, StagePose>;

function subscribeToReducedMotion(onStoreChange: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useReducedMotion() {
  return useSyncExternalStore(subscribeToReducedMotion, getReducedMotionSnapshot, () => true);
}

function subscribeToMobileWorld(onStoreChange: () => void) {
  const media = window.matchMedia(mobileWorldQuery);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function getMobileWorldSnapshot() {
  return window.matchMedia(mobileWorldQuery).matches;
}

function useMobileWorld() {
  return useSyncExternalStore(subscribeToMobileWorld, getMobileWorldSnapshot, () => false);
}

function subscribeToDocumentVisibility(onStoreChange: () => void) {
  document.addEventListener("visibilitychange", onStoreChange);
  return () => document.removeEventListener("visibilitychange", onStoreChange);
}

function getDocumentVisibilitySnapshot() {
  return document.hidden ? "hidden" as const : "visible" as const;
}

function useDocumentVisibility() {
  return useSyncExternalStore(
    subscribeToDocumentVisibility,
    getDocumentVisibilitySnapshot,
    () => "hidden" as const,
  );
}

function interpolateStageValue(
  hero: number,
  focus: number,
  evidence: number,
  focusProgress: number,
  evidenceProgress: number,
) {
  const focusedValue = THREE.MathUtils.lerp(hero, focus, focusProgress);
  return THREE.MathUtils.lerp(focusedValue, evidence, evidenceProgress);
}

function createStarPositions(count: number) {
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const radius = 4 + Math.random() * 9;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[index * 3 + 2] = radius * Math.cos(phi);
  }
  return positions;
}

function StarPoints({ positions, pointsRef }: { positions: Float32Array; pointsRef?: React.RefObject<THREE.Points | null> }) {
  return (
    <Points ref={pointsRef} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color="#5fd6ff"
        size={0.022}
        sizeAttenuation
        depthWrite={false}
        opacity={0.85}
      />
    </Points>
  );
}

function AnimatedStarfield({ mobile }: { mobile: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const count = mobile ? MOBILE_STAR_COUNT : DESKTOP_STAR_COUNT;
  const positions = useMemo(() => createStarPositions(count), [count]);

  useFrame((_state, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.03;
    ref.current.rotation.x += delta * 0.01;
  });

  return <StarPoints positions={positions} pointsRef={ref} />;
}

function StaticStarfield({ mobile }: { mobile: boolean }) {
  const count = mobile ? MOBILE_STAR_COUNT : DESKTOP_STAR_COUNT;
  const positions = useMemo(() => createStarPositions(count), [count]);
  return <StarPoints positions={positions} />;
}

function OrganicSphere() {
  return (
    <Icosahedron args={[1.5, 6]} position={[0, 0, 0]}>
      <MeshDistortMaterial
        color="#2ee6d6"
        emissive="#1b6cff"
        emissiveIntensity={0.35}
        roughness={0.15}
        metalness={0.9}
        distort={0.38}
        speed={0}
        wireframe
      />
    </Icosahedron>
  );
}

function AnimatedAnchor({
  mobile,
}: {
  mobile: boolean;
}) {
  return (
    <Float
      speed={mobile ? 0.8 : 1.4}
      rotationIntensity={0}
      floatIntensity={mobile ? 0.65 : 1.2}
    >
      <group>
        <OrganicSphere />
      </group>
    </Float>
  );
}

function AnimatedWorld({
  mouse,
  mobile,
}: {
  mouse: { current: { x: number; y: number } };
  mobile: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const frameRef = useRef<JawadSphereFrame | null>(null);
  const poses = mobile ? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES;

  useFrame(({ camera }, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const motion = resolveJawadSphereMotion(getJawadStageProgress());
    const { focusProgress, evidenceProgress } = motion;
    const target: JawadSphereFrame = {
      position: [
        interpolateStageValue(poses.hero.position[0], poses.focus.position[0], poses.evidence.position[0], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.position[1], poses.focus.position[1], poses.evidence.position[1], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.position[2], poses.focus.position[2], poses.evidence.position[2], focusProgress, evidenceProgress),
      ],
      rotation: [
        interpolateStageValue(poses.hero.rotation[0], poses.focus.rotation[0], poses.evidence.rotation[0], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.rotation[1], poses.focus.rotation[1], poses.evidence.rotation[1], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.rotation[2], poses.focus.rotation[2], poses.evidence.rotation[2], focusProgress, evidenceProgress),
      ],
      scale: interpolateStageValue(poses.hero.scale, poses.focus.scale, poses.evidence.scale, focusProgress, evidenceProgress),
      camera: [
        interpolateStageValue(poses.hero.camera[0], poses.focus.camera[0], poses.evidence.camera[0], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.camera[1], poses.focus.camera[1], poses.evidence.camera[1], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.camera[2], poses.focus.camera[2], poses.evidence.camera[2], focusProgress, evidenceProgress),
      ],
      lookAt: [
        interpolateStageValue(poses.hero.lookAt[0], poses.focus.lookAt[0], poses.evidence.lookAt[0], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.lookAt[1], poses.focus.lookAt[1], poses.evidence.lookAt[1], focusProgress, evidenceProgress),
        interpolateStageValue(poses.hero.lookAt[2], poses.focus.lookAt[2], poses.evidence.lookAt[2], focusProgress, evidenceProgress),
      ],
      pointer: [
        mouse.current.x * (mobile ? 0.025 : 0.06),
        mouse.current.y * (mobile ? 0.02 : 0.04),
      ],
    };
    const frame = frameRef.current
      ? resolveJawadSphereFrame(
          frameRef.current,
          target,
          delta,
          getJawadStageProgressMode(),
        )
      : target;
    frameRef.current = frame;

    group.position.set(frame.position[0] + frame.pointer[0], frame.position[1] + frame.pointer[1], frame.position[2]);
    group.rotation.set(...frame.rotation);
    group.scale.setScalar(frame.scale);
    camera.position.set(...frame.camera);
    camera.lookAt(...frame.lookAt);
  });

  return (
    <group ref={groupRef}>
      <AnimatedAnchor mobile={mobile} />
    </group>
  );
}

function StaticAnchor({
  mobile,
  stageProgress,
}: {
  mobile: boolean;
  stageProgress: 0 | 1 | 2;
}) {
  const poses = mobile ? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES;
  const poseKey = stageProgress === 0 ? "hero" : stageProgress === 1 ? "focus" : "evidence";
  const pose = poses[poseKey];
  const { camera, invalidate } = useThree();

  useLayoutEffect(() => {
    camera.position.set(...pose.camera);
    camera.lookAt(...pose.lookAt);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, pose]);

  return (
    <group position={pose.position} rotation={pose.rotation} scale={pose.scale}>
      <OrganicSphere />
    </group>
  );
}

function ReducedMotionWorld({ mobile }: { mobile: boolean }) {
  const stageProgress = useSyncExternalStore(
    subscribeToJawadStageProgress,
    getJawadActiveStageSnapshot,
    () => 0 as const,
  );

  return (
    <>
      <StaticAnchor mobile={mobile} stageProgress={stageProgress} />
      <StaticStarfield mobile={mobile} />
    </>
  );
}

export default function JawadScene() {
  const mouse = useRef({ x: 0, y: 0 });
  const reducedMotion = useReducedMotion();
  const mobile = useMobileWorld();
  const visibilityState = useDocumentVisibility();

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (window.matchMedia("(pointer: coarse)").matches || reducedMotion) return;
    mouse.current.x = (event.clientX / window.innerWidth - 0.5) * 2;
    mouse.current.y = (event.clientY / window.innerHeight - 0.5) * 2;
  }

  return (
    <div
      data-jawad-scene
      data-jawad-starfield
      data-jawad-anchor
      aria-hidden="true"
      onPointerMove={onPointerMove}
      style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "auto" }}
    >
      <Canvas
        aria-hidden="true"
        camera={{ position: [0, 0, 6], fov: 55 }}
        dpr={mobile ? [1, 1.5] : [1, 2]}
        frameloop={resolveJawadSceneFrameloop(reducedMotion, visibilityState)}
      >
        <ambientLight intensity={0.6} />
        <pointLight position={[10, 10, 10]} intensity={1.2} color="#4f8cff" />
        <pointLight position={[-10, -8, -6]} intensity={0.8} color="#8b5cf6" />
        {reducedMotion ? (
          <ReducedMotionWorld mobile={mobile} />
        ) : (
          <>
            <AnimatedWorld mouse={mouse} mobile={mobile} />
            <AnimatedStarfield mobile={mobile} />
          </>
        )}
      </Canvas>
    </div>
  );
}
