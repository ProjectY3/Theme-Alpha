"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const DESKTOP_PARALLAX_X = 0.85;
const DESKTOP_PARALLAX_Y = 0.42;

interface CameraRigProps {
  coreTarget: [number, number, number];
  nearOffset: [number, number, number];
  farOffset: [number, number, number];
  initialZoomT?: number;
}

export function CameraRig({
  coreTarget,
  nearOffset,
  farOffset,
  initialZoomT = 0.55,
}: CameraRigProps) {
  const { camera } = useThree();
  const zoomT = useRef(initialZoomT);
  const pointer = useRef({ x: 0, y: 0 });

  const core = useMemo(() => new THREE.Vector3(...coreTarget), [coreTarget]);
  const near = useMemo(() => new THREE.Vector3(...nearOffset), [nearOffset]);
  const far = useMemo(() => new THREE.Vector3(...farOffset), [farOffset]);
  const desiredOffset = useRef(new THREE.Vector3());
  const desiredPosition = useRef(new THREE.Vector3());

  useEffect(() => {
    const clearPointerForNarrowViewport = () => {
      if (window.innerWidth >= 768) return;
      pointer.current.x = 0;
      pointer.current.y = 0;
    };

    const onPointerMove = (event: MouseEvent) => {
      if (window.innerWidth < 768) {
        clearPointerForNarrowViewport();
        return;
      }
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };

    const onWheel = (event: WheelEvent) => {
      if (window.scrollY > 0) return;
      if (event.deltaY > 0 && zoomT.current >= 0.999) return;

      if (event.deltaY < 0 && zoomT.current <= 0.001) {
        event.preventDefault();
        return;
      }

      event.preventDefault();
      zoomT.current = THREE.MathUtils.clamp(
        zoomT.current + event.deltaY * 0.0009,
        0,
        1,
      );
    };

    window.addEventListener("mousemove", onPointerMove);
    window.addEventListener("resize", clearPointerForNarrowViewport);
    window.addEventListener("wheel", onWheel, { passive: false });
    clearPointerForNarrowViewport();
    return () => {
      window.removeEventListener("mousemove", onPointerMove);
      window.removeEventListener("resize", clearPointerForNarrowViewport);
      window.removeEventListener("wheel", onWheel);
    };
  }, []);

  useFrame((_, delta) => {
    desiredOffset.current.lerpVectors(near, far, zoomT.current);
    desiredPosition.current.copy(core).add(desiredOffset.current);
    desiredPosition.current.x += pointer.current.x * DESKTOP_PARALLAX_X;
    desiredPosition.current.y += pointer.current.y * DESKTOP_PARALLAX_Y;

    camera.position.lerp(desiredPosition.current, Math.min(delta * 4.5, 1));
    camera.lookAt(core);
  });

  return null;
}
