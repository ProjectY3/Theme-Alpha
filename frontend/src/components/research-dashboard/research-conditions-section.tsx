import type { HomepageCopy } from "@/lib/research-dashboard/homepage";

export function ResearchConditionsSection({ copy }: { copy: HomepageCopy }) {
  return (
    <section
      id="signals"
      tabIndex={-1}
      className="header-destination-target research-stage-extension research-continuity-section research-journey-section experience-page"
    >
      <div className="mx-auto max-w-7xl">
        <h2 className="experience-heading text-xl">{copy.journey.heading}</h2>
        <ol role="list" data-research-journey-rail className="research-journey-rail mt-7">
          {[
            copy.journey.marketNoise,
            copy.journey.signalRecognition,
            copy.journey.researchFocus,
            copy.journey.verification,
          ].map((step) => (
            <li key={step.title} className="research-journey-rail__step">
              <h3 className="text-sm font-semibold text-[var(--experience-ink)]">{step.title}</h3>
              <p className="mt-1 max-w-xs text-sm leading-6 text-[var(--experience-ink-muted)]">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
