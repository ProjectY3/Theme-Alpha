export type RelationshipFocusState = Readonly<{
    hoveredNodeId: string | null;
    focusedNodeId: string | null;
    pendingFocusId: string | null;
    pendingFocusSource?: HTMLButtonElement | null;
}>;

/** Reconcile native focus after responsive membership changes, without claiming external focus. */
export function reconcileRelationshipFocus(
    viewport: HTMLElement,
    visibleIds: ReadonlySet<string>,
    centerId: string | null,
    state: RelationshipFocusState,
): RelationshipFocusState {
    const document = viewport.ownerDocument;
    const active = document.activeElement;
    const activeButton = active?.closest<HTMLButtonElement>('button[data-node-id]');
    const hiddenGraphButton = activeButton && viewport.contains(activeButton)
        && !visibleIds.has(activeButton.dataset.nodeId ?? '');
    // Removing a focused DOM button may fall back to BODY without dispatching blur.
    // focusedNodeId records prior graph ownership; ordinary blur already clears it.
    const lostGraphFocus = active === document.body && state.focusedNodeId !== null
        && !visibleIds.has(state.focusedNodeId);
    const graphOwnsFocus = Boolean(viewport.closest('[data-relationship-graph]')?.contains(active));
    // The final Back becomes disabled during the commit, which blurs it to BODY.
    const disabledPendingSource = active === document.body && state.pendingFocusSource?.disabled
        && viewport.closest('[data-relationship-graph]')?.contains(state.pendingFocusSource);
    const hoveredNodeId = state.hoveredNodeId && visibleIds.has(state.hoveredNodeId) ? state.hoveredNodeId : null;
    let focusedNodeId = state.focusedNodeId && visibleIds.has(state.focusedNodeId) && graphOwnsFocus ? state.focusedNodeId : null;
    let pendingFocusId = graphOwnsFocus || lostGraphFocus || disabledPendingSource ? state.pendingFocusId : null;
    const targetId = hiddenGraphButton || lostGraphFocus ? centerId : pendingFocusId;
    const target = targetId && visibleIds.has(targetId)
        ? Array.from(viewport.querySelectorAll<HTMLButtonElement>('button[data-node-id][data-visible="true"]'))
            .find(button => button.dataset.nodeId === targetId)
        : null;
    if (target) {
        target.focus({ preventScroll: true });
        focusedNodeId = targetId;
        pendingFocusId = null;
    } else if (hiddenGraphButton) {
        activeButton.blur();
    }
    return { hoveredNodeId, focusedNodeId, pendingFocusId };
}
