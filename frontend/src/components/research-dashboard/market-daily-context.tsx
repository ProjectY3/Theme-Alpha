import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import {
  projectHomepageContextPointMarkers,
  projectHomepageMarketContext,
} from "@/lib/research-dashboard/home-presentation";
import { formatHomepageMarketState, type HomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage";

export function MarketDailyContext({ workspace, copy, locale }: { workspace: EvidenceWorkspace; copy: HomepageCopy; locale: HomepageLocale }) {
  const view = projectHomepageMarketContext(workspace);
  const markers = projectHomepageContextPointMarkers(view.points, view.contextDate);
  return (
    <section
      id="market-context"
      tabIndex={-1}
      className="header-destination-target research-continuity-section market-context-section experience-page"
    >
      <div className="mx-auto max-w-7xl">
        <h2 className="experience-heading max-w-2xl text-2xl sm:text-3xl">{copy.market.title}</h2>

        {view.source === "unavailable" ? (
          <p className="mt-5 max-w-2xl text-sm leading-6 text-[var(--experience-ink-muted)]">
            {copy.market.unavailableContext}
          </p>
        ) : (
          <div className="market-context-instrument mt-5 max-w-4xl" data-market-context-source={view.source}>
            <p data-market-primary-state className="text-lg font-semibold text-[var(--experience-ink)]">
              {view.source === "market"
                ? formatHomepageMarketState(locale, view.primaryState)
                : view.primaryState === "THEME_CONTEXT_OBSERVED"
                  ? copy.market.themeObserved
                  : copy.market.themeLimited}
            </p>

            {view.points.length > 0 ? (
              <ol role="list" className="market-context-trajectory mt-5" aria-label={copy.market.trajectoryLabel}>
                {view.source === "market"
                  ? view.points.map((point, index) => {
                    const marker = markers[index];
                    return (
                      <li
                        key={point.date}
                        aria-current={marker === "current" ? "date" : undefined}
                        className="market-context-trajectory__point"
                        data-market-state={point.status.toLowerCase()}
                      >
                        <span>{formatHomepageMarketState(locale, point.status)}</span>
                        <time dateTime={point.date}>{point.date}</time>
                        {marker ? (
                          <span className="market-context-trajectory__marker">
                            {marker === "current" ? copy.market.currentState : copy.market.latestRecord}
                          </span>
                        ) : null}
                      </li>
                    );
                  })
                  : view.points.map((point, index) => {
                    const marker = markers[index];
                    return (
                      <li
                        key={point.date}
                        aria-current={marker === "current" ? "date" : undefined}
                        className="market-context-trajectory__point"
                      >
                        <span>{copy.market.themePoint}</span>
                        <time dateTime={point.date}>{point.date}</time>
                        {marker ? (
                          <span className="market-context-trajectory__marker">
                            {marker === "current" ? copy.market.currentState : copy.market.latestRecord}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
              </ol>
            ) : null}

            <p className="mt-4 text-sm text-[var(--experience-ink-muted)]">
              {copy.market.dateLabel}: <time dateTime={workspace.research_date}>{workspace.research_date}</time>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
