import Link from "next/link";
import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

type EvidencePresentation = UnifiedHomePresentation["evidence"];

export function EvidenceStage({
  presentation,
  methodologyLabel,
}: {
  presentation: EvidencePresentation;
  methodologyLabel: string;
}) {
  return (
    <article
      id="research-evidence"
      tabIndex={-1}
      data-jawad-evidence-surface
      data-a3-evidence-teaser
      className={`${styles.evidenceSurface} ${styles.a3EvidenceSurface}`}
      aria-labelledby="jawad-evidence-heading"
    >
      <p className={styles.focusSurfaceKicker}>{presentation.copy.kicker}</p>
      <h2 id="jawad-evidence-heading" className={styles.evidenceSurfaceTitle}>
        {presentation.candidateName ?? presentation.copy.title}
      </h2>

      <div className={styles.evidenceStatus}>
        <p className={styles.focusSurfaceLabel}>{presentation.copy.verificationLabel}</p>
        <p className={styles.evidenceStatusValue}>{presentation.verificationLabel ?? presentation.copy.verificationUnavailable}</p>
      </div>

      <div className={styles.evidenceNarrative}>
        <div data-evidence-supporting-evidence>
          <p className={styles.focusSurfaceLabel}>{presentation.copy.strongestEvidenceLabel}</p>
          <p className={styles.focusSurfaceBody}>{presentation.strongestEvidence ?? presentation.copy.supportUnavailable}</p>
        </div>
        <div data-evidence-limitation>
          <p className={styles.focusSurfaceLabel}>{presentation.copy.primaryLimitationLabel}</p>
          <p className={styles.focusSurfaceBody}>{presentation.primaryLimitation ?? presentation.copy.limitationUnavailable}</p>
        </div>
      </div>

      <div data-evidence-timeline>
        <p className={styles.focusSurfaceLabel}>{presentation.copy.timelineLabel}</p>
        {presentation.timelineTeaser ? (
          <p className={styles.focusSurfaceBody}>
            <time dateTime={presentation.timelineTeaser.date}>{presentation.timelineTeaser.date}</time>
            {" · "}{presentation.timelineTeaser.label}
          </p>
        ) : (
          <p className={styles.focusSurfaceBody}>{presentation.copy.timelineUnavailable}</p>
        )}
      </div>

      <div className={styles.a3EvidenceActions}>
        {presentation.actions.primary ? (
          <Link
            href={presentation.actions.primary.href}
            data-evidence-research-action
            className={`${styles.cta} ${styles.evidenceCta}`}
          >
            {presentation.actions.primary.label}<span aria-hidden="true">↗</span>
          </Link>
        ) : null}
        <Link href={presentation.actions.secondary.href} className={styles.a3FullResearchLink}>
          {presentation.actions.secondary.label}<span aria-hidden="true">↗</span>
        </Link>
        <Link
          href="#system-proof"
          data-methodology-secondary-link
          className={styles.a3FullResearchLink}
        >
          {methodologyLabel}<span aria-hidden="true">↘</span>
        </Link>
      </div>
    </article>
  );
}
