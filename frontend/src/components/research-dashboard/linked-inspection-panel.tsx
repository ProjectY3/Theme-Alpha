import type { InspectionSnapshot } from "@/lib/research-dashboard/inspection";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

export function LinkedInspectionPanel({
  snapshot,
  onReturn,
  locale,
}: {
  snapshot: InspectionSnapshot;
  onReturn: () => void;
  locale: WorkspaceLocale;
}) {
  const historical = snapshot.mode === "HISTORICAL_INSPECTION";
  const copy = getWorkspaceCopy(locale).priceActivity;
  return (
    <div
      role="status"
      aria-live="polite"
      data-inspection-mode={snapshot.mode}
      className={historical
        ? "flex flex-wrap items-center justify-between gap-3 border-y-2 border-cyan-800 bg-cyan-50 px-3 py-2"
        : "flex flex-wrap items-center justify-between gap-3 border-y border-slate-300 px-3 py-2"}
    >
      <div>
        <p className="text-xs font-semibold text-slate-950">
          {historical ? `${copy.historicalInspection} · ${snapshot.date}` : `${copy.currentSnapshot} · ${snapshot.date}`}
        </p>
        <p className="text-xs text-slate-600">
          {historical ? copy.pinnedExactDate : copy.formalContext}
        </p>
      </div>
      {historical && (
        <button
          type="button"
          onClick={onReturn}
          className="min-h-11 border border-slate-950 bg-white px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {copy.returnToSnapshot}
        </button>
      )}
    </div>
  );
}
