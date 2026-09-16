import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { EvidenceRequestState } from "../research-evidence/request-machine";
import { buildHomepageRequestKey } from "./homepage";
import {
  homepageRequestStore,
  type createHomepageRequestStore,
  type HomepageRequestInput,
} from "./homepage-request-store";

type HomepageRequestStore = ReturnType<typeof createHomepageRequestStore>;

export function useHomepageRequest(
  input: HomepageRequestInput,
  store: HomepageRequestStore = homepageRequestStore,
) {
  const key = buildHomepageRequestKey(input);
  const subscribe = useCallback((listener: () => void) => store.subscribe(key, listener), [key, store]);
  const getSnapshot = useCallback(() => store.getSnapshot(key), [key, store]);
  const getServerSnapshot = useCallback(() => store.getServerSnapshot(), [store]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const state = snapshot as EvidenceRequestState;

  useEffect(() => {
    store.load(key, { theme: input.theme, date: input.date });
  }, [input.date, input.theme, key, store]);

  const retry = useCallback(() => {
    store.retry(key, { theme: input.theme, date: input.date });
  }, [input.date, input.theme, key, store]);

  return { state, retry };
}
