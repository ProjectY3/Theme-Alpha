import type { InspectionSnapshot } from "@/lib/research-dashboard/inspection";

const missingLabels = {
  PRICE: "price",
  SCORE: "score",
  THEME: "theme",
  MARKET: "market",
} as const;

export function HistoricalInspectionSummary({ snapshot }: { snapshot: InspectionSnapshot }) {
  if (snapshot.mode !== "HISTORICAL_INSPECTION") return null;
  const unavailable = snapshot.missing.map((item) => missingLabels[item]);
  return (
    <section id="evidence-summary" className="scroll-mt-24 border-b border-slate-300 py-4" aria-labelledby="historical-inspection-heading">
      <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-cyan-800">Linked price inspection</p>
      <h2 id="historical-inspection-heading" className="mt-1 text-xl font-semibold tracking-tight">
        Historical Inspection · {snapshot.date}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
        {snapshot.price ? "Price data available." : "Price data unavailable."}
        {unavailable.length
          ? ` Same-date ${unavailable.join(", ")} research context unavailable.`
          : " Same-date research records available where shown."}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        This inspection is factual and does not replace or recreate the Current Research Snapshot conclusion.
      </p>
    </section>
  );
}
