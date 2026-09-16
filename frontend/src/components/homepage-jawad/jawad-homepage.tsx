import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import type {RelationshipGraphPresentation} from '@/lib/research-dashboard/relationship-graph';
import { buildOpportunityPulseRequestIdentity, type OpportunityPulseSeed } from "@/lib/research-dashboard/opportunity-pulse";
import { ConfiguredResearchSearch } from "@/components/research-dashboard/configured-research-search";
import { buildConfiguredSearchOwnerKey } from "@/lib/research-dashboard/configured-research-search";
import { JawadHeroEntrance } from "./jawad-hero-entrance";
import { JawadStageController } from "./jawad-stage-controller";
import { JawadStageRail } from "./jawad-stage-rail";
import { MarketSignalStage } from "./market-signal-stage";
import { OpportunityPulse } from "./opportunity-pulse";
import { LazyRelationshipGraph } from "./lazy-relationship-graph";
import type { GraphNavigation } from './relationship-graph-activation';
import type { GraphRestoreContext } from '@/lib/byod/provider-graph-history';
import styles from "./jawad-homepage.module.css";

const JawadScene = dynamic(() => import("./jawad-scene"));

type JawadHomepageProps = {
  locale: HomepageLocale;
  brand: string;
  systemLabel: string;
  proposition: string;
  focusLabel: string;
  candidateName: string | null;
  candidateHref: string | null;
  candidateJudgment: string | null;
  researchJudgmentLabel: string;
  strongestEvidenceLabel: string;
  strongestEvidence: string | null;
  primaryLimitationLabel: string;
  primaryLimitation: string | null;
  focusStatusMessage: string | null;
  focusCtaLabel: string;
  evidenceLabel: string;
  verificationStatusLabel: string;
  verificationStatus: string | null;
  evidenceCtaLabel: string;
  methodologyLabel: string;
  systemProof: ReactNode;
  emptyFocusMessage: ReactNode;
  unavailableActionMessage: ReactNode;
  ctaLabel: string;
  requestKind: string;
  requestPanel: ReactNode;
  unifiedPresentation: UnifiedHomePresentation | null;
  opportunityPulse: Readonly<{
    theme: string;
    researchDate: string;
    locale: HomepageLocale;
    seeds: readonly OpportunityPulseSeed[];
  }> | null;
  sectionLabels: {
    researchNetwork: string;
    marketContext: string;
    researchState: string;
    evidenceOverview: string;
    signals: string;
    researchOutputs: string;
    systemProof: string;
  };
};
type ProviderJawadProps=Pick<JawadHomepageProps,'locale'|'brand'|'systemLabel'|'proposition'|'requestKind'|'requestPanel'|'sectionLabels'>&{
  unifiedPresentation?:never;opportunityPulse?:never;
  provider:{search:ReactNode;pulse:ReactNode;signal:ReactNode;graph:RelationshipGraphPresentation;navigation?:GraphNavigation;restoreContext?:GraphRestoreContext|null;onInteractionChange?:(edgeId:string|null)=>void;factorDock?:(disclaimer:ReactNode)=>ReactNode}|null;
};

export function JawadHomepage({
  locale,
  brand,
  systemLabel,
  proposition,
  requestKind,
  requestPanel,
  unifiedPresentation,
  opportunityPulse,
  sectionLabels,
  ...binding
}: JawadHomepageProps|ProviderJawadProps) {
  const provider='provider' in binding?binding.provider:null;
  return (
    <div data-jawad-homepage data-request-state={requestKind} className={styles.root}>
      <JawadScene />
      <div data-jawad-grid className={styles.grid} aria-hidden="true" />
      <div data-jawad-vignette className={styles.vignette} aria-hidden="true" />

      <JawadStageController>
      <JawadStageRail locale={locale} />
      <div className={styles.content}>
        <section
          id="research-network"
          tabIndex={-1}
          aria-label={sectionLabels.researchNetwork}
          data-kb-section="overview"
          data-workspace-stage="overview"
          className={styles.hero}
        >
          <div data-jawad-hero-copy className={styles.heroInner}>
            <div data-stage-one-narrative className={styles.heroNarrative}>
              <JawadHeroEntrance>
                <p data-jawad-hero-line className={styles.eyebrow}>{systemLabel}</p>
                <h1 data-jawad-hero-line id="research-workspace-heading" tabIndex={-1} className={styles.heroTitle}>{brand}</h1>
                <p data-jawad-hero-line data-product-proposition className={styles.proposition}>
                  {unifiedPresentation?.overview.copy.valueProposition ?? proposition}
                </p>
                {!unifiedPresentation ? requestPanel : null}
                {unifiedPresentation ? (
                  <div data-jawad-hero-search className={styles.heroSearch}>
                    <ConfiguredResearchSearch
                      key={buildConfiguredSearchOwnerKey(unifiedPresentation.overview.researchDate, locale)}
                      locale={locale}
                      date={unifiedPresentation.overview.researchDate}
                    />
                  </div>
                ) : provider?<div data-jawad-hero-search className={styles.heroSearch}>{provider.search}</div>:null}
              </JawadHeroEntrance>
            </div>
            <div data-stage-one-spatial-pulse className={styles.heroSpatialPulse}>
              {provider?provider.pulse:opportunityPulse ? (
                <OpportunityPulse
                  key={buildOpportunityPulseRequestIdentity(opportunityPulse)}
                  {...opportunityPulse}
                />
              ) : null}
            </div>
          </div>
        </section>

        <section
          id="evidence-overview"
          tabIndex={-1}
          aria-label={sectionLabels.evidenceOverview}
          data-kb-section="focus"
          data-workspace-stage="happening"
          className={`${styles.stageScaffold} ${styles.focusStage}`}
        >
          <span id="market-context" tabIndex={-1} aria-label={sectionLabels.marketContext} className={styles.anchorAlias} />
          <span id="research-state" tabIndex={-1} aria-label={sectionLabels.researchState} className={styles.anchorAlias} />
          <div data-jawad-focus-plane>
            {provider?provider.signal:unifiedPresentation ? <MarketSignalStage presentation={unifiedPresentation} /> : null}
          </div>
        </section>

        <section
          id="signals"
          tabIndex={-1}
          aria-label={sectionLabels.signals}
          data-kb-section="explore"
          data-workspace-stage="explore"
          className={`${styles.stageScaffold} ${styles.evidenceStage}`}
        >
          <span id="research-outputs" tabIndex={-1} aria-label={sectionLabels.researchOutputs} className={styles.anchorAlias} />
          <div data-jawad-evidence-plane>
            {provider||unifiedPresentation ? <LazyRelationshipGraph locale={locale} presentation={provider?.graph} navigation={provider?.navigation} onInteractionChange={provider?.onInteractionChange} factorDock={provider?.factorDock} restoreContext={provider?.restoreContext}/> : null}
          </div>
        </section>
      </div>
      </JawadStageController>
    </div>
  );
}
