export type KeyEventActionMode = "current-snapshot" | "historical-inspection";

export type KeyEventChartTarget = Readonly<{
  date: string;
  mode: KeyEventActionMode;
}>;

function isExactIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function resolveKeyEventActionMode(
  eventDate: string,
  researchDate: string,
  inspectableDates: readonly string[],
): KeyEventActionMode | null {
  if (!inspectableDates.includes(eventDate)) return null;
  return eventDate === researchDate ? "current-snapshot" : "historical-inspection";
}

export function resolveKeyEventChartTarget(
  eventDate: string,
  researchDate: string,
  inspectableDates: readonly string[],
): KeyEventChartTarget | null {
  if (!isExactIsoDate(eventDate) || !isExactIsoDate(researchDate)) return null;
  const mode = resolveKeyEventActionMode(eventDate, researchDate, inspectableDates);
  return mode ? Object.freeze({ date: eventDate, mode }) : null;
}

export function buildKeyEventActionLabel(
  action: string,
  title: string,
  date: string,
  position: number,
  ordinalPrefix: string,
  ordinalSuffix: string,
) {
  return `${action}: ${ordinalPrefix}${position}${ordinalSuffix} · ${title} · ${date}`;
}
