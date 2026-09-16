/** Independent stock-document owner; Homepage's verified entry script is unchanged. */
export const SECONDARY_DOCUMENT_ENTRY_SCRIPT = String.raw`(() => {
  const ownsRoute = () => /^\/stocks\/\d{6}$/.test(location.pathname);
  if (window.__taSecondaryDocumentEntry || !ownsRoute()) return;
  window.__taSecondaryDocumentEntry = true;
  const known = ['#price-activity', '#market-context', '#evidence', '#timeline', '#research-workspace-heading', '#secondary-relationship-graph'];
  if (location.hash && !known.includes(location.hash)) return;
  const carried = history.state?.__taSecondaryRestoration;
  const previous = carried === 'manual' || carried === 'auto' ? carried : history.scrollRestoration;
  history.scrollRestoration = 'manual';
  if (location.hash) {
    history.replaceState({ ...history.state, __taSecondaryRestoration: previous }, '', location.pathname + location.search);
    location.reload();
    return;
  }
  if (carried === 'manual' || carried === 'auto') {
    const { __taSecondaryRestoration, ...state } = history.state;
    history.replaceState(state, '', location.pathname + location.search);
  }
  window.scrollTo(0, 0);
  let pending = null;
  const cancel = () => { if (pending !== null) window.clearTimeout(pending); pending = null; };
  const ownsEntry = () => ownsRoute() && (!location.hash || known.includes(location.hash));
  window.addEventListener('pageshow', () => {
    cancel();
    if (!ownsEntry()) return;
    const url = location.pathname + location.search + location.hash;
    // Hand back after the browser's current history-restoration task, not via corrective scrolling.
    pending = window.setTimeout(() => {
      pending = null;
      if (!ownsEntry() || url !== location.pathname + location.search + location.hash) return;
      history.scrollRestoration = previous;
      if (history.state?.__taSecondaryRestoration === 'manual' || history.state?.__taSecondaryRestoration === 'auto') {
        const { __taSecondaryRestoration, ...state } = history.state;
        history.replaceState(state, '', url);
      }
    }, 0);
  });
  window.addEventListener('pagehide', cancel);
  window.addEventListener('beforeunload', () => {
    const restoration = pending !== null ? previous : history.scrollRestoration;
    cancel();
    if (!ownsEntry()) return;
    history.scrollRestoration = 'manual';
    history.replaceState({ ...history.state, __taSecondaryRestoration: restoration }, '', location.pathname + location.search + location.hash);
  });
})();`;
