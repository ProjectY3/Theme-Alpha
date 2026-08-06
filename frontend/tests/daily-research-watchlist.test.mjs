import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const adapterUrl = process.env.WATCHLIST_ADAPTER_BUILD
  ? pathToFileURL(process.env.WATCHLIST_ADAPTER_BUILD).href
  : new URL("../.test-build-daily-research-watchlist/api.js", import.meta.url).href;
const { buildDailyResearchWatchlist } = await import(adapterUrl);

test("buildDailyResearchWatchlist prioritizes ready candidates and fills from confirm without raw terminal text", () => {
  const watchlist = buildDailyResearchWatchlist({
    theme: "AI",
    intraday: {
      ready: [
        {
          code: "000001",
          name: "Alpha",
          labels: ["AI Infrastructure", "Compute"],
          primary_label_count: 2,
          score: 88.5,
          execution_score: 91,
          reason: "\u4e70\u5165 raw reason",
          trigger: "\u56de\u8e29\u786e\u8ba4 raw trigger",
          risk: "\u8ffd\u9ad8\u98ce\u9669 raw risk",
        },
        { code: "000002", name: "Beta", labels: [], score: 72 },
        { code: "000003", name: "Gamma", labels: ["Robotics"], score: 71 },
        { code: "000004", name: "Delta", labels: ["Semiconductor"], score: 70 },
      ],
      confirm: [
        { code: "000005", name: "Epsilon", labels: ["AI Applications"], score: 69 },
        { code: "000006", name: "Zeta", labels: ["Cloud"], score: 68 },
      ],
      wait: [{ code: "000007", name: "Wait candidate", labels: ["Ignored"] }],
      avoid: [{ code: "000008", name: "Avoid candidate", labels: ["Ignored"] }],
    },
  });

  assert.deepEqual(watchlist.map((candidate) => candidate.code), [
    "000001",
    "000002",
    "000003",
    "000004",
    "000005",
  ]);
  assert.deepEqual(watchlist.map((candidate) => candidate.researchState), [
    "ready",
    "ready",
    "ready",
    "ready",
    "confirm",
  ]);
  assert.equal(watchlist[0].company, "Alpha");
  assert.deepEqual(watchlist[0].themes, ["AI Infrastructure", "Compute"]);
  assert.equal(watchlist[0].researchConfidenceScore, 88.5);
  assert.equal(watchlist[0].rank, 1);
  assert.equal(watchlist[4].rank, 5);
  assert.deepEqual(watchlist[1].themes, ["AI"]);
  assert.match(watchlist[0].whySelected, /Ready Evidence.*rank 1.*overlap 2/);
  assert.match(watchlist[0].evidenceSummary, /Candidate-ranking research score: 88.5 \(not a probability\)/);
  assert.deepEqual(watchlist[0].riskFactors, [
    "Current valuation and market position require further validation.",
    "Price structure requires further confirmation.",
  ]);

  const rendered = JSON.stringify(watchlist);
  for (const rawTerm of [
    "\u4e70\u5165",
    "\u76ee\u6807\u4ef7",
    "\u6b62\u635f",
    "\u8ffd\u9ad8",
    "\u5356\u51fa",
    "\u4ed3\u4f4d",
  ]) {
    assert.equal(rendered.includes(rawTerm), false);
  }
});

test("buildDailyResearchWatchlist returns real available candidates and preserves absent scores", () => {
  const watchlist = buildDailyResearchWatchlist({
    intraday: {
      ready: [
        { code: "000009", name: "No score", labels: ["AI"], score: Number.NaN },
        { code: "000012", name: "Execution score", labels: ["AI"], execution_score: 64 },
      ],
      confirm: [],
      wait: [{ code: "000010", name: "Ignored wait" }],
      avoid: [{ code: "000011", name: "Ignored avoid" }],
    },
  }, 3);

  assert.equal(watchlist.length, 2);
  assert.equal(watchlist[0].researchConfidenceScore, null);
  assert.equal(watchlist[0].rank, 1);
  assert.match(watchlist[0].evidenceSummary, /Primary label count unavailable/);
  assert.equal(watchlist[1].researchConfidenceScore, 64);
  assert.equal(watchlist[1].rank, 2);
  assert.deepEqual(buildDailyResearchWatchlist(null), []);
});
