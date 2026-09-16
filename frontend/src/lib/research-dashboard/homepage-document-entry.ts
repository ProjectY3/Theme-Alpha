/** Parser-time root-document entry only; not a React effect or an in-session navigation owner. */
export const HOMEPAGE_DOCUMENT_ENTRY_SCRIPT = String.raw`(() => {
  if (window.__taHomepageDocumentEntry || location.pathname !== '/') return;
  window.__taHomepageDocumentEntry = true;
  const knownStages = ['#research-network', '#research-workspace-heading', '#evidence-overview', '#theme-strength', '#market-context', '#research-state', '#signals', '#research-subjects', '#current-focus', '#research-outputs'];
  if (location.hash && !knownStages.includes(location.hash)) return;
  const entryRestoration = history.state?.__taEntryRestoration;
  const hasEntryRestoration = entryRestoration === 'auto' || entryRestoration === 'manual';
  if (location.hash) {
    const restoration = hasEntryRestoration ? entryRestoration : history.scrollRestoration;
    history.scrollRestoration = 'manual';
    history.replaceState({ ...history.state, __taEntryRestoration: restoration }, '', location.pathname + location.search);
    location.reload();
    return;
  }
  const previousRestoration = hasEntryRestoration ? entryRestoration : history.scrollRestoration;
  if (hasEntryRestoration) {
    const { __taEntryRestoration, ...remainingState } = history.state;
    history.replaceState(remainingState, '', location.pathname + location.search);
  }
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  const ownsCurrentEntry = () => location.pathname === '/' && (!location.hash || knownStages.includes(location.hash));
  let restorationTask = null;
  const cancelRestorationTask = () => {
    if (restorationTask !== null) window.clearTimeout(restorationTask);
    restorationTask = null;
  };
  window.addEventListener('pageshow', () => {
    cancelRestorationTask();
    if (!ownsCurrentEntry()) return;
    const entryUrl = location.pathname + location.search + location.hash;
    // Native persisted-scroll restoration follows pageshow in the current history task.
    // Hand back the mode in the next task, never by a delayed corrective scroll.
    restorationTask = window.setTimeout(() => {
      restorationTask = null;
      if (!ownsCurrentEntry() || entryUrl !== location.pathname + location.search + location.hash) return;
      history.scrollRestoration = previousRestoration;
      if (history.state?.__taEntryRestoration === 'auto' || history.state?.__taEntryRestoration === 'manual') {
        const { __taEntryRestoration, ...remainingState } = history.state;
        history.replaceState(remainingState, '', entryUrl);
      }
    }, 0);
  });
  window.addEventListener('pagehide', cancelRestorationTask);
  window.addEventListener('beforeunload', () => {
    const restoration = restorationTask !== null ? previousRestoration : history.scrollRestoration;
    cancelRestorationTask();
    if (!ownsCurrentEntry()) return;
    history.scrollRestoration = 'manual';
    history.replaceState({ ...history.state, __taEntryRestoration: restoration }, '', location.pathname + location.search + location.hash);
  });
})();`;
