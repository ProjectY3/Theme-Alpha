import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";
import { formatHomepageResearchState, type HomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage";

type Summary = ReturnType<typeof projectEvidenceOverview>["summary"];

export function EvidenceUniverseSummary({ summary, copy, locale }: { summary: Summary; copy: HomepageCopy; locale: HomepageLocale }) {
  return (
    <section
      aria-labelledby="evidence-universe-heading"
      className="experience-rule border-b pb-5"
      data-has-constraints={summary.warnings.length > 0 || undefined}
    >
      <p className="experience-kicker">{copy.evidence.kicker}</p>
      <h2 id="evidence-universe-heading" className="experience-heading mt-3 text-3xl">{copy.evidence.title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--experience-ink-muted)]">
        {copy.evidence.summaryBefore} {formatHomepageResearchState(locale, summary.researchState)} {copy.evidence.summaryMiddle} {summary.researchDate} {copy.evidence.summaryAfter}
      </p>
    </section>
  );
}
