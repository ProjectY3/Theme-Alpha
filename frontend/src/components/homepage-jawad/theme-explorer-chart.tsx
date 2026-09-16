"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ThemeStrengthChart } from "@/components/research-visualizations/theme-strength-chart";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import type { UnifiedHomePresentation } from "@/lib/research-dashboard/unified-home-presentation";
import { projectThemeExplorerSeries } from "./theme-explorer";
import { getJawadActiveStageSnapshot, subscribeToJawadStageProgress } from "./jawad-stage-progress";
import styles from "./jawad-homepage.module.css";

type History = UnifiedHomePresentation["signal"]["history"];

export function ThemeExplorerChart({ history, label, locale }: { history: History; label: string; locale: HomepageLocale }) {
  const activeStage = useSyncExternalStore(subscribeToJawadStageProgress, getJawadActiveStageSnapshot, () => 0 as const);
  const series = useMemo(() => projectThemeExplorerSeries(history), [history]);
  return <div className={styles.themeExplorerFigure} data-theme-explorer-chart><ThemeStrengthChart series={series} label={label} locale={locale} active={activeStage >= 1} /></div>;
}
