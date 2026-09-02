import assert from "node:assert/strict";
import test from "node:test";
import assistantMessages from "../.test-build-assistant/assistant-messages.js";

const {
  ASSISTANT_PRIORITY_LABEL,
  ASSISTANT_SESSION_LABEL,
  fetchAssistantSummary,
  fetchAssistantMessages,
} = assistantMessages;

test("assistant labels use plain Chinese session and priority text", () => {
  assert.equal(ASSISTANT_SESSION_LABEL.pre_market, "盘前");
  assert.equal(ASSISTANT_SESSION_LABEL.intraday, "盘中");
  assert.equal(ASSISTANT_SESSION_LABEL.post_market, "盘后");
  assert.equal(ASSISTANT_PRIORITY_LABEL.critical, "紧急");
  assert.equal(ASSISTANT_PRIORITY_LABEL.warning, "注意");
  assert.equal(ASSISTANT_PRIORITY_LABEL.info, "观察");
});

test("fetchAssistantMessages applies filters and returns messages", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return {
      ok: true,
      json: async () => ({
        messages: [
          {
            id: 1,
            date: "2026-06-05",
            theme: "AI",
            session: "intraday",
            priority: "critical",
            title: "READY: 顺络电子",
            body: "站回 VWAP。",
            action: "可以小仓观察。",
            reason: "趋势确认。",
            code: "000001",
            name: "顺络电子",
            source: "alert",
            status: "new",
            created_at: "2026-06-05 10:00:00",
          },
        ],
        total: 1,
      }),
    };
  };

  const result = await fetchAssistantMessages({
    baseUrl: "http://api.test",
    fetcher,
    theme: "AI",
    session: "intraday",
    limit: 20,
  });

  assert.equal(
    calls[0],
    "http://api.test/assistant/messages?theme=AI&session=intraday&limit=20",
  );
  assert.equal(result.total, 1);
  assert.equal(result.messages[0].title, "READY: 顺络电子");
});

test("fetchAssistantMessages throws on failed request", async () => {
  await assert.rejects(
    fetchAssistantMessages({
      baseUrl: "http://api.test",
      fetcher: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    }),
    /Assistant messages request failed \(500\)/,
  );
});

test("fetchAssistantSummary loads unread counts", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    return {
      ok: true,
      json: async () => ({
        latest_date: "2026-06-05",
        theme: "AI",
        total: 5,
        unread: 4,
        critical_unread: 2,
        by_session: {
          pre_market: { total: 1, unread: 1, critical_unread: 0 },
          intraday: { total: 3, unread: 2, critical_unread: 2 },
          post_market: { total: 1, unread: 1, critical_unread: 0 },
        },
      }),
    };
  };

  const result = await fetchAssistantSummary({
    baseUrl: "http://api.test",
    fetcher,
    theme: "AI",
  });

  assert.equal(calls[0], "http://api.test/assistant/summary?theme=AI");
  assert.equal(result.unread, 4);
  assert.equal(result.by_session.intraday.critical_unread, 2);
});

test("fetchAssistantSummary throws on failed request", async () => {
  await assert.rejects(
    fetchAssistantSummary({
      baseUrl: "http://api.test",
      fetcher: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    }),
    /Assistant summary request failed \(503\)/,
  );
});

test("public assistant API exports only read helpers", () => {
  assert.equal(assistantMessages.generateAssistantMessages, undefined);
  assert.equal(assistantMessages.runAssistantMessages, undefined);
  assert.equal(assistantMessages.markAssistantMessageRead, undefined);
});
