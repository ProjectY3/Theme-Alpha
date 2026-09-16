/** Semantic foreground ownership is synchronous; animation only owns motion. */
export function createJawadStageForegroundOwner(planes: readonly HTMLElement[]) {
  const original = planes.map((element) => ({
    visibility: element.style.visibility,
    pointerEvents: element.style.pointerEvents,
    inert: element.inert,
    ariaHidden: element.getAttribute("aria-hidden"),
  }));

  return {
    apply(activeStage: 0 | 1 | 2) {
      planes.forEach((element, index) => {
        const active = index === activeStage;
        const focused = element.ownerDocument.activeElement as HTMLElement | null;
        // Remove focus before hiding its subtree, without moving the document or
        // stealing focus from the persistent rail/other active controls.
        if (!active && focused && element.contains(focused)) focused.blur();
        element.inert = !active;
        element.setAttribute("aria-hidden", String(!active));
        element.style.pointerEvents = active ? "auto" : "none";
        element.style.visibility = active ? "visible" : "hidden";
      });
    },
    restore() {
      planes.forEach((element, index) => {
        const saved = original[index];
        element.inert = saved.inert;
        element.style.visibility = saved.visibility;
        element.style.pointerEvents = saved.pointerEvents;
        if (saved.ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", saved.ariaHidden);
      });
    },
  };
}
