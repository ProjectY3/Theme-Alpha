import { resolveApiBaseUrl } from "./api-base";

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

export interface ConfiguredThemeStock {
  code: string;
  name: string;
  market: "sh" | "sz";
}

export interface ThemeStocksResponse {
  theme: string;
  display_name: string;
  stocks: ConfiguredThemeStock[];
  total: number;
}

export interface IndexPoint {
  date: string;
  index_value: number;
  change_pct: number;
}

export async function fetchThemes(signal?: AbortSignal): Promise<Theme[]> {
  const res = await fetch(`${resolveApiBaseUrl()}/themes`, { signal });
  if (!res.ok) throw new Error("Configured themes unavailable");
  const data = await res.json();
  return data.themes;
}

export async function fetchThemeStocks(name: string, signal?: AbortSignal): Promise<ThemeStocksResponse> {
  const res = await fetch(`${resolveApiBaseUrl()}/themes/${encodeURIComponent(name)}/stocks`, { signal });
  if (!res.ok) throw new Error(`Configured theme ${name} unavailable`);
  return res.json();
}

export async function fetchRanking(name: string): Promise<{ stocks: Stock[]; total: number }> {
  const res = await fetch(`${resolveApiBaseUrl()}/themes/${name}/ranking`);
  return res.json();
}

export async function fetchIndex(name: string, days = 60): Promise<{ data: IndexPoint[]; latest_value: number | null; latest_change: number | null }> {
  const res = await fetch(`${resolveApiBaseUrl()}/themes/${name}/index?days=${days}`);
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
  const res = await fetch(`${resolveApiBaseUrl()}/market/status`);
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
  const url = `${resolveApiBaseUrl()}/signals${qs.toString() ? "?" + qs.toString() : ""}`;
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

export async function fetchStockDetail(code: string, days = 60, signal?: AbortSignal): Promise<StockDetail> {
  const res = await fetch(`${resolveApiBaseUrl()}/stocks/${code}?days=${days}`, { signal });
  if (!res.ok) throw new Error(`Stock ${code} not found`);
  return res.json();
}
