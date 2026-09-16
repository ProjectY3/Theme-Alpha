'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { checkedQuery, CONTEXT_LIMIT, parseJSON, queryIdentity, validateDTO, type ContextQuery, type ContextState } from './contract';

/** Read-only, per-owner resource. No publication paths or server authority cross this boundary. */
export function createContextRequest(fetcher: typeof fetch = fetch) {
  let state: ContextState = { kind: 'missing', key: '' };
  let sequence = 0;
  let controller: AbortController | undefined;
  const listeners = new Set<() => void>();
  const emit = (next: ContextState) => { state = next; listeners.forEach(listener => listener()); };
  const cancel = () => { sequence++; controller?.abort(); };
  async function start(query: ContextQuery) {
    cancel();
    const revision = sequence;
    const key = queryIdentity(query);
    if (query.theme === null) { emit({ kind: 'missing', key }); return; }
    emit({ kind: 'loading', key });
    const request = new AbortController();
    controller = request;
    const current = () => revision === sequence && !request.signal.aborted;
    try {
      const q = checkedQuery(query);
      const params = new URLSearchParams({ theme: q.theme! });
      if (q.asOf !== null) params.set('as_of', q.asOf);
      const response = await fetcher('/api/theme-context?' + params.toString(), {
        method: 'GET', cache: 'no-store', redirect: 'error', credentials: 'same-origin', signal: request.signal,
      });
      if (!current()) { await response.body?.cancel(); return; }
      if (response.status === 404) {
        await response.body?.cancel();
        if (current()) emit({ kind: 'missing', key });
        return;
      }
      if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('CONTEXT_UNAVAILABLE'); }
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let bytes = 0;
      let body = '';
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > CONTEXT_LIMIT || !current()) throw Error('CONTEXT_UNAVAILABLE');
          body += decoder.decode(chunk.value, { stream: true });
        }
        body += decoder.decode();
      } finally { await reader.cancel(); reader.releaseLock(); }
      const data = validateDTO(parseJSON(body), q);
      if (current()) emit({ kind: 'data', key, data });
    } catch { if (current()) emit({ kind: 'error', key }); }
  }
  return {
    start, cancel,
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export function useThemeContext(theme: string | null, asOf: string | null): ContextState {
  const [resource] = useState(() => createContextRequest());
  const state = useSyncExternalStore(resource.subscribe, resource.getSnapshot, resource.getSnapshot);
  useEffect(() => { void resource.start({ theme, asOf }); return resource.cancel; }, [resource, theme, asOf]);
  const key = queryIdentity({ theme, asOf });
  return state.key === key ? state : { kind: theme === null ? 'missing' : 'loading', key };
}
