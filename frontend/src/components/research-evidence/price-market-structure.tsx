import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import type { PriceMarketStructure as PriceView } from "@/lib/research-evidence/price-presentation";
import { InteractivePriceActivity } from "@/components/research-dashboard/interactive-price-activity";

export function PriceMarketStructure({
  workspace,
  view,
  selectedDate,
  onPinDate,
}: {
  workspace: EvidenceWorkspace;
  view: PriceView;
  selectedDate: string;
  onPinDate: (date: string) => void;
}) {
  const priceAudit = workspace.selected_company.price;
  if (view.state === "unavailable") {
    return (
      <div className="border-l-2 border-amber-500 bg-amber-50 px-4 py-3">
        <p className="text-sm font-semibold text-amber-950">Price history unavailable</p>
        <p className="mt-1 text-sm text-amber-900">{view.message}</p>
        <p className="mt-1 text-xs text-amber-900">No records were repaired, interpolated, or synthesized.</p>
      </div>
    );
  }
  return (
    <div>
      <InteractivePriceActivity
        view={view}
        selectedDate={selectedDate}
        onPinDate={onPinDate}
      />
      <details className="mt-4 border-t border-slate-200 pt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold underline underline-offset-4 focus-visible:outline-2">
          Price coverage and scale audit
        </summary>
        <dl className="mt-2 grid gap-px bg-slate-200 sm:grid-cols-2">
          <div className="bg-white px-3 py-3">
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">Persisted history range</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {priceAudit?.history_start_date ?? "Unavailable"} to {priceAudit?.history_end_date ?? "Unavailable"}
            </dd>
            <p className="mt-1 text-xs text-slate-500">{priceAudit?.history_points ?? view.points.length} persisted points</p>
          </div>
          <div className="bg-white px-3 py-3">
            <dt className="text-[10px] uppercase tracking-wider text-slate-500">Market-cap availability</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {priceAudit?.market_cap === null || priceAudit?.market_cap === undefined
                ? "Unavailable"
                : `${priceAudit.market_cap.toLocaleString()} CNY`}
            </dd>
            <p className="mt-1 text-xs text-slate-500">
              {priceAudit?.market_cap_availability ?? "UNAVAILABLE"} · Scale heuristic input, not valuation evidence.
            </p>
          </div>
        </dl>
      </details>
    </div>
  );
}
