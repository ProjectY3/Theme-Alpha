import assert from "node:assert/strict";
import test from "node:test";
import api from "../.test-build/api.js";
import marketOverview from "../.test-build/market-overview.js";

const { buildMarketOverview, fetchMarketOverview } = marketOverview;
const { buildResearchStateCounts, buildResearchStateSummary, fetchAdvisorReport } = api;

test("buildResearchStateCounts maps intraday advisor arrays to the four research states", () => {
  const counts = buildResearchStateCounts({
    intraday: {
      ready: [{ id: 1 }, { id: 2 }],
      confirm: [{ id: 3 }],
      wait: [{ id: 4 }, { id: 5 }, { id: 6 }],
      avoid: [{ id: 7 }],
    },
  });

  assert.deepEqual(counts, [
    { key: "ready", label: "Ready Evidence", count: 2 },
    { key: "confirm", label: "Needs Confirmation", count: 1 },
    { key: "wait", label: "Monitoring", count: 3 },
    { key: "avoid", label: "Risk Flagged", count: 1 },
  ]);
});

test("buildResearchStateCounts returns zero counts when advisor arrays are missing", () => {
  assert.deepEqual(buildResearchStateCounts({}), [
    { key: "ready", label: "Ready Evidence", count: 0 },
    { key: "confirm", label: "Needs Confirmation", count: 0 },
    { key: "wait", label: "Monitoring", count: 0 },
    { key: "avoid", label: "Risk Flagged", count: 0 },
  ]);
});

test("buildResearchStateSummary uses only bounded research state labels and counts", () => {
  const summary = buildResearchStateSummary({
    summary: "READY / CONFIRM / AVOID: raw terminal text must not be displayed",
    intraday: {
      ready: [{ id: 1 }, { id: 2 }],
      confirm: [{ id: 3 }],
      wait: [],
      avoid: [{ id: 4 }, { id: 5 }, { id: 6 }],
    },
  });

  assert.equal(
    summary,
    "Ready Evidence: 2 · Needs Confirmation: 1 · Monitoring: 0 · Risk Flagged: 3",
  );
  assert.equal(summary.includes("READY"), false);
  assert.equal(summary.includes("CONFIRM"), false);
  assert.equal(summary.includes("AVOID"), false);
});

test("buildResearchStateSummary reports unavailable advisor output exactly", () => {
  assert.equal(buildResearchStateSummary(null), "Advisor output unavailable");
});

test("fetchAdvisorReport requests the themed advisor report with GET semantics", async () => {
  const calls = [];
  const report = { date: "2026-06-05", theme: "AI", summary: "report" };
  const fetcher = async (...args) => {
    calls.push(args);
    return { ok: true, json: async () => report };
  };

  assert.deepEqual(
    await fetchAdvisorReport({ baseUrl: "http://api.test/", theme: "AI", fetcher }),
    report,
  );
  assert.deepEqual(calls, [["http://api.test/daily-report/advisor?theme=AI"]]);
});

test("fetchAdvisorReport rejects failed responses with the response status", async () => {
  await assert.rejects(
    fetchAdvisorReport({
      baseUrl: "http://api.test",
      fetcher: async () => ({
        ok: false,
        status: 503,
        json: async () => ({ message: "temporarily unavailable" }),
      }),
    }),
    /503/,
  );
});

test("buildMarketOverview normalizes status, position advice, and index rows", () => {
  const overview = buildMarketOverview({
    date: "2026-06-05",
    status: "GREEN",
    sh_change: 0.8,
    hs300_change: 1.1,
    zz500_change: -0.2,
    zz1000_change: null,
    cyb_change: 2.3,
    detail: "weighted_avg=+0.92%",
  });

  assert.equal(overview.date, "2026-06-05");
  assert.equal(overview.status, "GREEN");
  assert.equal(overview.statusLabel, "健康");
  assert.equal(overview.position.percent, 100);
  assert.equal(overview.indices.length, 5);
  assert.deepEqual(
    overview.indices.map((index) => [index.key, index.label, index.changePct]),
    [
      ["sh", "上证指数", 0.8],
      ["hs300", "沪深300", 1.1],
      ["zz500", "中证500", -0.2],
      ["zz1000", "中证1000", null],
      ["cyb", "创业板", 2.3],
    ],
  );
  assert.equal(overview.availableIndexCount, 4);
  assert.equal(overview.averageChange, 1);
  assert.deepEqual(
    overview.indices.map((index) => [index.key, index.changeLabel]),
    [
      ["sh", "+0.80%"],
      ["hs300", "+1.10%"],
      ["zz500", "-0.20%"],
      ["zz1000", "—"],
      ["cyb", "+2.30%"],
    ],
  );
  assert.equal(overview.strongestIndex.key, "cyb");
  assert.equal(overview.weakestIndex.key, "zz500");
});

test("buildMarketOverview returns a conservative UNKNOWN model when status data is absent", () => {
  const overview = buildMarketOverview(null);

  assert.equal(overview.date, null);
  assert.equal(overview.status, "UNKNOWN");
  assert.equal(overview.statusLabel, "未知");
  assert.equal(overview.position.percent, 50);
  assert.equal(overview.availableIndexCount, 0);
  assert.equal(overview.averageChange, null);
  assert.equal(overview.strongestIndex, null);
  assert.equal(overview.weakestIndex, null);
  assert.equal(overview.history.length, 0);
});

test("fetchMarketOverview loads latest status and bounded history with an injected fetcher", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    if (url.endsWith("/market/status")) {
      return {
        ok: true,
        json: async () => ({ date: "2026-06-05", status: "YELLOW", sh_change: -0.9 }),
      };
    }
    if (url.endsWith("/market/history?days=5")) {
      return {
        ok: true,
        json: async () => ({
          data: [
            { date: "2026-06-04", status: "GREEN", sh_change: 0.4 },
            { date: "2026-06-05", status: "YELLOW", sh_change: -0.9 },
          ],
          total: 27,
        }),
      };
    }
    throw new Error(`unexpected url ${url}`);
  };

  const overview = await fetchMarketOverview({
    baseUrl: "http://api.test",
    fetcher,
    historyDays: 5,
  });

  assert.deepEqual(calls, [
    "http://api.test/market/status",
    "http://api.test/market/history?days=5",
  ]);
  assert.equal(overview.status, "YELLOW");
  assert.equal(overview.history.length, 2);
  assert.equal(overview.recordCount, 27);
  assert.equal(overview.history[0].status, "GREEN");
});

test("fetchMarketOverview preserves history when the latest status is unavailable", async () => {
  const fetcher = async (url) => {
    if (url.endsWith("/market/status")) {
      return {
        ok: false,
        status: 503,
        json: async () => ({ message: "temporarily unavailable" }),
      };
    }
    if (url.endsWith("/market/history?days=5")) {
      return {
        ok: true,
        json: async () => ({
          data: [
            { date: "2026-06-04", status: "GREEN", sh_change: 0.4 },
            { date: "2026-06-05", status: "YELLOW", sh_change: -0.9 },
          ],
          total: 27,
        }),
      };
    }
    throw new Error(`unexpected url ${url}`);
  };

  const overview = await fetchMarketOverview({
    baseUrl: "http://api.test",
    fetcher,
    historyDays: 5,
  });

  assert.equal(overview.status, "UNKNOWN");
  assert.equal(overview.recordCount, 27);
  assert.equal(overview.history.length, 2);
  assert.equal(overview.history[0].status, "GREEN");
});

test("fetchMarketOverview keeps latest status when history is unavailable", async () => {
  const fetcher = async (url) => {
    if (url.endsWith("/market/status")) {
      return {
        ok: true,
        json: async () => ({ date: "2026-06-05", status: "ORANGE", cyb_change: -2.1 }),
      };
    }
    return {
      ok: false,
      status: 503,
      json: async () => ({ message: "temporarily unavailable" }),
    };
  };

  const overview = await fetchMarketOverview({
    baseUrl: "http://api.test",
    fetcher,
    historyDays: 5,
  });

  assert.equal(overview.status, "ORANGE");
  assert.equal(overview.history.length, 0);
  assert.equal(overview.recordCount, null);
  assert.equal(overview.indices.find((index) => index.key === "cyb").changePct, -2.1);
});
