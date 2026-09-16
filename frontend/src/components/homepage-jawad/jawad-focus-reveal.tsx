import Link from "next/link";
import type { ReactNode } from "react";
import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

type FocusPresentation = UnifiedHomePresentation["focus"];

export function JawadFocusReveal({
  presentation,
  children,
}: {
  presentation: FocusPresentation | null;
  children?: ReactNode;
}) {
  if (presentation === null) {
    return <div data-jawad-focus-reveal>{children}</div>;
  }

  return (
    <div data-jawad-focus-reveal className={styles.a3FocusDepth}>
      <article
        id="current-focus"
        tabIndex={-1}
        data-jawad-focus-surface
        className={`${styles.focusSurface} ${styles.a3FocusSurface}`}
        aria-labelledby="jawad-focus-heading"
      >
        <p className={styles.focusSurfaceKicker}>{presentation.copy.kicker}</p>
        <h2 id="jawad-focus-heading" className={styles.focusSurfaceTitle}>
          {presentation.candidateName ?? presentation.copy.kicker}
        </h2>

        <div className={styles.focusSurfaceNarrative}>
          <div data-focus-research-judgment>
            <p className={styles.focusSurfaceLabel}>{presentation.copy.judgmentLabel}</p>
            <p className={styles.focusSurfaceBody}>{presentation.judgment ?? presentation.copy.judgmentUnavailable}</p>
          </div>
          <div data-focus-strongest-evidence>
            <p className={styles.focusSurfaceLabel}>{presentation.copy.strongestEvidenceLabel}</p>
            <p className={styles.focusSurfaceBody}>{presentation.strongestEvidence ?? presentation.copy.supportUnavailable}</p>
          </div>
          <div data-focus-primary-limitation>
            <p className={styles.focusSurfaceLabel}>{presentation.copy.primaryLimitationLabel}</p>
            <p className={styles.focusSurfaceBody}>{presentation.primaryLimitation ?? presentation.copy.limitationUnavailable}</p>
          </div>
        </div>

        <div className={styles.a3VerificationState}>
          <span>{presentation.copy.verificationLabel}</span>
          <strong>{presentation.verificationLabel ?? presentation.copy.verificationUnavailable}</strong>
        </div>
        <div data-focus-actions className={styles.a3EvidenceActions}>
          {presentation.actions.primary ? (
            <Link href={presentation.actions.primary.href} data-focus-research-action className={`${styles.cta} ${styles.focusCta}`}>
              {presentation.actions.primary.label}<span aria-hidden="true">↗</span>
            </Link>
          ) : null}
          <Link href={presentation.actions.secondary.href} className={styles.a3FullResearchLink}>
            {presentation.actions.secondary.label}<span aria-hidden="true">↓</span>
          </Link>
        </div>
      </article>
    </div>
  );
}
