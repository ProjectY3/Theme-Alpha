"use client";

import { Grid } from "@react-three/drei";

export function GridFloor() {
  return (
    <Grid
      position={[0, -4, 0]}
      args={[60, 60]}
      cellSize={1}
      cellThickness={0.5}
      cellColor="#3b82f6"
      sectionSize={5}
      sectionThickness={1.5}
      sectionColor="#8b5cf6"
      fadeDistance={40}
      fadeStrength={1.5}
      followCamera={false}
      infiniteGrid
    />
  );
}
