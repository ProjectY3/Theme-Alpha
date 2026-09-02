import type { ScoreEvidence } from "@/lib/research-evidence/contract";
import { projectScoreContribution } from "@/lib/research-evidence/score-visualization";
import type { EngineScoreView } from "@/lib/research-dashboard/stock-presentation";

type ContributionView = ReturnType<typeof projectScoreContribution>;

export function EngineScoreContributionVisual({ view }: { view: EngineScoreView }) {
  if (!view.availableDimensions.length) {
    return <p className="mt-4 text-sm text-slate-600">No available evidence dimensions for the primary score view.</p>;
  }
  const maximum = Math.max(...view.availableDimensions.map((item) => Math.abs(item.contribution)), 1);
  return (
    <div className="mt-4" aria-label="Available evidence dimensions">
      <p className="text-xs text-slate-500">
        Rails show available persisted dimensions only. They are not asserted to sum to the persisted final score.
      </p>
      <ul className="mt-3 space-y-3">
        {view.availableDimensions.map((item) => (
          <li key={item.id}>
            <div className="flex justify-between gap-4 text-sm">
              <span className="font-semibold">{item.label} · {item.displayScore.toFixed(2)}</span>
              <span className="font-mono">Contribution {item.contribution.toFixed(3)}</span>
            </div>
            <div className="mt-1 h-1.5 bg-slate-200" aria-hidden="true">
              <span
                className="block h-full bg-cyan-700 transition-[width] duration-150 motion-reduce:transition-none"
                style={{ width: `${Math.abs(item.contribution) / maximum * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScoreContributionVisual({ score }: { score: ScoreEvidence }) {
  const view = projectScoreContribution(score);
  return (
    <section
      aria-label="Score contribution visual"
      className="mb-4 border border-slate-200 bg-white p-3"
    >
      <div className="flex justify-between gap-4">
        <div>
          <h3 className="font-semibold">Why this persisted score</h3>
          <p className="mt-1 text-xs text-slate-500">
            Available evidence and neutral fallback audit are shown separately.
          </p>
        </div>
        <p className="font-mono font-semibold">{view.finalScore.toFixed(3)}</p>
      </div>
      <PrimaryRail items={view.primary} />
      <AuditRail items={view.audit} />
    </section>
  );
}

function PrimaryRail({ items }: { items: ContributionView["primary"] }) {
  return (
    <div className="mt-3">
      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Primary evidence contributions
      </h4>
      {items.length ? (
        <ul className="mt-2 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <div className="flex justify-between gap-3 text-xs">
                <span className="font-semibold">{item.label}</span>
                <span className="font-mono">{item.contribution?.toFixed(3) ?? "—"}</span>
              </div>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Weight {item.weight.toFixed(2)} · {item.availability} / {item.state.replaceAll("_", " ")}
              </p>
              <div className="mt-1 h-1.5 bg-slate-200" aria-hidden="true">
                <span
                  className="block h-full bg-cyan-700 transition-[width] duration-150 motion-reduce:transition-none"
                  style={{ width: `${item.visualRatio * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-slate-500">No available factor contribution.</p>
      )}
    </div>
  );
}

function AuditRail({ items }: { items: ContributionView["audit"] }) {
  return (
    <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Audit fallback contributions
      </h4>
      <p className="mt-1 text-xs text-slate-500">
        These values explain the persisted total; they are not observed research evidence.
      </p>
      {items.length ? (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} className="border border-dashed border-slate-300 px-2 py-2">
              <div className="flex justify-between gap-3 text-xs">
                <span className="font-semibold">{item.label}</span>
                <span className="font-mono">{item.contribution?.toFixed(3) ?? "—"}</span>
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                {item.availability.replaceAll("_", " ")} / {item.state.replaceAll("_", " ")}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-slate-500">No fallback audit contribution.</p>
      )}
    </div>
  );
}
