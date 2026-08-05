import type { MarketStatus } from "./api";

export type MarketStatusCode = "GREEN" | "YELLOW" | "ORANGE" | "RED" | "UNKNOWN";
export type MarketIndexKey = "sh" | "hs300" | "zz500" | "zz1000" | "cyb";

export interface MarketOverviewIndex {
  key: MarketIndexKey;
  label: string;
  changePct: number | null;
  changeLabel: string;
  direction: "up" | "down" | "flat" | "unknown";
}

export interface MarketPositionAdvice {
  percent: number;
  label: string;
  description: string;
  tone: "positive" | "caution" | "risk" | "danger" | "neutral";
}

export interface MarketOverviewHistoryPoint {
  date: string | null;
  status: MarketStatusCode;
  averageChange: number | null;
}

export interface MarketOverview {
  date: string | null;
  status: MarketStatusCode;
  statusLabel: string;
  position: MarketPositionAdvice;
  indices: MarketOverviewIndex[];
  availableIndexCount: number;
  averageChange: number | null;
  strongestIndex: MarketOverviewIndex | null;
  weakestIndex: MarketOverviewIndex | null;
  detail: string;
  message: string | null;
  history: MarketOverviewHistoryPoint[];
  recordCount: number | null;
}

export interface MarketHistoryResponse {
  data: MarketStatus[];
  total: number;
}

export interface FetchMarketOverviewOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  historyDays?: number;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status?: number;
  json: () => Promise<unknown>;
}>;

type RawMarketStatus = Partial<MarketStatus> & {
  changes?: Partial<Record<MarketIndexKey, number | null>>;
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const MARKET_INDEXES: Array<{ key: MarketIndexKey; label: string }> = [
  { key: "sh", label: "上证指数" },
  { key: "hs300", label: "沪深300" },
  { key: "zz500", label: "中证500" },
  { key: "zz1000", label: "中证1000" },
  { key: "cyb", label: "创业板" },
];

const STATUS_LABELS: Record<MarketStatusCode, string> = {
  GREEN: "健康",
  YELLOW: "谨慎",
  ORANGE: "高风险",
  RED: "极端风险",
  UNKNOWN: "未知",
};

const POSITION_ADVICE: Record<MarketStatusCode, MarketPositionAdvice> = {
  GREEN: {
    percent: 100,
    label: "满仓",
    description: "市场健康，可按系统信号正常执行。",
    tone: "positive",
  },
  YELLOW: {
    percent: 70,
    label: "七成",
    description: "市场转谨慎，控制追高和单票集中度。",
    tone: "caution",
  },
  ORANGE: {
    percent: 30,
    label: "三成",
    description: "高风险环境，仅保留确认度较高的仓位。",
    tone: "risk",
  },
  RED: {
    percent: 0,
    label: "空仓",
    description: "极端风险状态，禁止新增买入。",
    tone: "danger",
  },
  UNKNOWN: {
    percent: 50,
    label: "五成",
    description: "市场未完成评估，先按保守仓位处理。",
    tone: "neutral",
  },
};

export function buildMarketOverview(
  rawStatus: RawMarketStatus | null | undefined,
  rawHistory: RawMarketStatus[] = [],
  recordCount: number | null = rawHistory.length,
): MarketOverview {
  const status = normalizeStatus(rawStatus?.status);
  const indices = MARKET_INDEXES.map(({ key, label }) => {
    const changePct = readIndexChange(rawStatus, key);
    return {
      key,
      label,
      changePct,
      changeLabel: formatChangePct(changePct),
      direction: getDirection(changePct),
    };
  });
  const available = indices.filter((index) => index.changePct !== null);
  const averageChange = average(available.map((index) => index.changePct as number));
  const ranked = [...available].sort((a, b) => (b.changePct as number) - (a.changePct as number));

  return {
    date: rawStatus?.date ?? null,
    status,
    statusLabel: STATUS_LABELS[status],
    position: POSITION_ADVICE[status],
    indices,
    availableIndexCount: available.length,
    averageChange,
    strongestIndex: ranked[0] ?? null,
    weakestIndex: ranked[ranked.length - 1] ?? null,
    detail: rawStatus?.detail ?? "",
    message: rawStatus?.message ?? null,
    recordCount,
    history: rawHistory.map((point) => ({
      date: point.date ?? null,
      status: normalizeStatus(point.status),
      averageChange: average(
        MARKET_INDEXES
          .map(({ key }) => readIndexChange(point, key))
          .filter((value): value is number => value !== null),
      ),
    })),
  };
}

export async function fetchMarketOverview(
  options: FetchMarketOverviewOptions = {},
): Promise<MarketOverview> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const fetcher = options.fetcher ?? fetch;
  const historyDays = options.historyDays ?? 30;

  const [statusResult, historyResult] = await Promise.allSettled([
    requestJson<RawMarketStatus>(fetcher, `${baseUrl}/market/status`),
    requestJson<MarketHistoryResponse>(
      fetcher,
      `${baseUrl}/market/history?days=${encodeURIComponent(String(historyDays))}`,
    ),
  ]);
  const status = statusResult.status === "fulfilled" ? statusResult.value : null;
  const history = historyResult.status === "fulfilled" ? historyResult.value : null;

  return buildMarketOverview(status, history?.data ?? [], history?.total ?? null);
}

async function requestJson<T>(fetcher: Fetcher, url: string): Promise<T> {
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Market overview request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<T>;
}

function normalizeStatus(status: unknown): MarketStatusCode {
  return status === "GREEN" || status === "YELLOW" || status === "ORANGE" || status === "RED"
    ? status
    : "UNKNOWN";
}

function readIndexChange(
  rawStatus: RawMarketStatus | null | undefined,
  key: MarketIndexKey,
): number | null {
  const flatValue = rawStatus?.[`${key}_change` as keyof RawMarketStatus];
  const nestedValue = rawStatus?.changes?.[key];
  const value = flatValue ?? nestedValue;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getDirection(value: number | null): MarketOverviewIndex["direction"] {
  if (value === null) return "unknown";
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

function formatChangePct(value: number | null): string {
  if (value === null) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  return Math.round((total / values.length) * 100) / 100;
}
