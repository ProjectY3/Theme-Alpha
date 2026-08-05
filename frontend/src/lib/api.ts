const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export type AdvisorResearchState = "ready" | "confirm" | "wait" | "avoid";

export interface AdvisorReport {
  date?: string | null;
  theme?: string;
  confidence?: "low" | "normal" | "high";
  summary?: string;
  intraday?: Partial<Record<AdvisorResearchState, unknown[]>>;
}

export interface ResearchStateCount {
  key: AdvisorResearchState;
  label: string;
  count: number;
}

export interface FetchAdvisorReportOptions {
  baseUrl?: string;
  theme?: string;
  fetcher?: (url: string) => Promise<{
    ok: boolean;
    status?: number;
    json: () => Promise<unknown>;
  }>;
}

const RESEARCH_STATE_LABELS: Record<AdvisorResearchState, string> = {
  ready: "Ready Evidence",
  confirm: "Needs Confirmation",
  wait: "Monitoring",
  avoid: "Risk Flagged",
};

export function buildResearchStateCounts(report: AdvisorReport | null): ResearchStateCount[] {
  return (Object.keys(RESEARCH_STATE_LABELS) as AdvisorResearchState[]).map((key) => ({
    key,
    label: RESEARCH_STATE_LABELS[key],
    count: report?.intraday?.[key]?.length ?? 0,
  }));
}

export function buildResearchStateSummary(report: AdvisorReport | null): string {
  if (!report) return "Advisor output unavailable";
  return buildResearchStateCounts(report)
    .map((state) => `${state.label}: ${state.count}`)
    .join(" · ");
}

export async function fetchAdvisorReport(
  options: FetchAdvisorReportOptions = {},
): Promise<AdvisorReport> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const theme = options.theme ?? "AI";
  const fetcher = options.fetcher ?? fetch;
  const url = `${baseUrl}/daily-report/advisor?theme=${encodeURIComponent(theme)}`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Advisor report request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<AdvisorReport>;
}

export interface Theme {
  name: string;
  display_name: string;
  stock_count: number;
}

export interface Stock {
  code: string;
  name: string;
  final_score: number;
  rating: string;
  correlation_score: number;
  tech_score: number;
  overlap_score: number;
  value_score: number;
  concept_count?: number;
  rank: number;
}

export interface IndexPoint {
  date: string;
  index_value: number;
  change_pct: number;
}

export async function fetchThemes(): Promise<Theme[]> {
  const res = await fetch(`${API_BASE}/themes`);
  const data = await res.json();
  return data.themes;
}

export async function fetchRanking(name: string): Promise<{ stocks: Stock[]; total: number }> {
  const res = await fetch(`${API_BASE}/themes/${name}/ranking`);
  return res.json();
}

export async function fetchIndex(name: string, days = 60): Promise<{ data: IndexPoint[]; latest_value: number | null; latest_change: number | null }> {
  const res = await fetch(`${API_BASE}/themes/${name}/index?days=${days}`);
  return res.json();
}

export async function refreshTheme(name: string): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/themes/${name}/refresh`, { method: "POST" });
  return res.json();
}

export interface MarketStatus {
  date: string;
  status: "GREEN" | "YELLOW" | "ORANGE" | "RED" | "UNKNOWN";
  sh_change?: number | null;
  hs300_change?: number | null;
  zz500_change?: number | null;
  zz1000_change?: number | null;
  cyb_change?: number | null;
  detail?: string;
  message?: string;
}

export interface Signal {
  id: number;
  signal_type: "market" | "buy" | "sell" | "risk" | "theme";
  theme: string | null;
  code: string | null;
  name: string | null;
  date: string;
  content: string;
  level: "info" | "warning" | "critical";
  created_at: string;
}

export async function fetchMarketStatus(): Promise<MarketStatus> {
  const res = await fetch(`${API_BASE}/market/status`);
  return res.json();
}

export async function fetchSignals(params: {
  type?: string;
  days?: number;
  theme?: string;
  code?: string;
} = {}): Promise<{ signals: Signal[]; total: number }> {
  const qs = new URLSearchParams();
  if (params.type) qs.set("signal_type", params.type);
  if (params.days) qs.set("days", String(params.days));
  if (params.theme) qs.set("theme", params.theme);
  if (params.code) qs.set("code", params.code);
  const url = `${API_BASE}/signals${qs.toString() ? "?" + qs.toString() : ""}`;
  const res = await fetch(url);
  return res.json();
}

export interface StockDaily {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  amount: number;
  change_pct: number;
}

export interface ScoreRecord {
  date: string;
  theme: string;
  code: string;
  name: string;
  final_score: number;
  rating: string;
  correlation_score: number;
  tech_score: number;
  overlap_score: number;
  value_score: number;
}

export interface StockDetail {
  code: string;
  name: string;
  themes: { name: string; display_name: string; stock_name: string }[];
  daily: StockDaily[];
  scores_history: ScoreRecord[];
  signals: Signal[];
}

export async function fetchStockDetail(code: string, days = 60): Promise<StockDetail> {
  const res = await fetch(`${API_BASE}/stocks/${code}?days=${days}`);
  if (!res.ok) throw new Error(`Stock ${code} not found`);
  return res.json();
}
