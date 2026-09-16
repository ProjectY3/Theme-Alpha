import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import styles from "./jawad-homepage.module.css";

export function MarketOverviewStage({ presentation }: { presentation: UnifiedHomePresentation["overview"] }) {
  return (
    <p data-today-judgment className={styles.todayJudgment}>
      <span>{presentation.todayJudgment}</span>
    </p>
  );
}
