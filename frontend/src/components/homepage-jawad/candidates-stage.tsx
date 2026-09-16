import Link from "next/link";
import { ConfiguredResearchSearch } from "@/components/research-dashboard/configured-research-search";
import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

type CandidatesPresentation = UnifiedHomePresentation["candidates"];

export function CandidatesStage({ presentation }: { presentation: CandidatesPresentation }) {
  const { featured } = presentation;
  const supporting = presentation.supporting.slice(0, 2);
  const emptyFocusMessage = presentation.locale === "zh"
    ? "当前没有形成新的研究焦点。"
    : "No new research focus has formed yet.";

  return (
    <section
      id="research-subjects"
      data-a3-candidates-stage
      tabIndex={-1}
      aria-labelledby="research-subjects-heading"
      className={styles.exploreComposition}
    >
      <div className={styles.currentFocusRegion}>
        <h2 id="research-subjects-heading" className={styles.exploreHeading}>{presentation.copy.featuredLabel}</h2>
        <article id="current-focus" tabIndex={-1} data-current-focus className={styles.currentFocusSurface}>
          {featured ? (
            <>
              <p className={styles.focusTheme}>{featured.themeLabel}</p>
              <h3>{featured.name}</h3>
              <p className={styles.researchReason}>{featured.reason}</p>
            </>
          ) : (
            <p className={styles.unframedUnavailable}>{emptyFocusMessage}</p>
          )}
          {featured?.href ? (
            <Link href={featured.href} className={styles.researchObjectLink}>
              {presentation.copy.candidateActionLabel}<span aria-hidden="true">↗</span>
            </Link>
          ) : null}
        </article>
      </div>

      <div
        data-other-research-object
        data-supporting-candidates-max="2"
        className={styles.otherResearchObjects}
      >
        <h2 className={styles.exploreHeading}>{presentation.copy.supportingLabel}</h2>
        <div className={styles.researchObjectRows}>
          {supporting.map((candidate) => (
            <article key={candidate.code} data-research-object-row className={styles.researchObjectRow}>
              <div>
                <p className={styles.focusTheme}>{candidate.themeLabel}</p>
                <h3>{candidate.name}</h3>
                <p className={styles.researchReason}>{candidate.reason}</p>
              </div>
              {candidate.href ? (
                <Link href={candidate.href} aria-label={`${presentation.copy.candidateActionLabel}: ${candidate.name}`} className={styles.researchObjectLink}>
                  {presentation.copy.candidateActionLabel}<span aria-hidden="true">↗</span>
                </Link>
              ) : null}
            </article>
          ))}
        </div>
      </div>

      <div className={styles.exploreActions}>
        <ConfiguredResearchSearch
          locale={presentation.locale}
          date={presentation.researchDate}
          targetId="research-subject-search"
          inputId="research-subject-search-input"
        />
        <Link href={presentation.fullResearchHref} className={styles.viewAllResearchLink}>
          {presentation.copy.fullResearchLabel}<span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
