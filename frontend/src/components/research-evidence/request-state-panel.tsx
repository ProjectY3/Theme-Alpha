import type { EvidenceRequestState } from "@/lib/research-evidence/request-machine";

export function RequestStatePanel({
  state,
  onRetry,
}: {
  state: EvidenceRequestState;
  onRetry: () => void;
}) {
  if (state.kind === "idle" || state.kind === "loading") {
    return (
      <div
        role="status"
        className="min-h-72 animate-pulse rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500 motion-reduce:animate-none"
      >
        <h1 id="request-loading-heading" className="text-xl font-semibold text-slate-950">
          Loading research evidence
        </h1>
        <p className="mt-2">Loading exact-date research evidence…</p>
      </div>
    );
  }
  if (state.kind === "empty") {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8">
        <h1 id="request-empty-heading" className="text-xl font-semibold" tabIndex={-1}>
          No research snapshot
        </h1>
        <p className="mt-2 text-sm text-slate-600">{state.empty.message}</p>
        {state.empty.available_dates.length > 0 && (
          <p className="mt-4 text-xs text-slate-500">
            Available dates: {state.empty.available_dates.join(" · ")}
          </p>
        )}
      </section>
    );
  }
  if (state.kind === "error") {
    return (
      <section role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-8">
        <h1 id="request-error-heading" className="text-xl font-semibold text-rose-950" tabIndex={-1}>
          Research evidence unavailable
        </h1>
        <p className="mt-2 text-sm text-rose-800">{state.error.message}</p>
        {state.canRetry && (
          <button
            id="retry-evidence-button"
            type="button"
            onClick={onRetry}
            className="mt-5 min-h-11 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white outline-offset-4 focus-visible:outline-2"
          >
            Retry evidence request
          </button>
        )}
      </section>
    );
  }
  return null;
}
