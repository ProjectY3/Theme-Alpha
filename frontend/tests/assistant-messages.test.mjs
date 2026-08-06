import assert from "node:assert/strict";
import test from "node:test";
import assistantMessages from "../.test-build-assistant/assistant-messages.js";

const {
  ASSISTANT_PRIORITY_LABEL,
  ASSISTANT_SESSION_LABEL,
  fetchAssistantSummary,
  fetchAssistantMessages,
  getAssistantRecordsMessage,
  generateAssistantMessages,
  markAssistantMessageRead,
  runAssistantMessages,
} = assistantMessages;

test("getAssistantRecordsMessage returns bounded empty and unavailable copy", () => {
  assert.equal(getAssistantRecordsMessage(null), "Assistant records unavailable");
  assert.equal(getAssistantRecordsMessage([]), "No assistant records available");
  assert.equal(
    getAssistantRecordsMessage([
      {
        date: "2026-06-05",
        theme: "AI",
        session: "intraday",
        priority: "info",
        title: "READY: raw text",
        body: "raw text",
        action: "raw text",
        reason: "raw text",
        source: "raw text",
        status: "new",
      },
    ]),
    null,
  );
});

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
  const fetcher = async (url, init) => {
    calls.push([url, init]);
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
    calls[0][0],
    "http://api.test/assistant/messages?theme=AI&session=intraday&limit=20",
  );
  assert.equal(calls[0][1], undefined);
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

test("generateAssistantMessages posts generation filters", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push([url, init?.method]);
    return {
      ok: true,
      json: async () => ({
        messages: [
          {
            date: "2026-06-05",
            theme: "AI",
            session: "pre_market",
            priority: "info",
            title: "盘前作战纪律",
            body: "先看大盘。",
            action: "等条件确认。",
            reason: "系统生成。",
            source: "advisor",
            status: "new",
          },
        ],
        total: 1,
      }),
    };
  };

  const result = await generateAssistantMessages({
    baseUrl: "http://api.test",
    fetcher,
    theme: "AI",
    session: "pre_market",
  });

  assert.deepEqual(calls, [
    ["http://api.test/assistant/generate?theme=AI&session=pre_market", "POST"],
  ]);
  assert.equal(result.total, 1);
  assert.equal(result.messages[0].session, "pre_market");
});

test("runAssistantMessages posts auto session and push flags", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push([url, init?.method]);
    return {
      ok: true,
      json: async () => ({
        generated: 2,
        pushed: true,
        session: "auto",
        summary: {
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
        },
      }),
    };
  };

  const result = await runAssistantMessages({
    baseUrl: "http://api.test",
    fetcher,
    theme: "AI",
    session: "auto",
    push: true,
  });

  assert.deepEqual(calls, [
    ["http://api.test/assistant/run?theme=AI&session=auto&push=true", "POST"],
  ]);
  assert.equal(result.generated, 2);
  assert.equal(result.pushed, true);
  assert.equal(result.session, "auto");
  assert.equal(result.summary.unread, 4);
});

test("runAssistantMessages throws on failed request", async () => {
  await assert.rejects(
    runAssistantMessages({
      baseUrl: "http://api.test",
      fetcher: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    }),
    /Assistant run request failed \(500\)/,
  );
});

test("markAssistantMessageRead posts an ack request", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push([url, init?.method]);
    return {
      ok: true,
      json: async () => ({ ok: true, id: 42 }),
    };
  };

  const result = await markAssistantMessageRead({
    baseUrl: "http://api.test",
    fetcher,
    id: 42,
  });

  assert.deepEqual(calls, [["http://api.test/assistant/messages/42/read", "POST"]]);
  assert.deepEqual(result, { ok: true, id: 42 });
});
