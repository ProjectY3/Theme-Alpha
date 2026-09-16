import type { InspectionSnapshot } from "@/lib/research-dashboard/inspection";
import {
  projectHistoricalInspectionSummary,
  type WorkspaceLocale,
} from "@/components/research-workspace/workspace-locale";

export function HistoricalInspectionSummary({
  snapshot,
  locale = "en",
}: {
  snapshot: InspectionSnapshot;
  locale?: WorkspaceLocale;
}) {
  if (snapshot.mode !== "HISTORICAL_INSPECTION") return null;
  const presentation = projectHistoricalInspectionSummary(locale, {
    date: snapshot.date,
    hasPrice: snapshot.price !== null,
    missing: snapshot.missing,
  });
  return (
    <section id="evidence-summary" data-price-only-inspection className="scroll-mt-24 border-b border-slate-300 py-4" aria-labelledby="historical-inspection-heading">
      <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">{presentation.kicker}</p>
      <h2 id="historical-inspection-heading" className="mt-1 text-xl font-semibold tracking-tight">
        {presentation.title}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
        {presentation.detail}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {presentation.note}
      </p>
    </section>
  );
}
