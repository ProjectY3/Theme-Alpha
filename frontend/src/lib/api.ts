const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export type AdvisorResearchState = "ready" | "confirm" | "wait" | "avoid";

export interface AdvisorCandidate {
  code?: string | null;
  name?: string | null;
  labels?: string[] | null;
  primary_label_count?: number | null;
  score?: number | null;
  execution_score?: number | null;
  reason?: string | null;
  trigger?: string | null;
  risk?: string | null;
}

export interface AdvisorMainline {
  label?: string | null;
  strength?: number | null;
  rank_change?: number | null;
  confidence?: "high" | "normal" | "low" | null;
  leader_names?: string[] | null;
}

export interface AdvisorReport {
  date?: string | null;
  theme?: string;
  confidence?: "low" | "normal" | "high";
  summary?: string;
  mainlines?: AdvisorMainline[] | null;
  intraday?: Partial<Record<AdvisorResearchState, AdvisorCandidate[]>>;
}

export interface ResearchWatchlistCandidate {
  company: string | null;
  code: string | null;
  themes: string[];
  whySelected: string;
  evidenceSummary: string;
  researchConfidenceScore: number | null;
  researchState: "ready" | "confirm";
  riskFactors: string[];
  rank: number;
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

export function buildDailyResearchWatchlist(
  report: AdvisorReport | null,
  limit = 5,
): ResearchWatchlistCandidate[] {
  if (!report || limit <= 0) return [];

  const selected = [
    ...(report.intraday?.ready ?? []).map((candidate) => ({ candidate, researchState: "ready" as const })),
    ...(report.intraday?.confirm ?? []).map((candidate) => ({ candidate, researchState: "confirm" as const })),
  ].slice(0, limit);

  return selected.map(({ candidate, researchState }, index) => {
    const rank = index + 1;
    const candidateThemes = candidate.labels?.filter(
      (label): label is string => typeof label === "string" && label.length > 0,
    ) ?? [];
    const themes = candidateThemes.length > 0 ? candidateThemes : (report.theme ? [report.theme] : []);
    const primaryLabelCount = finiteNumber(candidate.primary_label_count);
    const researchConfidenceScore = finiteNumber(candidate.score) ?? finiteNumber(candidate.execution_score);
    const stateLabel = researchState === "ready" ? "Ready Evidence" : "Needs Confirmation";
    const themeSummary = themes.length > 0 ? `Themes: ${themes.join(", ")}.` : "Themes: none persisted.";
    const scoreSummary = researchConfidenceScore === null
      ? "Candidate-ranking research score unavailable."
      : `Candidate-ranking research score: ${researchConfidenceScore} (not a probability).`;
    const overlapSummary = primaryLabelCount === null
      ? "Primary label count unavailable."
      : `Primary label count: ${primaryLabelCount}.`;

    return {
      company: typeof candidate.name === "string" ? candidate.name : null,
      code: typeof candidate.code === "string" ? candidate.code : null,
      themes,
      whySelected: primaryLabelCount !== null && primaryLabelCount > 0
        ? `${stateLabel} · research rank ${rank} · primary theme overlap ${primaryLabelCount}.`
        : `${stateLabel} · research rank ${rank}.`,
      evidenceSummary: `${themeSummary} ${overlapSummary} ${scoreSummary}`,
      researchConfidenceScore,
      researchState,
      riskFactors: buildResearchRiskFactors(candidate, researchState),
      rank,
    };
  });
}

function buildResearchRiskFactors(
  candidate: AdvisorCandidate,
  researchState: "ready" | "confirm",
): string[] {
  const source = [candidate.risk, candidate.trigger]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  const factors: string[] = [];

  if (/\u8ffd\u9ad8|\u6da8\u5e45\u504f\u9ad8/.test(source)) {
    factors.push("Current valuation and market position require further validation.");
  }
  if (/\u56de\u8e29|\u7a81\u7834|\u7ad9\u7a33|\u5747\u7ebf|\u4ef7\u683c\u7ed3\u6784/.test(source)) {
    factors.push("Price structure requires further confirmation.");
  }
  if (/\u91cf\u80fd|\u6210\u4ea4/.test(source)) {
    factors.push("Evidence strength depends on sustained market participation.");
  }
  if (/\u4e3b\u7ebf|\u4e3b\u9898|\u6392\u540d/.test(source)) {
    factors.push("Theme strength and ranking stability require continued monitoring.");
  }

  if (factors.length > 0) return factors.slice(0, 2);
  return [
    researchState === "ready"
      ? "Research evidence should be reviewed against persisted records."
      : "Additional research confirmation is required before priority changes.",
  ];
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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
  extra?: unknown;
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
