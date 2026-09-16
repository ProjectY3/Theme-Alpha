"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  createWorkspaceEntranceCoordinator,
  resolveWorkspaceEntranceMode,
  type WorkspaceOpeningSnapshot,
} from "@/lib/research-dashboard/workspace-presentation";

function applySurfaceProgress(owner: HTMLElement | null, progress: number, y: number, initialOpacity: number) {
  if (!owner) return;
  const bounded = Math.min(1, Math.max(0, progress));
  owner.style.opacity = String(initialOpacity + ((1 - initialOpacity) * bounded));
  owner.style.transform = `translate3d(0, ${y * (1 - bounded)}px, 0) scale(${0.992 + (0.008 * bounded)})`;
}

export function WorkspaceEntrance({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const startedAt = performance.now();
    root.dataset.workspaceEntranceStartedAt = String(startedAt);
    const coordinator = createWorkspaceEntranceCoordinator(root);
    const identityOwner = root.querySelector<HTMLElement>("[data-price-identity]");
    const chartOwner = root.querySelector<HTMLElement>("[data-workspace-primary-chart]");
    let frameId = 0;

    const applySnapshot = (snapshot: WorkspaceOpeningSnapshot) => {
      const identityProgress = Math.min(1, snapshot.progress / 0.2);
      const chartProgress = Math.min(1, Math.max(0, (snapshot.progress - 0.1) / 0.2));
      applySurfaceProgress(identityOwner, identityProgress, -8, 0.24);
      applySurfaceProgress(chartOwner, chartProgress, 8, 0.68);
      if (snapshot.phase === "stable") {
        cancelAnimationFrame(frameId);
      }
    };
    const unsubscribeCoordinator = coordinator.subscribe(applySnapshot);
    coordinator.start(startedAt, reducedMotion);
    if (resolveWorkspaceEntranceMode(window.location.hash, reducedMotion) === "stable" && !reducedMotion) {
      coordinator.requestInteractionSettle();
    }

    const update = () => {
      coordinator.reconcile();
      const snapshot = coordinator.snapshot();
      if (snapshot.phase === "stable" || snapshot.progress >= 1) return;
      frameId = requestAnimationFrame(update);
    };
    update();

    const requestInteractionSettle = () => {
      coordinator.requestInteractionSettle();
    };
    root.addEventListener("pointerdown", requestInteractionSettle, true);
    root.addEventListener("keydown", requestInteractionSettle, true);

    return () => {
      cancelAnimationFrame(frameId);
      unsubscribeCoordinator();
      coordinator.destroy();
      root.removeEventListener("pointerdown", requestInteractionSettle, true);
      root.removeEventListener("keydown", requestInteractionSettle, true);
      for (const owner of [identityOwner, chartOwner]) {
        owner?.style.removeProperty("opacity");
        owner?.style.removeProperty("transform");
      }
    };
  }, [reducedMotion]);

  return (
    <div
      ref={rootRef}
      data-workspace-entrance
      data-workspace-entrance-state="initial"
      data-workspace-entrance-progress="0"
      data-workspace-opening-phase="initial"
      data-workspace-price-progress="0"
      data-workspace-activity-progress="0"
      data-workspace-chart-semantic-state="pending"
      data-workspace-dock-phase="waiting"
      data-workspace-dock-visibility="hidden"
    >
      {children}
    </div>
  );
}
