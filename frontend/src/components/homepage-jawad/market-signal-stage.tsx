import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import { ThemeExplorerChart } from "./theme-explorer-chart";
import styles from "./jawad-homepage.module.css";

export type MarketSignalView=Pick<UnifiedHomePresentation['signal'],'history'|'themeLabel'|'locale'>&{copy:{chartLabel:string;supportingChartLabel:string};stateLabel:string;intelligence:{title:string;sections:readonly {id:string;label:string;state:string;statusLabel:string;summary:string|null}[]}};
export function MarketSignalStage({ presentation }: { presentation: {signal:MarketSignalView} }) {
  const { signal } = presentation;
  const hasHistory = signal.history.length === 60;

  return (
    <div id="market-signal-context" tabIndex={-1} className={styles.happeningComposition}>
      <section id="theme-strength" tabIndex={-1} className={styles.themeStrengthRegion} aria-labelledby="theme-context-heading">
        <p className={styles.stageKicker}>{signal.themeLabel}</p>
        <h2 id="theme-context-heading">{signal.intelligence.title}</h2>
        {hasHistory ? (
          <div data-theme-context-supporting-chart className={styles.themeContextSupportingChart}>
            <p>{signal.copy.supportingChartLabel}</p>
            <ThemeExplorerChart history={signal.history} label={signal.copy.chartLabel} locale={signal.locale} />
          </div>
        ) : (
          <p className={styles.unframedUnavailable}>{signal.stateLabel}</p>
        )}
      </section>

      <aside data-theme-context-intelligence className={styles.themeContextIntelligence} aria-label={signal.intelligence.title}>
        <dl>
          {signal.intelligence.sections.map((section) => (
            <div key={section.id} data-theme-context-section={section.id} data-capability-state={section.state} className={styles.themeContextRow}>
              <dt>
                <span>{section.label}</span>
                <small>{section.statusLabel}</small>
              </dt>
              {section.summary ? (
                <dd>{section.summary}</dd>
              ) : null}
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}
