const WHEEL_SETTLE_MS = 100;
const SCROLL_DEBOUNCE_MS = 350;
const SNAP_THRESHOLD = 0.4;
const SNAP_GUARD_MS = 650;

export function createSnapScrollController(env) {
  let debounceTimer = null;
  let guardTimer = null;
  let wheelIntent = "idle";
  let lastWheelTime = Number.NEGATIVE_INFINITY;
  let intentSuppressedUntil = Number.NEGATIVE_INFINITY;
  let lastScrollY = env.getScrollY();
  let isSnapping = false;
  let disposed = false;

  const clearDebounce = () => {
    if (debounceTimer === null) return;
    env.clearTimer(debounceTimer);
    debounceTimer = null;
  };

  const clearGuard = () => {
    if (guardTimer === null) return;
    env.clearTimer(guardTimer);
    guardTimer = null;
  };

  const snapToDashboardEntry = () => {
    if (disposed || isSnapping || wheelIntent !== "down") return;
    if (env.now() - lastWheelTime < WHEEL_SETTLE_MS) return;

    const { start, end } = env.getOffsets();
    const y = env.getScrollY();
    if (y < start || y >= end || end <= start) return;
    if ((y - start) / (end - start) <= SNAP_THRESHOLD) return;

    isSnapping = true;
    env.scrollTo({ top: end, behavior: "smooth" });
    clearGuard();
    guardTimer = env.setTimer(() => {
      guardTimer = null;
      isSnapping = false;
    }, SNAP_GUARD_MS);
  };

  return {
    onWheel(deltaY) {
      if (disposed || deltaY === 0) return;

      lastWheelTime = env.now();
      if (deltaY < 0) {
        wheelIntent = "up";
        intentSuppressedUntil = lastWheelTime + SNAP_GUARD_MS;
        clearDebounce();
        clearGuard();
        isSnapping = false;
        return;
      }

      wheelIntent = "down";
      intentSuppressedUntil = lastWheelTime + WHEEL_SETTLE_MS;
    },

    onScroll() {
      if (disposed) return;

      const currentScrollY = env.getScrollY();
      const previousScrollY = lastScrollY;
      lastScrollY = currentScrollY;

      if (!isSnapping && env.now() >= intentSuppressedUntil) {
        if (currentScrollY > previousScrollY) wheelIntent = "down";
        if (currentScrollY < previousScrollY) wheelIntent = "up";
      }

      clearDebounce();
      debounceTimer = env.setTimer(() => {
        debounceTimer = null;
        snapToDashboardEntry();
      }, SCROLL_DEBOUNCE_MS);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearDebounce();
      clearGuard();
      isSnapping = false;
    },
  };
}
