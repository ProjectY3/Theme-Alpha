export type JawadSphereFrame = Readonly<{
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: number;
  camera: readonly [number, number, number];
  lookAt: readonly [number, number, number];
  pointer: readonly [number, number];
}>;

const DEFAULT_RESPONSE = 8;
const MAX_FRAME_DELTA = 0.1;

export function resolveJawadSceneFrameloop(
  reducedMotion: boolean,
  visibilityState: "visible" | "hidden",
) {
  if (visibilityState === "hidden") return "never" as const;
  return reducedMotion ? "demand" as const : "always" as const;
}

function dampValue(current: number, target: number, delta: number, response: number) {
  const safeDelta = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), MAX_FRAME_DELTA);
  const safeResponse = Math.max(Number.isFinite(response) ? response : DEFAULT_RESPONSE, 0);
  const alpha = 1 - Math.exp(-safeResponse * safeDelta);
  return current + (target - current) * alpha;
}

function dampTuple2(
  current: readonly [number, number],
  target: readonly [number, number],
  delta: number,
  response: number,
): readonly [number, number] {
  return [
    dampValue(current[0], target[0], delta, response),
    dampValue(current[1], target[1], delta, response),
  ];
}

function dampTuple3(
  current: readonly [number, number, number],
  target: readonly [number, number, number],
  delta: number,
  response: number,
): readonly [number, number, number] {
  return [
    dampValue(current[0], target[0], delta, response),
    dampValue(current[1], target[1], delta, response),
    dampValue(current[2], target[2], delta, response),
  ];
}

export function dampJawadSphereFrame(
  current: JawadSphereFrame,
  target: JawadSphereFrame,
  delta: number,
  response = DEFAULT_RESPONSE,
): JawadSphereFrame {
  return {
    position: dampTuple3(current.position, target.position, delta, response),
    rotation: dampTuple3(current.rotation, target.rotation, delta, response),
    scale: dampValue(current.scale, target.scale, delta, response),
    camera: dampTuple3(current.camera, target.camera, delta, response),
    lookAt: dampTuple3(current.lookAt, target.lookAt, delta, response),
    pointer: dampTuple2(current.pointer, target.pointer, delta, response),
  };
}

export function resolveJawadSphereFrame(
  current: JawadSphereFrame,
  target: JawadSphereFrame,
  delta: number,
  mode: "continuous" | "stable",
): JawadSphereFrame {
  const damped = dampJawadSphereFrame(current, target, delta);
  if (mode === "continuous") return damped;

  return {
    ...target,
    pointer: damped.pointer,
  };
}
