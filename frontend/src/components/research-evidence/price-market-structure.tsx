import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import type { PriceMarketStructure as PriceView } from "@/lib/research-evidence/price-presentation";
import { InteractivePriceActivity } from "@/components/research-dashboard/interactive-price-activity";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";

export function PriceMarketStructure({
  view,
  selectedDate,
  onPinDate,
  onReturnLatest,
  locale,
}: {
  workspace: EvidenceWorkspace;
  view: PriceView;
  selectedDate: string;
  onPinDate: (date: string) => void;
  onReturnLatest?: () => void;
  locale: WorkspaceLocale;
}) {
  const copy = getWorkspaceCopy(locale).priceActivity;
  if (view.state === "unavailable") {
    return (
      <div className="border-l-2 border-amber-500 bg-amber-50 px-4 py-3">
        <p className="text-sm font-semibold text-amber-950">{copy.priceUnavailable}</p>
        <p className="mt-1 text-sm text-amber-900">{view.message}</p>
        <p className="mt-1 text-xs text-amber-900">{copy.noSynthesis}</p>
      </div>
    );
  }
  return (
    <div>
      <InteractivePriceActivity
        view={view}
        selectedDate={selectedDate}
        onPinDate={onPinDate}
        onReturnLatest={onReturnLatest}
        locale={locale}
      />
    </div>
  );
}
