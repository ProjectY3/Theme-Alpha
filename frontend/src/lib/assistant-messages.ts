import { resolveApiBaseUrl } from "./api-base";

export type AssistantSession = "pre_market" | "intraday" | "post_market";
export type AssistantPriority = "critical" | "warning" | "info";

export interface AssistantMessage {
  id?: number;
  date: string;
  theme: string | null;
  session: AssistantSession;
  priority: AssistantPriority;
  title: string;
  body: string;
  action: string;
  reason: string;
  code?: string | null;
  name?: string | null;
  source: string;
  status: string;
  created_at?: string;
}
export interface AssistantMessagesResponse {
  messages: AssistantMessage[];
  total: number;
}

export interface AssistantSessionSummary {
  total: number;
  unread: number;
  critical_unread: number;
}

export interface AssistantSummaryResponse {
  latest_date: string | null;
  theme: string | null;
  total: number;
  unread: number;
  critical_unread: number;
  by_session: Record<AssistantSession, AssistantSessionSummary>;
}

export interface FetchAssistantMessagesOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  theme?: string;
  date?: string;
  session?: AssistantSession;
  status?: string;
  limit?: number;
}

export interface FetchAssistantSummaryOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  theme?: string;
  date?: string;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status?: number;
  json: () => Promise<unknown>;
}>;

export const ASSISTANT_SESSION_LABEL: Record<AssistantSession, string> = {
  pre_market: "盘前",
  intraday: "盘中",
  post_market: "盘后",
};

export const ASSISTANT_PRIORITY_LABEL: Record<AssistantPriority, string> = {
  critical: "紧急",
  warning: "注意",
  info: "观察",
};

export async function fetchAssistantMessages(
  options: FetchAssistantMessagesOptions = {},
): Promise<AssistantMessagesResponse> {
  const baseUrl = resolveApiBaseUrl(options.baseUrl);
  const fetcher = options.fetcher ?? fetch;
  const params = new URLSearchParams();
  params.set("theme", options.theme ?? "AI");
  if (options.date) params.set("date", options.date);
  if (options.session) params.set("session", options.session);
  if (options.status) params.set("status", options.status);
  if (options.limit) params.set("limit", String(options.limit));
  const url = `${baseUrl}/assistant/messages?${params.toString()}`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Assistant messages request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<AssistantMessagesResponse>;
}

export async function fetchAssistantSummary(
  options: FetchAssistantSummaryOptions = {},
): Promise<AssistantSummaryResponse> {
  const baseUrl = resolveApiBaseUrl(options.baseUrl);
  const fetcher = options.fetcher ?? fetch;
  const params = new URLSearchParams();
  params.set("theme", options.theme ?? "AI");
  if (options.date) params.set("date", options.date);
  const url = `${baseUrl}/assistant/summary?${params.toString()}`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Assistant summary request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<AssistantSummaryResponse>;
}
