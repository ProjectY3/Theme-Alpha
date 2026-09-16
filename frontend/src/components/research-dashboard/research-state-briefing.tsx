import { projectHomepageBriefing } from "@/lib/research-dashboard/home-presentation";
import type { HomepageCopy } from "@/lib/research-dashboard/homepage";

export function ResearchStateBriefing({
  briefing,
  copy,
  showSupportingDetails = true,
}: {
  briefing: ReturnType<typeof projectHomepageBriefing>;
  copy: HomepageCopy;
  showSupportingDetails?: boolean;
}) {
  return (
    <section
      id="research-state"
      tabIndex={-1}
      data-v4-region="research-state-briefing"
      className="mt-5 scroll-mt-20"
    >
      <div
        className={showSupportingDetails
          ? "grid gap-4"
          : "max-w-3xl"}
      >
        <div>
          <p className="experience-kicker">{copy.briefing.kicker}</p>
          <h2
            data-primary-conclusion
            className="experience-heading mt-2 max-w-3xl text-2xl leading-tight sm:text-3xl lg:text-4xl"
          >
            {briefing.conclusion}
          </h2>
          <p
            data-snapshot-metadata
            className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-[var(--experience-ink-faint)]"
          >
            <strong className="font-medium">
              {briefing.statusLabel}
            </strong>
            <span className="font-mono">
              {briefing.date}
            </span>
          </p>
        </div>
        {showSupportingDetails && (
          <ResearchJudgmentSupport briefing={briefing} copy={copy} />
        )}
      </div>
    </section>
  );
}

export function ResearchJudgmentSupport({
  briefing,
  copy,
}: {
  briefing: ReturnType<typeof projectHomepageBriefing>;
  copy: HomepageCopy;
}) {
  const strongestEvidence =
    briefing.strongestEvidence?.text ??
    copy.briefing.noSupport;
  const evidenceLabel =
    briefing.strongestEvidence?.kind === "EVIDENCE"
      ? copy.briefing.strongestEvidence
      : briefing.strongestEvidence?.kind === "CONTEXT"
        ? copy.briefing.researchContext
        : copy.briefing.supportStatus;

  return (
    <div
      data-judgment-support
      className="max-w-3xl space-y-1 sm:space-y-2"
    >
          <p className="text-sm leading-5 text-[var(--experience-ink-muted)] sm:leading-6">
            <span className="mr-2 font-semibold text-[var(--experience-ink)]">
              {evidenceLabel}
            </span>
            <span
              id="research-strongest-evidence"
              data-strongest-evidence
              data-motion-result="evidence"
              data-motion-at="1.6"
            >
              {strongestEvidence}
            </span>
          </p>
          <p className="text-sm leading-5 text-[var(--experience-ink-muted)] sm:leading-6">
            <span className="mr-2 font-semibold text-[var(--dm-limitation)]">
              {copy.briefing.primaryLimitation}
            </span>
            <span
              id="research-primary-limitation"
              data-primary-limitation
              data-motion-result="limitation"
              data-motion-at="1.6"
            >
              {briefing.primaryLimitation}
            </span>
          </p>
    </div>
  );
}
