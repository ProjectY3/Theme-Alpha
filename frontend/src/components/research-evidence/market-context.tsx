import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectMarketContext } from "@/lib/research-evidence/detail-presentation";
import { projectMarketDetailPresentation, projectMarketStatusVisualization, projectPresentationAvailability } from "@/lib/research-dashboard/stock-presentation";

const statusY = { GREEN: 72, YELLOW: 53, ORANGE: 34, RED: 15 } as const;

function MarketStateTrajectory({ context }: { context: NonNullable<EvidenceWorkspace["market_context"]> }) {
  const trajectory = projectMarketStatusVisualization(context);
  if (!trajectory.points.length) {
    return <p data-market-state-trajectory className="mt-4 text-sm text-slate-600">No market history is recorded for this snapshot.</p>;
  }
  const coordinates = trajectory.points.map((point, index) => ({
    ...point,
    x: trajectory.points.length === 1 ? 50 : (index / (trajectory.points.length - 1)) * 100,
    y: statusY[point.status],
  }));
  return (
    <figure data-market-state-trajectory className="mt-4 border-y border-slate-200 py-3">
      <figcaption className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-semibold">How has the recorded market state changed?</span>
        <span className="text-[10px] text-slate-500">Chronological · current at right</span>
      </figcaption>
      <svg viewBox="0 0 100 86" className="mt-2 h-24 w-full" role="img" aria-labelledby="market-trajectory-title market-trajectory-description">
        <title id="market-trajectory-title">Market state trajectory</title>
        <desc id="market-trajectory-description">Recorded categorical market states from earlier at left to later at right, with the current date marked by a ring.</desc>
        <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-400" />
        {coordinates.map((point, index) => (
          <g key={point.date}>
            <circle cx={point.x} cy={point.y} r={index === trajectory.currentIndex ? 4 : 2.5} fill={index === trajectory.currentIndex ? "white" : "currentColor"} stroke="currentColor" strokeWidth={index === trajectory.currentIndex ? 2 : 0} className="text-cyan-700" />
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span data-visual-start-date>{trajectory.points[0]?.date}</span><span data-visual-end-date>{trajectory.points[trajectory.points.length - 1]?.date}</span></div>
      <p data-market-state-scale className="mt-1 text-[10px] text-slate-500">Categorical state scale, top to bottom: RED · ORANGE · YELLOW · GREEN</p>
      <ol className="sr-only" aria-label="Semantic history fallback">
        {trajectory.points.map((point, index) => <li key={point.date}>{point.date}: {point.status}{index === trajectory.currentIndex ? ", current" : ""}</li>)}
      </ol>
    </figure>
  );
}

export function MarketContext({ workspace, showTrajectory = true }: { workspace: EvidenceWorkspace; showTrajectory?: boolean }) {
  const context = workspace.market_context;
  if (!context) return <p className="text-sm text-slate-600">No exact-date market context is recorded.</p>;
  const view = projectMarketContext(context);
  return (
    <div className="min-w-0">
      <div data-market-primary className="border-l-2 border-cyan-700 pl-4">
        <p className="text-[10px] uppercase text-slate-500">Market state · Weighted change</p>
        <div className="mt-1 flex items-baseline gap-4"><p className="text-xl font-semibold">{context.status}</p><p className="font-mono text-lg">{view.weightedChangePct === null ? "Not recorded" : `${view.weightedChangePct.toFixed(2)}%`}</p></div>
        <p className="mt-1 text-xs text-slate-500">{context.date} · {projectPresentationAvailability(context.availability)} · {context.evidence_quality}</p>
        {context.detail && <p className="mt-2 text-sm text-slate-600">{projectMarketDetailPresentation(context.detail)}</p>}
      </div>
      {showTrajectory && <MarketStateTrajectory context={context} />}
      <details data-market-audit className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Five-index exact values and history</summary>
        <dl data-market-indices className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-5">
          {context.indices.map((index) => <div key={index.id} className="bg-white p-3"><dt className="text-[10px] uppercase text-slate-500">{index.name}</dt><dd className="mt-1 font-mono text-sm font-semibold">{index.change_pct === null ? "—" : `${index.change_pct.toFixed(2)}%`}</dd><dd className="text-[10px] text-slate-500">{index.availability}</dd></div>)}
        </dl>
        <ol className="mt-3 flex flex-wrap gap-2 text-[10px] text-slate-500" aria-label="Market status history">
          {view.history.map((item) => <li key={item.date} className="border border-slate-200 px-2 py-1">{item.date} · {item.status}</li>)}
        </ol>
      </details>
    </div>
  );
}
