import Link from "next/link";

import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import {
  projectEvidenceOverview,
  projectHomepageCandidates,
} from "@/lib/research-dashboard/home-presentation";
import type { HomepageCopy, HomepageLocale } from "@/lib/research-dashboard/homepage";

export function EvidenceOverview({
  workspace,
  theme,
  copy,
  locale,
}: {
  workspace: EvidenceWorkspace;
  theme: string;
  copy: HomepageCopy;
  locale: HomepageLocale;
}) {
  const view = projectEvidenceOverview(workspace, theme, locale);
  const featured = projectHomepageCandidates(workspace, theme, locale).featured;

  return (
    <section
      id="evidence-overview"
      tabIndex={-1}
      className="header-destination-target research-continuity-section evidence-entry-section experience-page"
    >
      <div className="mx-auto max-w-7xl">
        <h2 className="experience-heading text-xl">{copy.evidence.secondaryTitle}</h2>
        <ul role="list" data-verification-destination-rail className="research-destination-rail research-destination-rail--secondary">
          {featured?.href ? (
            <li>
              <Link
                href={featured.href}
                className="inline-flex min-h-11 items-center py-3 text-sm font-semibold text-[var(--experience-accent-strong)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--experience-accent-strong)]"
              >
                {copy.evidence.continueVerification}
              </Link>
            </li>
          ) : null}
          <li>
            <Link
              href={view.fullRankingHref}
              className="inline-flex min-h-11 items-center py-3 text-sm font-semibold text-[var(--experience-accent-strong)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--experience-accent-strong)]"
            >
              {copy.evidence.viewFullRanking}
            </Link>
          </li>
          <li>
            <Link
              href="#system-proof"
              className="inline-flex min-h-11 items-center py-3 text-sm font-semibold text-[var(--experience-accent-strong)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--experience-accent-strong)]"
            >
              {copy.evidence.methodology}
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}
