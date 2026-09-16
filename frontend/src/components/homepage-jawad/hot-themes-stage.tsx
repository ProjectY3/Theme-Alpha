import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

export function HotThemesStage({ presentation }: { presentation: UnifiedHomePresentation }) {
  const themes = presentation.themes.slice(0, 3);
  const [featured, ...supporting] = themes;
  if (!featured) return null;

  return (
    <article id="hot-themes" className={styles.hotThemesSurface} aria-labelledby="hot-themes-heading">
      <header className={styles.a2StageHeader}>
        <p className={styles.a2Kicker}>{presentation.themeCopy.kicker}</p>
        <h2 id="hot-themes-heading">{presentation.themeCopy.title}</h2>
      </header>
      <div data-a2-featured-theme className={styles.hotThemeFeatured}>
        <strong>{featured.name}</strong>
        <span>{featured.stateLabel}</span>
        <p>{featured.reason}</p>
      </div>
      {supporting.length > 0 ? (
        <ol data-a2-limited-theme-list className={styles.hotThemeLimitedList}>
          {supporting.map((theme) => (
            <li key={theme.id}>
              <span>{theme.name}</span>
              <strong>{theme.stateLabel}</strong>
              <small>{theme.reason}</small>
            </li>
          ))}
        </ol>
      ) : null}
    </article>
  );
}
