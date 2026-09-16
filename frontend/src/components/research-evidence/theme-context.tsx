import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectStrengthComponents, projectThemeContext } from "@/lib/research-evidence/detail-presentation";
import { projectPresentationAvailability, projectThemeIndexVisualization, projectThemeStrengthSummary } from "@/lib/research-dashboard/stock-presentation";

function ThemeIndexTrend({ context }: { context: NonNullable<EvidenceWorkspace["theme_context"]> }) {
  const trend = projectThemeIndexVisualization(context);
  if (!trend.points.length || trend.min === null || trend.max === null) {
    return <p data-theme-index-trend className="mt-4 text-sm text-slate-600">No theme-index trend is recorded for this snapshot.</p>;
  }
  const coordinates = trend.points.map((point, index) => ({
    ...point,
    x: trend.points.length === 1 ? 50 : (index / (trend.points.length - 1)) * 100,
    y: trend.max === trend.min ? 45 : 78 - ((point.value - trend.min) / (trend.max - trend.min)) * 64,
  }));
  return (
    <figure data-theme-index-trend className="mt-4 border-y border-slate-200 py-3">
      <figcaption className="flex items-baseline justify-between gap-4"><span className="text-sm font-semibold">How has the recorded theme index changed?</span><span data-theme-time-direction className="text-[10px] text-slate-500">Earlier left · later right · current endpoint marked</span></figcaption>
      <svg viewBox="0 0 100 88" className="mt-2 h-28 w-full" role="img" aria-labelledby="theme-trend-title theme-trend-description">
        <title id="theme-trend-title">Theme index history</title>
        <desc id="theme-trend-description">Exact recorded theme-index values from earlier at left to later at right, with the current date marked by a ring.</desc>
        <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" className="text-cyan-700" />
        {coordinates.map((point, index) => <circle key={point.date} cx={point.x} cy={point.y} r={index === trend.currentIndex ? 4 : 2.5} fill={index === trend.currentIndex ? "white" : "currentColor"} stroke="currentColor" strokeWidth={index === trend.currentIndex ? 2 : 0} className="text-cyan-700" />)}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span data-visual-start-date>{trend.points[0]?.date}</span><span data-visual-end-date>{trend.points[trend.points.length - 1]?.date}</span></div>
      <ol className="sr-only" aria-label="Semantic history fallback">
        {trend.points.map((point, index) => <li key={point.date}>{point.date}: index {point.value}, change {point.change_pct ?? "not recorded"}{index === trend.currentIndex ? ", current" : ""}</li>)}
      </ol>
    </figure>
  );
}

export function ThemeContext({ workspace, showTrajectory = true }: { workspace: EvidenceWorkspace; showTrajectory?: boolean }) {
  const context = workspace.theme_context;
  if (!context) return <p className="text-sm text-slate-600">No exact-date theme context is recorded.</p>;
  const view = projectThemeContext(context);
  const strength = projectThemeStrengthSummary(context);
  const components = projectStrengthComponents(context.strength_components);
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500">Exact date {context.date} · {context.evidence_quality} evidence</p>
      <div data-theme-primary className="mt-2 border-l-2 border-cyan-700 pl-4">
        <p className="text-[10px] uppercase text-slate-500">Theme index · Strength · Rank</p>
        <p className="mt-1 font-mono text-xl font-semibold">{context.index_availability === "AVAILABLE" ? context.index_value?.toFixed(2) ?? "—" : "—"}<span className="ml-4 text-base">{strength.displayScore?.toFixed(2) ?? "—"}</span><span className="ml-4 text-base">#{context.rank ?? "—"}</span></p>
        <p className="text-xs text-slate-500">{projectPresentationAvailability(context.index_availability)} · Change {view.indexChangePct === null ? "Not recorded" : `${view.indexChangePct.toFixed(2)}%`} · Strength {strength.displayScore === null ? "Not recorded" : "Recorded"}</p>
      </div>
      {showTrajectory && <ThemeIndexTrend context={context} />}
      <details data-theme-audit className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Strength composition and theme evidence audit</summary>
        <div>
          {strength.auditPersistedScore !== null && <p className="mt-2 text-xs text-slate-600">Persisted fallback score: {strength.auditPersistedScore.toFixed(2)}. Audit only; it is not displayed as observed evidence.</p>}
          <ol className="mt-3 flex flex-wrap gap-2 text-[10px] text-slate-500" aria-label="Theme index history">{view.indexHistory.map((item) => <li key={item.date} className="border border-slate-200 px-2 py-1">{item.date} · {item.value.toFixed(2)} · {item.change_pct === null ? "Unavailable" : `${item.change_pct.toFixed(2)}%`}</li>)}</ol>
          <ul className="mt-4 grid gap-2 sm:grid-cols-3">
            {components.map((component) => <li key={component.id} className="border-l-2 border-slate-300 pl-3"><p className="text-xs font-semibold capitalize">{component.id}</p><p className="font-mono text-sm">{component.displayScore ?? "—"}</p><p className="text-[10px] text-slate-500">{component.status}</p>{component.fallbackReason && <p className="mt-1 text-[10px] text-slate-500">{component.fallbackReason}</p>}{component.auditEffectiveScore !== null && <details className="mt-1 text-[10px] text-slate-500"><summary className="flex min-h-11 cursor-pointer items-center py-3 font-semibold focus-visible:outline-2">Audit fallback value</summary><p>Persisted effective fallback: {component.auditEffectiveScore}. This value explains the existing calculation only; it is not displayed as observed evidence.</p></details>}</li>)}
          </ul>
          {view.labels.length > 0 && <div className="mt-5 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2" tabIndex={0} aria-label="Scrollable top theme labels"><table className="w-full min-w-[760px] text-left text-xs"><caption className="mb-2 text-left"><span className="block font-semibold">Top theme labels</span><span className="mt-1 block font-normal text-slate-500">Amount is persisted 成交额 / activity only; it is not net capital inflow and not institutional or northbound capital.</span></caption><thead><tr><th>Label</th><th>Strength</th><th>Average change</th><th>Up ratio</th><th>Amount</th><th>Availability</th><th>Stock count</th></tr></thead><tbody>{view.labels.map((label) => <tr key={label.label} className="border-t border-slate-200"><td className="py-2">{label.label}</td><td>{label.strength}</td><td>{label.avg_change}%</td><td>{label.up_ratio}%</td><td>{label.amount.toLocaleString()}</td><td>{label.availability}</td><td>{label.stock_count}</td></tr>)}</tbody></table></div>}
        </div>
      </details>
    </div>
  );
}
