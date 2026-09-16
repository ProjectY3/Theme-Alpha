import type { EvidenceRequestState } from "@/lib/research-evidence/request-machine";
import { getHomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage-locale";

export function RequestStatePanel({
  state,
  onRetry,
  locale,
}: {
  state: EvidenceRequestState;
  onRetry: () => void;
  locale: HomepageLocale;
}) {
  const copy = getHomepageCopy(locale).request;
  if (state.kind === "idle" || state.kind === "loading") {
    return (
      <div
        role="status"
        className="min-h-72 animate-pulse rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500 motion-reduce:animate-none"
      >
        <h1 id="request-loading-heading" className="text-xl font-semibold text-slate-950">
          {copy.loading}
        </h1>
        <p className="mt-2">{copy.loadingSnapshot}</p>
      </div>
    );
  }
  if (state.kind === "empty") {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8">
        <h1 id="request-empty-heading" className="text-xl font-semibold" tabIndex={-1}>
          {copy.emptyTitle}
        </h1>
        <p className="mt-2 text-sm text-slate-600">{copy.noSnapshot}</p>
        {state.empty.available_dates.length > 0 && (
          <p className="mt-4 text-xs text-slate-500">
            {copy.availableDates}: {state.empty.available_dates.join(" · ")}
          </p>
        )}
      </section>
    );
  }
  if (state.kind === "error") {
    return (
      <section role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-8">
        <h1 id="request-error-heading" className="text-xl font-semibold text-rose-950" tabIndex={-1}>
          {copy.errorTitle}
        </h1>
        <p className="mt-2 text-sm text-rose-800">{copy.unavailableSnapshot}</p>
        {state.canRetry && (
          <button
            id="retry-evidence-button"
            type="button"
            onClick={onRetry}
            className="mt-5 min-h-11 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white outline-offset-4 focus-visible:outline-2"
          >
            {copy.retry}
          </button>
        )}
      </section>
    );
  }
  return null;
}
