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

export interface GenerateAssistantMessagesOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  theme?: string;
  date?: string;
  session?: AssistantSession | "all";
}

export interface RunAssistantMessagesOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  theme?: string;
  date?: string;
  session?: AssistantSession | "all" | "auto";
  push?: boolean;
}

export interface RunAssistantMessagesResponse {
  generated: number;
  pushed: boolean;
  session: AssistantSession | "all" | "auto";
  summary?: AssistantSummaryResponse;
}

export interface FetchAssistantSummaryOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  theme?: string;
  date?: string;
}

export interface MarkAssistantMessageReadOptions {
  baseUrl?: string;
  fetcher?: Fetcher;
  id: number;
}

export interface MarkAssistantMessageReadResponse {
  ok: boolean;
  id: number;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status?: number;
  json: () => Promise<unknown>;
}>;

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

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

export function getAssistantRecordsMessage(messages: AssistantMessage[] | null): string | null {
  if (messages === null) return "Assistant records unavailable";
  if (messages.length === 0) return "No assistant records available";
  return null;
}

export async function fetchAssistantMessages(
  options: FetchAssistantMessagesOptions = {},
): Promise<AssistantMessagesResponse> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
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
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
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

export async function generateAssistantMessages(
  options: GenerateAssistantMessagesOptions = {},
): Promise<AssistantMessagesResponse> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const fetcher = options.fetcher ?? fetch;
  const params = new URLSearchParams();
  params.set("theme", options.theme ?? "AI");
  if (options.date) params.set("date", options.date);
  if (options.session) params.set("session", options.session);
  const url = `${baseUrl}/assistant/generate?${params.toString()}`;
  const response = await fetcher(url, { method: "POST" });
  if (!response.ok) {
    throw new Error(`Assistant generation request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<AssistantMessagesResponse>;
}

export async function runAssistantMessages(
  options: RunAssistantMessagesOptions = {},
): Promise<RunAssistantMessagesResponse> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const fetcher = options.fetcher ?? fetch;
  const params = new URLSearchParams();
  params.set("theme", options.theme ?? "AI");
  if (options.date) params.set("date", options.date);
  params.set("session", options.session ?? "auto");
  if (typeof options.push === "boolean") params.set("push", String(options.push));
  const url = `${baseUrl}/assistant/run?${params.toString()}`;
  const response = await fetcher(url, { method: "POST" });
  if (!response.ok) {
    throw new Error(`Assistant run request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<RunAssistantMessagesResponse>;
}

export async function markAssistantMessageRead(
  options: MarkAssistantMessageReadOptions,
): Promise<MarkAssistantMessageReadResponse> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const fetcher = options.fetcher ?? fetch;
  const url = `${baseUrl}/assistant/messages/${options.id}/read`;
  const response = await fetcher(url, { method: "POST" });
  if (!response.ok) {
    throw new Error(`Assistant read request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<MarkAssistantMessageReadResponse>;
}
