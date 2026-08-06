import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

const adapterUrl = process.env.EVIDENCE_CHAIN_ADAPTER_BUILD
  ? pathToFileURL(process.env.EVIDENCE_CHAIN_ADAPTER_BUILD).href
  : new URL("../.test-build-evidence-chain/evidence-chain.js", import.meta.url).href;
const { EVIDENCE_CHAIN_FOOTER, buildEvidenceChains } = await import(adapterUrl);

const report = {
  date: "2026-08-06",
  theme: "Fallback Theme",
  mainlines: [
    { label: "Compute", strength: 91.5, rank_change: -1, confidence: "high", leader_names: ["Alpha"] },
    { label: "Robotics", strength: Number.NaN, rank_change: null, confidence: undefined },
    { label: "Fallback Theme", strength: 77, rank_change: 1, confidence: "normal" },
    { label: "Not Selected", strength: 44, rank_change: 2, confidence: "low" },
  ],
  intraday: {
    ready: [
      {
        code: "000001",
        name: "Alpha",
        labels: ["Compute", "Cloud"],
        score: 88.5,
        primary_label_count: 2,
        reason: "\u4e70\u5165 raw reason",
        trigger: "\u56de\u8e29 raw trigger",
        risk: "\u8ffd\u9ad8 raw risk",
      },
      { code: "000002", name: "Beta", score: Number.NaN },
      { code: "000003", name: "Gamma", labels: ["Robotics"], score: 70 },
      { code: "000004", name: "Delta", labels: ["Compute"], score: 69 },
    ],
    confirm: [
      { code: "000005", name: "Epsilon", labels: ["Compute"], score: 68 },
      { code: "000006", name: "Zeta", labels: ["Compute"], score: 67 },
    ],
    wait: [{ code: "000007", name: "Wait", labels: ["Compute"], score: 99 }],
    avoid: [{ code: "000008", name: "Avoid", labels: ["Compute"], score: 98 }],
  },
};

const signals = [
  { signal_type: "buy", code: "000001", date: "2026-08-06", content: "\u4e70\u5165 secret", extra: { raw: true } },
  { signal_type: "buy", code: "000001", date: "2026-08-06", content: "duplicate category" },
  { signal_type: "sell", code: "000001", date: "2026-08-06", content: "\u5356\u51fa secret" },
  { signal_type: "risk", code: "000001", date: "2026-08-06", content: "\u6b62\u635f secret" },
  { signal_type: "theme", code: "000001", date: "2026-08-06", content: "ignored theme" },
  { signal_type: "market", code: "000001", date: "2026-08-06", content: "ignored market" },
  { signal_type: "unknown", code: "000001", date: "2026-08-06", content: "ignored unknown" },
  { signal_type: "buy", code: "999999", date: "2026-08-06", content: "wrong code" },
  { signal_type: "buy", code: "000001", date: "2026-08-05", content: "wrong date" },
];

test("buildEvidenceChains preserves watchlist order, rank, limit, and ready/confirm membership", () => {
  const chains = buildEvidenceChains(report, signals, null);

  assert.deepEqual(chains.map((chain) => chain.candidate.code), [
    "000001", "000002", "000003", "000004", "000005",
  ]);
  assert.deepEqual(chains.map((chain) => chain.candidate.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(chains.map((chain) => chain.candidate.researchState), [
    "ready", "ready", "ready", "ready", "confirm",
  ]);
  assert.equal(chains.some((chain) => chain.candidate.code === "000007"), false);
  assert.equal(chains.some((chain) => chain.candidate.code === "000008"), false);
});

test("Evidence Observations use only closed categories matched by exact code and report date", () => {
  const chains = buildEvidenceChains(report, signals, null);

  assert.deepEqual(chains[0].evidenceObservations, [
    "Research opportunity observation",
    "Risk observation",
    "Risk condition observation",
  ]);
  assert.deepEqual(chains[1].evidenceObservations, ["Unavailable"]);
});

test("Supporting Context intersects candidate themes and preserves only finite persisted values", () => {
  const chains = buildEvidenceChains(report, signals, {
    date: "2026-08-07",
    status: "RED",
    history: [
      { date: "2026-08-05", status: "YELLOW" },
      { date: "2026-08-06", status: "GREEN" },
    ],
  });

  assert.deepEqual(chains[0].supportingContext.mainlines, [{
    label: "Compute",
    strength: 91.5,
    rankChange: -1,
    confidence: "high",
  }]);
  assert.equal(chains[1].supportingContext.mainlines, "Unavailable");
  assert.deepEqual(chains[2].supportingContext.mainlines, [{
    label: "Robotics",
    strength: "Unavailable",
    rankChange: "Unavailable",
    confidence: "Unavailable",
  }]);
  assert.equal(
    chains[0].supportingContext.rankingScore,
    "Candidate-ranking research score: 88.5 (not a probability).",
  );
  assert.equal(chains[1].supportingContext.rankingScore, "Unavailable");
  assert.deepEqual(chains[0].supportingContext.market, {
    date: "2026-08-06",
    status: "GREEN",
  });
});

test("Supporting Context accepts direct exact-date market only and otherwise reports Unavailable", () => {
  const exact = buildEvidenceChains(report, [], { date: "2026-08-06", status: "ORANGE", history: [] });
  const stale = buildEvidenceChains(report, [], { date: "2026-08-07", status: "RED", history: [] });

  assert.deepEqual(exact[0].supportingContext.market, { date: "2026-08-06", status: "ORANGE" });
  assert.equal(stale[0].supportingContext.market, "Unavailable");
});

test("interpretation, risk and footer are deterministic and null reports create no placeholders", () => {
  const chains = buildEvidenceChains(report, [], null);

  assert.equal(chains[0].interpretation, "Current evidence meets the priority research screening criteria.");
  assert.equal(chains[4].interpretation, "Additional evidence confirmation is required.");
  assert.deepEqual(chains[0].riskAndInvalidation, [
    "Current valuation and market position require further validation.",
    "Price structure requires further confirmation.",
  ]);
  assert.equal(chains[1].riskAndInvalidation, "Unavailable");
  assert.equal(chains[0].footer, EVIDENCE_CHAIN_FOOTER);
  assert.equal(
    EVIDENCE_CHAIN_FOOTER,
    "Evidence is matched by persisted identifiers and report date. Association is shown; causality is not inferred.",
  );
  assert.deepEqual(buildEvidenceChains(null, signals, null), []);
});

test("candidate fields use Unavailable when persisted candidate identity or labels are absent", () => {
  const chains = buildEvidenceChains({
    date: "2026-08-06",
    theme: "Fallback Theme",
    mainlines: [{ label: "Fallback Theme", strength: 77, rank_change: 1, confidence: "normal" }],
    intraday: { ready: [{ score: 50 }], confirm: [] },
  });

  assert.deepEqual(chains[0].candidate, {
    company: "Unavailable",
    code: "Unavailable",
    themes: "Unavailable",
    researchState: "ready",
    rank: 1,
  });
  assert.equal(chains[0].supportingContext.mainlines, "Unavailable");
  assert.equal(chains[0].riskAndInvalidation, "Unavailable");
});

test("adapter output isolates all raw payload fields and prohibited terminal language", () => {
  const rendered = JSON.stringify(buildEvidenceChains(report, signals, {
    date: "2026-08-06",
    status: "GREEN",
    detail: "\u4ea4\u6613\u4fe1\u53f7 raw market detail",
  }));

  for (const rawFragment of ["raw reason", "raw trigger", "raw risk", "secret", "content", "extra"]) {
    assert.equal(rendered.includes(rawFragment), false, `leaked raw fragment: ${rawFragment}`);
  }
  for (const prohibitedTerm of [
    "\u4e70\u5165",
    "\u5356\u51fa",
    "\u6b62\u635f",
    "\u4ed3\u4f4d",
    "\u76ee\u6807\u4ef7",
    "\u4ea4\u6613\u4fe1\u53f7",
  ]) {
    assert.equal(rendered.includes(prohibitedTerm), false, `leaked prohibited term: ${prohibitedTerm}`);
  }
});
