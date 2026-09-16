import { EvidenceClientError, fetchResearchEvidence, type EvidenceRequest } from "../research-evidence/client";
import {
  initialEvidenceRequestState,
  reduceEvidenceRequest,
  type EvidenceRequestState,
} from "../research-evidence/request-machine";
import type { EvidenceResponse } from "../research-evidence/contract";

export type HomepageRequestInput = Readonly<Pick<EvidenceRequest, "theme" | "date">>;
type HomepageRequestLoader = (request: EvidenceRequest) => Promise<EvidenceResponse>;
type Listener = () => void;

type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer Item)[]
    ? readonly DeepReadonly<Item>[]
    : T extends object
      ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
      : T;

export type HomepageRequestSnapshot = DeepReadonly<EvidenceRequestState>;

function immutableSnapshot(state: EvidenceRequestState): HomepageRequestSnapshot {
  const snapshot = structuredClone(state);
  const visited = new WeakSet<object>();
  const freeze = (value: unknown) => {
    if (value === null || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  };
  freeze(snapshot);
  return snapshot as HomepageRequestSnapshot;
}

const immutableInitialRequestState = immutableSnapshot(initialEvidenceRequestState);

type Entry = {
  state: HomepageRequestSnapshot;
  generation: number;
  controller: AbortController | null;
  listeners: Set<Listener>;
  terminalLifecycle: "fresh" | "orphan" | "claimed" | null;
  orphanOrder: number;
  loadingOrphanOrder: number;
  cleanupToken: number;
};

const MAX_ORPHANED_TERMINALS = 2;
const MAX_ORPHANED_LOADINGS = 4;

export function createHomepageRequestStore(loadEvidence: HomepageRequestLoader = fetchResearchEvidence) {
  const entries = new Map<string, Entry>();
  let terminalOrphanSequence = 0;
  let loadingOrphanSequence = 0;

  const entryFor = (key: string) => {
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        state: immutableInitialRequestState,
        generation: 0,
        controller: null,
        listeners: new Set(),
        terminalLifecycle: null,
        orphanOrder: 0,
        loadingOrphanOrder: 0,
        cleanupToken: 0,
      };
      entries.set(key, entry);
    }
    return entry;
  };

  const notify = (entry: Entry) => {
    for (const listener of entry.listeners) listener();
  };

  const pruneOrphanedTerminals = () => {
    const orphaned = [...entries.entries()]
      .filter(([, entry]) => entry.terminalLifecycle === "orphan" && entry.listeners.size === 0)
      .sort((left, right) => left[1].orphanOrder - right[1].orphanOrder);
    for (const [key] of orphaned.slice(0, -MAX_ORPHANED_TERMINALS)) entries.delete(key);
  };

  const pruneOrphanedLoadings = () => {
    const orphaned = [...entries.entries()]
      .filter(([, entry]) => entry.state.kind === "loading" && entry.listeners.size === 0 && entry.loadingOrphanOrder > 0)
      .sort((left, right) => left[1].loadingOrphanOrder - right[1].loadingOrphanOrder);
    for (const [key, entry] of orphaned.slice(0, -MAX_ORPHANED_LOADINGS)) {
      entry.controller?.abort();
      entries.delete(key);
    }
  };

  const ownTerminal = (entry: Entry) => {
    entry.loadingOrphanOrder = 0;
    if (entry.listeners.size === 0) {
      entry.terminalLifecycle = "orphan";
      entry.orphanOrder = ++terminalOrphanSequence;
      pruneOrphanedTerminals();
      return;
    }
    entry.terminalLifecycle = "fresh";
    entry.orphanOrder = 0;
  };

  const settle = (key: string, entry: Entry, generation: number, response: EvidenceResponse) => {
    if (entries.get(key) !== entry || entry.generation !== generation) return;
    entry.controller = null;
    entry.state = immutableSnapshot(reduceEvidenceRequest(entry.state as EvidenceRequestState, response.state === "data"
      ? { type: "resolveData", requestId: generation, workspace: response.data }
      : { type: "resolveEmpty", requestId: generation, empty: response.empty }));
    ownTerminal(entry);
    notify(entry);
  };

  const reject = (key: string, entry: Entry, generation: number, error: unknown) => {
    if (entries.get(key) !== entry || entry.generation !== generation) return;
    if (error instanceof DOMException && error.name === "AbortError") return;
    const client = error instanceof EvidenceClientError
      ? error
      : new EvidenceClientError(0, {
          code: "CLIENT_ERROR",
          message: "Research evidence request failed",
          retryable: true,
          request_id: "client",
        });
    entry.controller = null;
    entry.state = immutableSnapshot(reduceEvidenceRequest(entry.state as EvidenceRequestState, {
      type: "reject",
      requestId: generation,
      status: client.status,
      error: client.detail,
    }));
    ownTerminal(entry);
    notify(entry);
  };

  const start = (key: string, input: HomepageRequestInput, supersede: boolean) => {
    const entry = entryFor(key);
    if (!supersede && entry.state.kind !== "idle") return;
    entry.cleanupToken += 1;
    entry.controller?.abort();
    const generation = ++entry.generation;
    const controller = new AbortController();
    entry.controller = controller;
    entry.terminalLifecycle = null;
    entry.orphanOrder = 0;
    entry.loadingOrphanOrder = 0;
    entry.state = immutableSnapshot(reduceEvidenceRequest(entry.state as EvidenceRequestState, { type: "start", requestId: generation }));
    notify(entry);
    const request = Object.freeze({ theme: input.theme, date: input.date, signal: controller.signal });
    void loadEvidence(request).then(
      (response) => settle(key, entry, generation, response),
      (error) => reject(key, entry, generation, error),
    );
  };

  return {
    subscribe(key: string, listener: Listener) {
      const entry = entryFor(key);
      entry.cleanupToken += 1;
      entry.loadingOrphanOrder = 0;
      entry.listeners.add(listener);
      if (entry.terminalLifecycle === "orphan") {
        entry.terminalLifecycle = "claimed";
        entry.orphanOrder = 0;
      }
      return () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size !== 0) return;
        if (entry.state.kind === "loading") {
          if (entry.loadingOrphanOrder === 0) {
            entry.loadingOrphanOrder = ++loadingOrphanSequence;
            pruneOrphanedLoadings();
          }
          return;
        }
        if (entry.terminalLifecycle === "fresh") {
          entry.terminalLifecycle = "orphan";
          entry.orphanOrder = ++terminalOrphanSequence;
          pruneOrphanedTerminals();
          return;
        }
        if (entry.terminalLifecycle === "orphan") return;
        const cleanupToken = ++entry.cleanupToken;
        queueMicrotask(() => {
          if (
            entries.get(key) === entry
            && entry.cleanupToken === cleanupToken
            && entry.listeners.size === 0
            && entry.state.kind !== "loading"
            && entry.terminalLifecycle !== "fresh"
            && entry.terminalLifecycle !== "orphan"
          ) entries.delete(key);
        });
      };
    },
    getSnapshot(key: string) {
      return entries.get(key)?.state ?? immutableInitialRequestState;
    },
    getServerSnapshot() {
      return immutableInitialRequestState;
    },
    load(key: string, input: HomepageRequestInput) {
      start(key, input, false);
    },
    retry(key: string, input: HomepageRequestInput) {
      start(key, input, true);
    },
    clear(key?: string) {
      const targets = key === undefined ? [...entries.entries()] : [...entries.entries()].filter(([candidate]) => candidate === key);
      for (const [candidate, entry] of targets) {
        entry.controller?.abort();
        entries.delete(candidate);
      }
    },
    /** Read-only diagnostics for lifecycle regression tests. */
    getEntryCountForDiagnostics() {
      return entries.size;
    },
  };
}

export const homepageRequestStore = createHomepageRequestStore();
