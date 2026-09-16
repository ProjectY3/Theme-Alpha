export type KeyEventsRevealState = "pending" | "final";

export interface KeyEventsRevealInput {
  readonly reduced: boolean;
  readonly intersecting: boolean;
}

export function reconcileKeyEventsReveal(
  current: KeyEventsRevealState,
  input: KeyEventsRevealInput,
): KeyEventsRevealState {
  if (current === "final" || input.reduced || input.intersecting) return "final";
  return "pending";
}
