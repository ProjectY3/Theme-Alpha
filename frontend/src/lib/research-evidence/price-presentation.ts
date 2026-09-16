import type { TimelineItem } from "./contract";

const PRICE_FACT_UNITS = {
  open: "price",
  high: "price",
  low: "price",
  close: "price",
  volume: "volume",
  amount: "amount",
  change_pct: "percent",
  turnover: "percent",
} as const;

type PriceFactLabel = keyof typeof PRICE_FACT_UNITS;

export interface ExactPricePoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  amount: number | null;
  changePct: number | null;
  turnover: number | null;
  sourceRefs: string[];
}

export const PRICE_REVEAL_DURATION_MS = 1100;

export interface PriceRevealFrame {
  readonly state: "initial" | "revealing" | "final";
  readonly progress: number;
  readonly candleCoverLeftPercent: number;
  readonly activityCoverBottomPercent: number;
}

export function resolvePriceRevealFrame(
  progress: number,
  reducedMotion: boolean,
): Readonly<PriceRevealFrame> {
  const safeProgress = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  const resolvedProgress = reducedMotion ? 1 : safeProgress;
  return Object.freeze({
    state:
      resolvedProgress === 0
        ? "initial"
        : resolvedProgress === 1
          ? "final"
          : "revealing",
    progress: resolvedProgress,
    candleCoverLeftPercent: resolvedProgress * 100,
    activityCoverBottomPercent: resolvedProgress * 100,
  });
}

export type PriceMarketStructure =
  | {
      state: "unavailable";
      message: string;
      points: [];
      rawAudit: TimelineItem[];
      activityNote: string;
      textAlternative: string;
    }
  | {
      state: "available";
      points: ExactPricePoint[];
      rawAudit: TimelineItem[];
      activityNote: string;
      textAlternative: string;
      priceDomain: { low: number; high: number };
      volumeMax: number | null;
    };

export function projectPriceMarketStructure(
  timeline: TimelineItem[],
): PriceMarketStructure {
  const rawAudit = timeline.filter((item) => item.type === "PRICE");
  const activityNote =
    "Trading Activity metrics describe trading activity, not capital flow.";
  const unavailable = (message: string): PriceMarketStructure => ({
    state: "unavailable",
    message,
    points: [],
    rawAudit,
    activityNote,
    textAlternative: "Exact timeline price structure is unavailable.",
  });

  if (!rawAudit.length) return unavailable("Timeline price evidence is unavailable.");
  const dates = new Set<string>();
  const points: ExactPricePoint[] = [];

  for (const item of rawAudit) {
    if (dates.has(item.date)) return unavailable("Duplicate PRICE date.");
    dates.add(item.date);
    const facts = new Map<PriceFactLabel, number>();
    for (const fact of item.facts) {
      if (!(fact.label in PRICE_FACT_UNITS)) return unavailable("Unknown PRICE fact label.");
      const label = fact.label as PriceFactLabel;
      if (facts.has(label)) return unavailable("Duplicate PRICE fact label.");
      if (fact.unit !== PRICE_FACT_UNITS[label]) return unavailable("Invalid PRICE fact unit.");
      if (typeof fact.value !== "number" || !Number.isFinite(fact.value)) {
        return unavailable("Non-finite PRICE fact value.");
      }
      facts.set(label, fact.value);
    }
    if (!["open", "high", "low", "close"].every((label) => facts.has(label as PriceFactLabel))) {
      return unavailable("Missing required PRICE fact.");
    }
    const open = facts.get("open")!;
    const high = facts.get("high")!;
    const low = facts.get("low")!;
    const close = facts.get("close")!;
    const volume = facts.get("volume") ?? null;
    const amount = facts.get("amount") ?? null;
    const turnover = facts.get("turnover") ?? null;
    if ([open, high, low, close].some((value) => value <= 0)) {
      return unavailable("Invalid non-positive OHLC value.");
    }
    if ([volume, amount, turnover].some((value) => value !== null && value < 0)) {
      return unavailable("Invalid negative activity value.");
    }
    if (!(low <= Math.min(open, close) && Math.max(open, close) <= high)) {
      return unavailable("Contradictory OHLC range.");
    }
    points.push({
      date: item.date,
      open,
      high,
      low,
      close,
      volume,
      amount,
      changePct: facts.get("change_pct") ?? null,
      turnover,
      sourceRefs: [...item.source_refs],
    });
  }

  const domainLow = Math.min(...points.map((point) => point.low));
  const domainHigh = Math.max(...points.map((point) => point.high));
  const volumes = points.flatMap((point) => point.volume === null ? [] : [point.volume]);
  const volumeMax = volumes.length ? Math.max(...volumes) : null;
  return {
    state: "available",
    points,
    rawAudit,
    activityNote,
    textAlternative: points
      .map(
        (point) =>
          `${point.date}: Open ${point.open}, High ${point.high}, Low ${point.low}, Close ${point.close}, Volume ${point.volume ?? "Unavailable"}`,
      )
      .join("; "),
    priceDomain: { low: domainLow, high: domainHigh },
    volumeMax,
  };
}

export function pricePosition(
  value: number,
  domain: { low: number; high: number },
): number {
  if (!Number.isFinite(value) || !Number.isFinite(domain.low) || !Number.isFinite(domain.high)) {
    throw new Error("price position values must be finite");
  }
  if (domain.high < domain.low || value < domain.low || value > domain.high) {
    throw new Error("price position is outside its domain");
  }
  if (domain.high === domain.low) return 0.5;
  return (value - domain.low) / (domain.high - domain.low);
}

export function volumeRatio(value: number, maximum: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(maximum) || value < 0 || maximum < 0) {
    throw new Error("volume ratio values must be finite and non-negative");
  }
  if (maximum === 0) return 0;
  if (value > maximum) throw new Error("volume exceeds its declared maximum");
  return value / maximum;
}
