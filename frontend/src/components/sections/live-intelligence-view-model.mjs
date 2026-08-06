function normalizeTotal(value) {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * @param {import("../../lib/assistant-messages").AssistantMessagesResponse | null} messagesResponse
 * @param {import("../../lib/assistant-messages").AssistantSummaryResponse | null} summaryResponse
 * @returns {{ messages: import("../../lib/assistant-messages").AssistantMessage[] | null, total: number | "Unavailable" }}
 */
export function resolveAssistantActivity(messagesResponse, summaryResponse) {
  const rows = Array.isArray(messagesResponse?.messages) ? messagesResponse.messages : null;
  const responseTotal = normalizeTotal(messagesResponse?.total);
  const summaryTotal = normalizeTotal(summaryResponse?.total);
  const resolvedTotal = responseTotal ?? summaryTotal;

  if (rows && rows.length > 0) {
    return {
      messages: rows,
      total: Math.max(resolvedTotal ?? 0, rows.length),
    };
  }

  if (resolvedTotal === 0) {
    return { messages: [], total: 0 };
  }

  if (resolvedTotal !== null) {
    return { messages: null, total: resolvedTotal };
  }

  return { messages: null, total: "Unavailable" };
}
