import { JawadHomepage } from "@/components/homepage-jawad/jawad-homepage";
import { SystemProofSection } from "@/components/research-dashboard/system-proof-section";
import { projectHomepageBriefing, projectHomepageCandidates } from "@/lib/research-dashboard/home-presentation";
import { getHomepageCopy, projectHomepageRequestState, type HomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage";
import { selectOpportunityPulseSeeds } from "@/lib/research-dashboard/opportunity-pulse";
import { projectUnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import type { EvidenceRequestState } from "@/lib/research-evidence/request-machine";

export function HomepageV2({ theme, locale, state, onRetry }: { theme: string; date?: string; locale: HomepageLocale; state: EvidenceRequestState; onRetry: () => void }) {
  const copy = getHomepageCopy(locale);
  const workspace = state.kind === "data" ? state.workspace : null;
  const candidates = workspace ? projectHomepageCandidates(workspace, theme, locale) : { featured: null, supporting: [] };
  const request = projectHomepageRequestState(state);
  const featured = candidates.featured;
  const briefing = workspace ? projectHomepageBriefing(workspace, locale) : null;
  const unifiedPresentation = workspace
    ? projectUnifiedHomePresentation(
        workspace,
        [{
          name: workspace.theme.name,
          display_name: workspace.theme.display_name,
          stock_count: workspace.theme.universe_size,
        }],
        locale,
      )
    : null;
  const opportunityPulseSeeds = workspace ? selectOpportunityPulseSeeds(workspace.ranking.items) : [];
  const focusStatusMessage =
    state.kind === "idle" || state.kind === "loading"
      ? copy.request.loading
      : state.kind === "empty"
        ? copy.request.emptyTitle
        : state.kind === "error"
          ? copy.request.errorTitle
          : featured
            ? null
            : copy.candidates.none;

  return (
    <JawadHomepage
      locale={locale}
      brand={copy.product.name}
      systemLabel={copy.product.systemLabel}
      proposition={copy.product.proposition}
      focusLabel={copy.candidates.focus}
      candidateName={featured?.name ?? null}
      candidateHref={featured?.href ?? null}
      candidateJudgment={featured?.reason ?? null}
      researchJudgmentLabel={copy.candidates.why}
      strongestEvidenceLabel={copy.briefing.strongestEvidence}
      strongestEvidence={featured?.strongestEvidence?.text ?? null}
      primaryLimitationLabel={copy.briefing.primaryLimitation}
      primaryLimitation={featured?.primaryLimitation ?? null}
      focusStatusMessage={focusStatusMessage}
      focusCtaLabel={copy.candidates.exploreResearch}
      evidenceLabel={copy.evidence.secondaryTitle}
      verificationStatusLabel={copy.briefing.supportStatus}
      verificationStatus={featured ? briefing?.statusLabel ?? null : null}
      evidenceCtaLabel={copy.evidence.continueVerification}
      methodologyLabel={copy.nav.methodology}
      systemProof={<SystemProofSection workspace={workspace} copy={copy} />}
      emptyFocusMessage={workspace && !featured ? copy.candidates.none : null}
      unavailableActionMessage={featured && !featured.href ? copy.candidates.unavailableDetail : null}
      ctaLabel={copy.candidates.enterResearch}
      unifiedPresentation={unifiedPresentation}
      opportunityPulse={workspace ? {
        theme,
        researchDate: workspace.research_date,
        locale,
        seeds: opportunityPulseSeeds,
      } : null}
      requestKind={request.kind}
      requestPanel={!workspace ? <HomepageRequestPanel state={state} request={request} copy={copy} onRetry={onRetry} /> : null}
      sectionLabels={{
        researchNetwork: copy.sections.researchNetwork,
        marketContext: copy.sections.marketContext,
        researchState: copy.sections.researchState,
        evidenceOverview: copy.sections.evidenceOverview,
        signals: copy.sections.signals,
        researchOutputs: copy.sections.researchOutputs,
        systemProof: copy.sections.systemProof,
      }}
    />
  );
}

function HomepageRequestPanel({ state, request, copy, onRetry }: { state: EvidenceRequestState; request: ReturnType<typeof projectHomepageRequestState>; copy: HomepageCopy; onRetry: () => void }) {
  if (state.kind === "data") return null;
  if (state.kind === "idle" || state.kind === "loading") return <p role="status">{copy.request.loading}</p>;
  if (state.kind === "empty") return <div><h2 id="request-empty-heading" tabIndex={-1}>{copy.request.emptyTitle}</h2><p>{state.empty.message}</p>{state.empty.available_dates.length > 0 ? <p>{copy.request.availableDates}: {state.empty.available_dates.join(" · ")}</p> : null}</div>;
  return <div role="alert"><h2 id="request-error-heading" tabIndex={-1}>{copy.request.errorTitle}</h2><p>{state.error.message}</p>{request.retryable ? <button id="retry-evidence-button" type="button" onClick={onRetry}>{copy.request.retry}</button> : null}</div>;
}
