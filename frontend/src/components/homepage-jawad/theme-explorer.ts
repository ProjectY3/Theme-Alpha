export type ThemeExplorerHistoryPoint = Readonly<{
  date: string;
  value: number;
}>;

export type ThemeExplorerSeriesPoint = Readonly<{
  time: string;
  value: number;
}>;

export function projectThemeExplorerSeries(
  history: readonly ThemeExplorerHistoryPoint[],
): readonly ThemeExplorerSeriesPoint[] {
  if (history.length !== 60) return [];
  const dates = new Set<string>();
  const series: ThemeExplorerSeriesPoint[] = [];
  for (const point of history) {
    if (!point.date || dates.has(point.date) || !Number.isFinite(point.value)) return [];
    dates.add(point.date);
    series.push(Object.freeze({ time: point.date, value: point.value }));
  }
  return Object.freeze(series);
}

export function resolveThemeExplorerInitialSeries(
  series: readonly ThemeExplorerSeriesPoint[],
  reducedMotion: boolean,
) {
  return reducedMotion ? series : series.slice(0, 1);
}

export function resolveThemeExplorerRevealCommand(
  hasStarted: boolean,
  activeStage: 0 | 1 | 2,
  reducedMotion: boolean,
): "WAIT" | "START" | "FINAL" | "NONE" {
  if (reducedMotion) return "FINAL";
  if (hasStarted) return "NONE";
  return activeStage === 1 ? "START" : "WAIT";
}

export function startThemeExplorerStableReveal(
  showFinalData: () => void,
  startVisualReveal: () => void,
) {
  showFinalData();
  startVisualReveal();
}

export function settleThemeExplorerStableReveal(
  cancelVisualReveal: () => void,
  showFinalData: () => void,
) {
  cancelVisualReveal();
  showFinalData();
}

export function formatThemeExplorerAxisTime(time: unknown, locale: "zh" | "en") {
  const value = formatThemeExplorerTime(time);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (locale === "zh") return `${month}月${day}日`;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${monthNames[month - 1]} ${day}`;
}

export function formatThemeExplorerTime(time: unknown) {
  if (typeof time === "string") return time;
  if (time && typeof time === "object") {
    const day = time as { year?: unknown; month?: unknown; day?: unknown };
    if (Number.isInteger(day.year) && Number.isInteger(day.month) && Number.isInteger(day.day)) {
      return `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
    }
  }
  return "";
}
