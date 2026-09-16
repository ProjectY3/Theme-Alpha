import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

type History = UnifiedHomePresentation["signal"]["history"];

function buildThemeGeometry(history: History) {
  if (history.length < 2) return { path: "", latest: null };
  const values = history.map((point) => point.value);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const span = maximum - minimum || 1;
  const points = history.map((point, index) => ({
    x: (index / (history.length - 1)) * 100,
    y: 52 - ((point.value - minimum) / span) * 44,
  }));
  return {
    path: points.map((point, index) =>
      `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
    ).join(" "),
    latest: points[points.length - 1] ?? null,
  };
}

export function ThemeContextVisual({ history, label }: { history: History; label: string }) {
  const geometry = buildThemeGeometry(history);
  return (
    <svg className={styles.themeContextVisual} viewBox="0 0 100 60" role="img" aria-label={label} preserveAspectRatio="none">
      <path className={styles.themeContextBaseline} d="M0 52 L100 52" />
      <path className={styles.themeContextPath} d={geometry.path} pathLength="1" />
      {geometry.latest ? (
        <circle className={styles.themeContextLatest} cx={geometry.latest.x} cy={geometry.latest.y} r="1.25" />
      ) : null}
    </svg>
  );
}
