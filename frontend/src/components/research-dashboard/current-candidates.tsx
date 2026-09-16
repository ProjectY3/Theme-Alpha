import Link from "next/link";

import { projectHomepageCandidates } from "@/lib/research-dashboard/home-presentation";
import type { HomepageCopy } from "@/lib/research-dashboard/homepage";

type CandidatesView = ReturnType<typeof projectHomepageCandidates>;

export function CurrentCandidates({
  candidates,
  copy,
  actionSeparated = false,
}: {
  candidates: CandidatesView;
  copy: HomepageCopy;
  actionSeparated?: boolean;
}) {
  const featured = candidates.featured;

  return (
    <section
      id="current-candidates"
      data-v4-region="current-candidates"
      data-current-focus
      className="mt-5 scroll-mt-20"
    >
      <p className="sr-only">{copy.candidates.current}</p>
      <h2 className="sr-only">{copy.candidates.choose}</h2>

      {featured ? (
        <article
          data-featured-candidate
          aria-describedby="research-strongest-evidence research-primary-limitation"
          className="relative mt-3"
        >
          <div
            data-current-focus-result
            className="current-focus-result relative z-[1] min-w-0 py-5 sm:py-7"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--experience-accent-strong)]">
                    {copy.candidates.focus}
                  </p>
                  <h3
                    data-motion-stage="result-emerges"
                    data-motion-at="1.2"
                    data-motion-result="company"
                    className="experience-heading mt-1 break-words text-3xl leading-tight sm:text-4xl"
                  >
                    {featured.name}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-[var(--experience-ink-faint)]">
                    {featured.code}
                  </p>
                </div>
              </div>

              <div className="mt-4 max-w-2xl">
                <div data-why-this-subject>
                  <p className="text-xs font-semibold text-[var(--experience-ink-muted)]">
                    {copy.candidates.why}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-[var(--experience-ink)] sm:text-base">
                    {featured.reason}
                  </p>
                </div>
              </div>

              {!actionSeparated ? <CurrentCandidateAction candidates={candidates} copy={copy} /> : null}
            </div>
          </div>
        </article>
      ) : (
        <p className="mt-3 border-l-2 border-[var(--experience-rule)] py-3 pl-5 text-sm leading-6 text-[var(--experience-ink-muted)]">
          {copy.candidates.none}
        </p>
      )}
    </section>
  );
}

export function CurrentCandidateAction({
  candidates,
  copy,
  primaryActionAttribute,
}: {
  candidates: CandidatesView;
  copy: HomepageCopy;
  primaryActionAttribute?: "data-primary-research-action";
}) {
  const featured = candidates.featured;
  if (!featured) return null;

  return featured.href ? (
    <Link
      href={featured.href}
      data-motion-stage="verify"
      data-motion-at="2.0"
      data-motion-result="verify"
      {...(primaryActionAttribute
        ? { [primaryActionAttribute]: "" }
        : {})}
      className="v4-featured-action mt-4 inline-flex min-h-11 items-center whitespace-nowrap rounded-[var(--dm-radius-control)] bg-[var(--experience-accent-strong)] px-4 text-sm font-semibold text-[var(--dm-inverse-canvas)] outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--experience-accent-strong)]"
    >
      {copy.candidates.exploreResearch}
    </Link>
  ) : (
    <p className="mt-5 text-sm text-[var(--experience-ink-muted)]">
      {copy.candidates.unavailableDetail}
    </p>
  );
}

export function SupportingCandidates({ candidates, copy }: { candidates: CandidatesView; copy: HomepageCopy }) {
  if (candidates.supporting.length === 0) return null;

  return (
    <section
      data-supporting-candidates
      aria-labelledby="supporting-candidates-heading"
      className="research-stage-extension research-continuity-section supporting-research-section experience-page"
    >
      <div className="mx-auto max-w-7xl">
        <h2
          id="supporting-candidates-heading"
          className="experience-heading text-lg text-[var(--experience-ink)] sm:text-xl"
        >
          {copy.candidates.supporting}
        </h2>
        <ol role="list" data-supporting-research-paths className="supporting-research-paths">
          {candidates.supporting.map((supporting) => {
            const stateLabel = {
              COMPLETE: copy.candidates.stateComplete,
              CONSTRAINED: copy.candidates.stateConstrained,
              INSUFFICIENT: copy.candidates.stateInsufficient,
            }[supporting.state];
            return (
              <li
                key={supporting.code}
                data-supporting-research-path
                className="supporting-research-path relative"
              >
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <h3 className="experience-heading min-w-0 break-words [overflow-wrap:anywhere] text-xl text-[var(--experience-ink)] sm:text-2xl">
                      {supporting.name}
                      <span className="ml-3 font-mono text-xs font-normal text-[var(--experience-ink-faint)]">
                        {supporting.code}
                      </span>
                    </h3>
                    <p className="text-xs font-semibold text-[var(--experience-ink-muted)]">
                      {stateLabel}
                    </p>
                  </div>
                  <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--experience-ink-muted)] sm:text-base sm:leading-7">
                    {supporting.reason}
                  </p>
                  {supporting.href ? (
                    <Link
                      href={supporting.href}
                      className="mt-4 inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-[var(--experience-accent-strong)] underline-offset-4 transition-transform hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--experience-accent-strong)] active:translate-y-px motion-reduce:transition-none motion-reduce:active:transform-none"
                    >
                      {copy.candidates.explore}
                    </Link>
                  ) : (
                    <p className="mt-4 text-sm text-[var(--experience-ink-faint)]">
                      {copy.candidates.unavailableDetail}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
