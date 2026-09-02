import type { EvidenceRequestState } from "@/lib/research-evidence/request-machine";
import { projectHeroProof, projectHomepageRequestState, projectHomepageSectionOwners, projectHomepageWorkspace } from "@/lib/research-dashboard/homepage";
import { Hero3D } from "@/components/scene-3d/hero-3d";
import { MarketDailyContext } from "./market-daily-context";
import { ResearchEngineState } from "./research-engine-state";
import { ResearchConditionsSection } from "./research-conditions-section";
import { ResearchOutputsSection } from "./research-outputs-section";
import { SystemProofSection } from "./system-proof-section";
import { EvidenceOverview } from "./evidence-overview";

export function HomepageV2({ theme, date, state, onRetry }: { theme: string; date?: string; state: EvidenceRequestState; onRetry: () => void }) {
  const workspace = state.kind === "data" ? state.workspace : null;
  const projection = workspace ? projectHomepageWorkspace(workspace) : null;
  const request = projectHomepageRequestState(state);
  const sectionOwners = projectHomepageSectionOwners(state);
  const heroProof = projectHeroProof(state);
  const status = state.kind === "loading" || state.kind === "idle"
    ? "Loading"
    : state.kind === "empty"
      ? "No snapshot"
      : state.kind === "error"
        ? "Unavailable"
        : projection!.researchState;
  return (
    <div className="min-h-screen bg-white" data-request-state={request.kind}>
      <section id="research-network" tabIndex={-1} className="relative scroll-mt-16 bg-[#020208] text-white">
        <Hero3D theme={theme} date={date} proof={heroProof} />
        <div className="relative z-30 mx-auto -mt-24 grid max-w-7xl grid-cols-3 gap-px border border-white/10 bg-white/10 px-px text-xs sm:grid-cols-5">
          <HeroFact label="Research date" value={projection?.researchDate ?? date ?? status} />
          <HeroFact label="Market state" value={projection?.marketState ?? "Unavailable"} />
          <HeroFact label="Research state" value={projection?.researchState ?? status} />
          <HeroFact label="Evidence coverage" value={projection?.coverage.scores ?? "Unavailable"} />
          <HeroFact label="Theme coverage" value={projection?.coverage.theme ?? "Unavailable"} />
        </div>
      </section>
      {workspace ? (
        <>
          <MarketDailyContext workspace={workspace} />
          <ResearchEngineState workspace={workspace} />
          <EvidenceOverview workspace={workspace} theme={theme} />
          <ResearchConditionsSection />
          <ResearchOutputsSection workspace={workspace} />
          <SystemProofSection workspace={workspace} />
        </>
      ) : (
        <>
          <HomepageRequestPanel state={state} request={request} onRetry={onRetry} />
          {sectionOwners.slice(1).map((section) => (
            <section key={section.id} id={section.id} tabIndex={-1} className="scroll-mt-20 border-t border-slate-200 bg-white px-4 py-8 text-slate-950 sm:px-6 lg:px-10">
              <div className="mx-auto max-w-7xl">
                <h2 className="text-lg font-semibold">{section.label}</h2>
                <p className="mt-2 text-sm text-slate-600">{section.message}</p>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function HomepageRequestPanel({ state, request, onRetry }: { state: EvidenceRequestState; request: ReturnType<typeof projectHomepageRequestState>; onRetry: () => void }) {
  if (state.kind === "data") return null;
  if (state.kind === "idle" || state.kind === "loading") {
    return <section role="status" className="min-h-64 bg-white px-4 py-14 text-slate-600 motion-reduce:animate-none">Loading exact-date research evidence…</section>;
  }
  if (state.kind === "empty") {
    return <section className="bg-white px-4 py-14 text-slate-950"><div className="mx-auto max-w-7xl"><h2 id="request-empty-heading" tabIndex={-1} className="text-3xl font-semibold">No research snapshot</h2><p className="mt-3 text-sm text-slate-600">{state.empty.message}</p>{state.empty.available_dates.length > 0 && <p className="mt-4 text-xs text-slate-500">Available dates: {state.empty.available_dates.join(" · ")}</p>}</div></section>;
  }
  return <section role="alert" className="bg-rose-50 px-4 py-14 text-rose-950"><div className="mx-auto max-w-7xl"><h2 id="request-error-heading" tabIndex={-1} className="text-3xl font-semibold">Research evidence unavailable</h2><p className="mt-3 text-sm text-rose-800">{state.error.message}</p><dl className="mt-4 text-xs text-rose-700"><div><dt className="inline">Code </dt><dd className="inline">{request.code}</dd></div><div><dt className="inline">Status </dt><dd className="inline">{request.status}</dd></div>{request.requestId && <div><dt className="inline">Request </dt><dd className="inline">{request.requestId}</dd></div>}</dl>{request.retryable && <button id="retry-evidence-button" type="button" onClick={onRetry} className="mt-5 min-h-11 bg-slate-950 px-4 text-sm font-semibold text-white outline-offset-4 focus-visible:outline-2">Retry evidence request</button>}</div></section>;
}

function HeroFact({ label, value }: { label: string; value: string }) {
  return <div className="min-h-14 bg-slate-950/90 p-2 sm:min-h-16 sm:p-3"><span className="block text-[0.58rem] uppercase tracking-[0.1em] text-white/45 sm:text-xs sm:tracking-[0.12em]">{label}</span><strong className="mt-1 block font-mono text-[0.68rem] text-white/85 sm:text-xs">{value}</strong></div>;
}
