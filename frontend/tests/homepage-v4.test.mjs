import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  projectHomepageBriefing,
  projectHomepageCandidates,
  projectHomepageMarketContext,
  projectHomepageOutputs,
  projectHomepageUniverseState,
} from "../.test-build/homepage-v4/research-dashboard/home-presentation.js";

const date = "2026-08-10";

function rankingItem(rank, code, name) {
  return {
    rank,
    code,
    name,
    final_score: 90 - rank,
    rating: rank === 1 ? "AAA" : "AA",
    rating_basis: "RELATIVE_PERCENTILE_WITHIN_CONFIGURED_UNIVERSE",
    factor_summary: [],
  };
}

function workspaceFixture() {
  return {
    theme: {
      name: "AI",
      display_name: "AI",
      universe_size: 91,
    },
    research_date: date,
    research_state: "CONSTRAINED",
    conclusion: {
      status: "CONSTRAINED",
      summary: "Current research is constrained by incomplete backend evidence.",
      basis: ["Recorded score"],
      unavailable_factors: ["Persisted value factor unavailable"],
      is_investment_advice: false,
    },
    selected_company: {
      subject: {
        code: "000001",
        name: "Alpha One",
        theme: "AI",
        concepts: [],
        concept_mapping_availability: "AVAILABLE",
      },
      score: null,
      evidence_summary: [
        { id: "context", category: "CONTEXT", text: "Recorded context", source_refs: ["market"] },
        { id: "gap", category: "DATA_GAP", text: "Recorded data gap", source_refs: ["scores"] },
        { id: "support", category: "SUPPORT", text: "Observed support", source_refs: ["scores"] },
        { id: "constraint", category: "CONSTRAINT", text: "Recorded limitation", source_refs: ["scores"] },
      ],
    },
    ranking: {
      date,
      total: 4,
      sort: "FINAL_SCORE_DESC_CODE_ASC",
      items: [
        rankingItem(1, "000001", "Alpha One"),
        rankingItem(2, "000002", "Beta Two"),
        rankingItem(3, "000003", "Gamma Three"),
        rankingItem(4, "000004", "Delta Four"),
      ],
    },
    market_context: {
      date,
      status: "YELLOW",
      detail: "Persisted market breadth is mixed.",
      indices: ["sh", "hs300", "zz500", "zz1000", "cyb"].map((id) => ({
        id,
        name: id,
        change_pct: 0.5,
        availability: "AVAILABLE",
      })),
      weighted_change_pct: -0.24,
      availability: "AVAILABLE",
      evidence_quality: "FULL",
      history: [
        { date, status: "YELLOW" },
        { date: "2026-08-08", status: "GREEN" },
        { date: "2026-08-09", status: "ORANGE" },
      ],
    },
    theme_context: {
      date,
      index_value: 112.8,
      index_change_pct: 1.25,
      index_availability: "AVAILABLE",
      strength_score: 64,
      strength_components: ["momentum", "breadth", "volume"].map((id) => ({
        id,
        score: 60,
        availability: "AVAILABLE",
        calculation_state: "OBSERVED",
        fallback_reason: null,
      })),
      rank: 1,
      strength_availability: "AVAILABLE",
      evidence_quality: "FULL",
      labels: [],
      index_history: [
        { date, value: 112.8, change_pct: 1.25 },
        { date: "2026-08-09", value: 111.4, change_pct: 0.4 },
      ],
    },
    outputs: [
      { id: "ranking", label: "Ranking", href: "/themes/AI/ranking", availability: "AVAILABLE" },
      { id: "report", label: "Report", href: "/report", availability: "UNAVAILABLE" },
      { id: "theme-index", label: "Theme index", href: "", availability: "AVAILABLE" },
      { id: "signals", label: "Signals", href: "/signals", availability: "AVAILABLE" },
    ],
  };
}

test("homepage v4 presentation projections are exported", () => {
  assert.equal(typeof projectHomepageBriefing, "function");
  assert.equal(typeof projectHomepageCandidates, "function");
  assert.equal(typeof projectHomepageMarketContext, "function");
  assert.equal(typeof projectHomepageOutputs, "function");
  assert.equal(typeof projectHomepageUniverseState, "function");
});

test("universe projection forms focus only from complete supported and fully observed inputs", () => {
  const workspace = workspaceFixture();
  workspace.research_state = "COMPLETE";
  workspace.ranking.items[0].factor_summary = [
    { id: "correlation", display_score: 72, contribution: 18, availability: "AVAILABLE" },
    { id: "technical", display_score: 64, contribution: 12, availability: "AVAILABLE" },
  ];

  assert.deepEqual(projectHomepageUniverseState(workspace), {
    observation: "established",
    consistency: "aligned",
    distribution: "distinct",
    evidence: "supported",
    context: "observed",
    focus: "formed",
    description: "Established observations show aligned signals, a distinct leading group, supported evidence, and a formed research focus in observed context.",
  });
});

test("universe projection keeps constrained and insufficient research states bounded", () => {
  const workspace = workspaceFixture();
  workspace.ranking.items[0].factor_summary = [
    { id: "correlation", display_score: 72, contribution: 18, availability: "AVAILABLE" },
    { id: "technical", display_score: 64, contribution: 12, availability: "AVAILABLE" },
  ];

  assert.equal(projectHomepageUniverseState(workspace).focus, "constrained");
  workspace.research_state = "INSUFFICIENT";
  assert.equal(projectHomepageUniverseState(workspace).focus, "insufficient");
});

test("universe observation and distribution use loaded ranking items rather than declared totals", () => {
  const workspace = workspaceFixture();
  workspace.ranking.total = 91;
  workspace.ranking.items = [];
  assert.deepEqual(
    {
      observation: projectHomepageUniverseState(workspace).observation,
      distribution: projectHomepageUniverseState(workspace).distribution,
      focus: projectHomepageUniverseState(workspace).focus,
    },
    { observation: "none", distribution: "none", focus: "none" },
  );

  workspace.ranking.items = [rankingItem(1, "000001", "Alpha One")];
  assert.equal(projectHomepageUniverseState(workspace).observation, "sparse");
  assert.equal(projectHomepageUniverseState(workspace).distribution, "single");
});

test("universe evidence never crosses a featured and selected-company identity mismatch", () => {
  const workspace = workspaceFixture();
  workspace.research_state = "COMPLETE";
  workspace.selected_company.subject.code = "999999";

  const view = projectHomepageUniverseState(workspace);
  assert.equal(view.evidence, "unavailable");
  assert.equal(view.focus, "insufficient");
});

test("universe consistency ignores unavailable and non-finite factor contributions", () => {
  const workspace = workspaceFixture();
  workspace.ranking.items[0].factor_summary = [
    { id: "correlation", display_score: 72, contribution: Number.NaN, availability: "AVAILABLE" },
    { id: "technical", display_score: 64, contribution: 12, availability: "UNAVAILABLE" },
    { id: "overlap", display_score: 50, contribution: null, availability: "AVAILABLE" },
  ];
  assert.equal(projectHomepageUniverseState(workspace).consistency, "unavailable");

  workspace.ranking.items[0].factor_summary.push(
    { id: "value", display_score: 60, contribution: 8, availability: "AVAILABLE" },
  );
  assert.equal(projectHomepageUniverseState(workspace).consistency, "partial");
});

test("universe consistency distinguishes mixed contributions from aligned directional evidence", () => {
  const workspace = workspaceFixture();
  workspace.ranking.items[0].factor_summary = [
    { id: "correlation", display_score: 72, contribution: 18, availability: "AVAILABLE" },
    { id: "technical", display_score: 64, contribution: -2, availability: "AVAILABLE" },
  ];
  assert.equal(projectHomepageUniverseState(workspace).consistency, "partial");

  workspace.ranking.items[0].factor_summary[1].contribution = 0;
  assert.equal(projectHomepageUniverseState(workspace).consistency, "partial");
  workspace.ranking.items[0].factor_summary[1].contribution = 2;
  assert.equal(projectHomepageUniverseState(workspace).consistency, "aligned");

  workspace.ranking.items[0].factor_summary.push(
    { id: "overlap", display_score: 50, contribution: 0, availability: "AVAILABLE" },
  );
  assert.equal(projectHomepageUniverseState(workspace).consistency, "partial");
});

test("universe distribution uses coarse rating separation without exposing scores", () => {
  const workspace = workspaceFixture();
  workspace.ranking.items[1].rating = workspace.ranking.items[0].rating;
  assert.equal(projectHomepageUniverseState(workspace).distribution, "clustered");
  workspace.ranking.items[1].rating = "AA";
  assert.equal(projectHomepageUniverseState(workspace).distribution, "distinct");

  workspace.ranking.items[0].final_score = Number.NaN;
  assert.equal(projectHomepageUniverseState(workspace).distribution, "distinct");
  workspace.ranking.items[1].rating = workspace.ranking.items[0].rating;
  assert.equal(projectHomepageUniverseState(workspace).distribution, "clustered");
});

test("universe evidence distinguishes supported contextual and unavailable states", () => {
  const workspace = workspaceFixture();
  assert.equal(projectHomepageUniverseState(workspace).evidence, "supported");

  workspace.selected_company.evidence_summary = workspace.selected_company.evidence_summary.filter(
    (item) => item.category !== "SUPPORT",
  );
  assert.equal(projectHomepageUniverseState(workspace).evidence, "contextual");

  workspace.selected_company.evidence_summary = [];
  assert.equal(projectHomepageUniverseState(workspace).evidence, "unavailable");
});

test("universe context degrades partial quality and neutral fallback calculations", () => {
  const workspace = workspaceFixture();
  assert.equal(projectHomepageUniverseState(workspace).context, "observed");

  workspace.market_context.evidence_quality = "PARTIAL";
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");
  workspace.market_context.evidence_quality = "FULL";
  workspace.theme_context.strength_components = [
    {
      id: "breadth",
      score: 50,
      availability: "UNAVAILABLE",
      calculation_state: "NEUTRAL_FALLBACK",
      fallback_reason: "No breadth observation",
    },
  ];
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");
  assert.notEqual(projectHomepageUniverseState(workspace).focus, "formed");
});

test("universe context requires both finite available theme halves", () => {
  const workspace = workspaceFixture();
  for (const unavailableHalf of ["index", "strength"]) {
    workspace.theme_context.index_availability = "AVAILABLE";
    workspace.theme_context.strength_availability = "AVAILABLE";
    workspace.theme_context.index_value = 112.8;
    workspace.theme_context.strength_score = 64;
    if (unavailableHalf === "index") workspace.theme_context.index_availability = "UNAVAILABLE";
    else workspace.theme_context.strength_availability = "UNAVAILABLE";
    assert.equal(projectHomepageUniverseState(workspace).context, "limited");
  }

  workspace.theme_context.index_availability = "AVAILABLE";
  workspace.theme_context.strength_availability = "AVAILABLE";
  workspace.theme_context.index_value = null;
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");
  workspace.theme_context.index_value = 112.8;
  workspace.theme_context.strength_score = Number.NaN;
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");
});

test("universe context requires a finite theme index change before focus can form", () => {
  for (const indexChange of [null, Number.NaN]) {
    const workspace = workspaceFixture();
    workspace.research_state = "COMPLETE";
    workspace.theme_context.index_change_pct = indexChange;

    const view = projectHomepageUniverseState(workspace);
    assert.equal(view.context, "limited");
    assert.equal(view.focus, "constrained");
  }
});

test("universe context rejects every degraded theme strength component", () => {
  const cases = [
    { availability: "UNAVAILABLE", calculation_state: "OBSERVED", score: 60 },
    { availability: "AVAILABLE", calculation_state: "NEUTRAL_FALLBACK", score: 50 },
    { availability: "AVAILABLE", calculation_state: "NOT_COMPUTED", score: null },
    { availability: "AVAILABLE", calculation_state: "OBSERVED", score: Number.NaN },
  ];
  for (const degraded of cases) {
    const workspace = workspaceFixture();
    Object.assign(workspace.theme_context.strength_components[0], degraded);
    assert.equal(projectHomepageUniverseState(workspace).context, "limited");
  }
});

test("universe context requires complete finite market index and aggregate observations", () => {
  const workspace = workspaceFixture();
  workspace.market_context.indices[0].availability = "UNAVAILABLE";
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");

  workspace.market_context.indices[0].availability = "AVAILABLE";
  workspace.market_context.indices[0].change_pct = null;
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");

  workspace.market_context.indices[0].change_pct = 0.5;
  workspace.market_context.weighted_change_pct = null;
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");

  workspace.market_context.weighted_change_pct = Number.NaN;
  assert.equal(projectHomepageUniverseState(workspace).context, "limited");
});

test("universe focus requires a featured subject with an existing canonical detail href", () => {
  const workspace = workspaceFixture();
  workspace.research_state = "COMPLETE";
  workspace.ranking.items[0].code = "invalid-code";
  workspace.selected_company.subject.code = "invalid-code";

  const view = projectHomepageUniverseState(workspace);
  assert.equal(view.evidence, "supported");
  assert.equal(view.focus, "none");
});

test("Jawad keeps the prior universe projection isolated from the transplanted Hero", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const universe = readFileSync("src/components/research-dashboard/research-universe.tsx", "utf8");
  const css = readFileSync("src/app/globals.css", "utf8");

  assert.doesNotMatch(homepage, /projectHomepageUniverseState|<ResearchUniverse\b/);
  assert.match(homepage, /<JawadHomepage/);
  assert.doesNotMatch(jawad, /ResearchUniverse|SignalField|ResearchInstrument|Txemalon|Spline/);
  assert.match(universe, /state: HomepageUniverseState/);
  for (const hook of [
    "data-observation-state",
    "data-consistency-state",
    "data-distribution-state",
    "data-evidence-state",
    "data-context-state",
    "data-focus-state",
  ]) {
    assert.match(universe, new RegExp(hook));
  }
  assert.match(universe, /\{state\.description\}/);
  assert.doesNotMatch(universe, /not yet bound|live research data|real-time|full-market/i);
  assert.match(css, /data-observation-state="none"/);
  assert.match(css, /data-consistency-state="aligned"/);
  assert.match(css, /data-distribution-state="clustered"/);
  assert.match(css, /data-evidence-state="supported"/);
  assert.match(css, /data-context-state="limited"/);
  assert.match(css, /data-focus-state="formed"/);
  assert.doesNotMatch(css, /@keyframes\s+research-universe|animation:\s*research-universe/);
});

test("universe state selectors are restricted to static paint declarations", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const dimensions = new Set([
    "observation",
    "consistency",
    "distribution",
    "evidence",
    "context",
    "focus",
  ]);
  const covered = new Set();
  const allowedProperties = new Set(["opacity", "stroke-width", "fill", "fill-opacity", "stroke-opacity"]);
  const stateRule = /\.research-universe\[data-(observation|consistency|distribution|evidence|context|focus)-state="[^"]+"\][^{]*\{([^}]*)\}/g;

  for (const match of css.matchAll(stateRule)) {
    covered.add(match[1]);
    const declarations = match[2]
      .split(";")
      .map((declaration) => declaration.trim())
      .filter(Boolean);
    assert.ok(declarations.length > 0);
    for (const declaration of declarations) {
      const property = declaration.slice(0, declaration.indexOf(":")).trim();
      assert.equal(
        allowedProperties.has(property),
        true,
        `state selector must not change ${property}`,
      );
    }
  }

  assert.deepEqual(covered, dimensions);
});

test("briefing uses subject evidence precedence only when selected company exactly matches featured", () => {
  const workspace = workspaceFixture();
  const before = structuredClone(workspace);

  assert.deepEqual(projectHomepageBriefing(workspace), {
    statusLabel: "Evidence constrained",
    date,
    conclusion: "The current research identifies candidates, but key evidence remains incomplete.",
    strongestEvidence: {
      kind: "EVIDENCE",
      text: "Observed support",
    },
    primaryLimitation: "Recorded limitation",
  });
  assert.deepEqual(workspace, before);
});

test("briefing falls back to matching subject context and data gap when primary categories are absent", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary = workspace.selected_company.evidence_summary.filter(
    (item) => item.category !== "SUPPORT" && item.category !== "CONSTRAINT",
  );

  const briefing = projectHomepageBriefing(workspace);
  assert.deepEqual(
    {
      strongestEvidence: briefing.strongestEvidence,
      primaryLimitation: briefing.primaryLimitation,
    },
    {
      strongestEvidence: {
        kind: "CONTEXT",
        text: "Context is recorded, but no supporting evidence is available.",
      },
      primaryLimitation: "Recorded data gap",
    },
  );
  assert.equal(briefing.strongestEvidence.kind, "CONTEXT");
  assert.notEqual(briefing.strongestEvidence.kind, "EVIDENCE");
});

test("briefing mismatch and empty ranking paths use only root-owned limitation fallbacks", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.subject.code = "999999";
  workspace.selected_company.evidence_summary[2].text = "subject support must not escape";
  workspace.selected_company.evidence_summary[3].text = "subject limitation must not escape";
  const mismatch = projectHomepageBriefing(workspace);
  assert.equal(mismatch.strongestEvidence, null);
  assert.equal(mismatch.primaryLimitation, "Some valuation evidence is unavailable in this snapshot.");
  assert.doesNotMatch(JSON.stringify(mismatch), /subject support|subject limitation/i);

  workspace.selected_company.subject.code = workspace.ranking.items[0].code;
  workspace.ranking.items = [];
  const emptyRanking = projectHomepageBriefing(workspace);
  assert.equal(emptyRanking.strongestEvidence, null);
  assert.equal(emptyRanking.primaryLimitation, "Some valuation evidence is unavailable in this snapshot.");
  assert.doesNotMatch(JSON.stringify(emptyRanking), /subject support|subject limitation/i);

  workspace.conclusion.unavailable_factors = [];
  assert.equal(
    projectHomepageBriefing(workspace).primaryLimitation,
    "No primary limitation recorded for this snapshot",
  );
});

test("briefing keeps missing evidence null and uses limitation fallbacks without invention", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary = [];

  const unavailableFactor = projectHomepageBriefing(workspace);
  assert.equal(unavailableFactor.strongestEvidence, null);
  assert.equal(unavailableFactor.primaryLimitation, "Some valuation evidence is unavailable in this snapshot.");

  workspace.conclusion.unavailable_factors = [];
  assert.equal(
    projectHomepageBriefing(workspace).primaryLimitation,
    "No primary limitation recorded for this snapshot",
  );
});

test("briefing state copy is reader-facing and never reuses raw conclusion audit fields", () => {
  const workspace = workspaceFixture();
  workspace.conclusion.summary = "Research snapshot ranks the selected company 1/91 with recorded rating AAA and score 59.014; 2 rule-defined conditions triggered.";
  workspace.selected_company.evidence_summary.find((item) => item.category === "SUPPORT").text = "Largest available contribution: Correlation 36.548.";
  workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text = "Not available factors: technical, value; neutral-value substitution values only explain the recorded score.";
  const before = structuredClone(workspace);

  assert.deepEqual(projectHomepageBriefing(workspace), {
    statusLabel: "Evidence constrained",
    date,
    conclusion: "The current research identifies candidates, but key evidence remains incomplete.",
    strongestEvidence: {
      kind: "EVIDENCE",
      text: "Observed relationships support the current research focus.",
    },
    primaryLimitation: "Some technical and valuation evidence is unavailable in this snapshot.",
  });
  assert.doesNotMatch(
    JSON.stringify(projectHomepageBriefing(workspace)),
    /91|AAA|59\.014|rule-defined|Correlation 36\.548|neutral-value substitution|technical, value/i,
  );
  assert.deepEqual(workspace, before);
});

test("briefing preserves safe support and maps owned semantic support without audit detail", () => {
  const cases = [
    ["Observed support", "Observed support"],
    ["Correlation factor 36.548 is the strongest contribution.", "Observed relationships support the current research focus."],
    ["Technical factor score 18 supports the result.", "Technical patterns support the current research focus."],
    ["Value factor score 12 supplies valuation support.", "Valuation context supports the current research focus."],
  ];

  for (const [source, expected] of cases) {
    const workspace = workspaceFixture();
    workspace.selected_company.evidence_summary.find((item) => item.category === "SUPPORT").text = source;
    const before = structuredClone(workspace);
    const strongest = projectHomepageBriefing(workspace).strongestEvidence;

    assert.deepEqual(strongest, { kind: "EVIDENCE", text: expected });
    assert.doesNotMatch(strongest.text, /36\.548|\b18\b|\b12\b|\bfactor\b|\bscore\b/i);
    assert.deepEqual(workspace, before);
  }
});

test("briefing limitation projection suppresses integer universe and source-row audit material", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text =
    "Universe 91 includes 48 source rows from source-id 7.";
  const before = structuredClone(workspace);
  const limitation = projectHomepageBriefing(workspace).primaryLimitation;

  assert.equal(limitation, "This snapshot includes recorded evidence limitations.");
  assert.doesNotMatch(limitation, /91|48|source|row|universe|\b7\b/i);
  assert.deepEqual(workspace, before);
});

test("briefing limitation projection preserves demonstrably safe reader prose", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text =
    "Public filings remain incomplete for this snapshot.";
  const before = structuredClone(workspace);

  assert.equal(
    projectHomepageBriefing(workspace).primaryLimitation,
    "Public filings remain incomplete for this snapshot.",
  );
  assert.deepEqual(workspace, before);
});

test("briefing limitation projection distinguishes technical, valuation, and combined gaps", () => {
  const cases = [
    ["Technical evidence is missing.", "Some technical evidence is unavailable in this snapshot."],
    ["Value evidence is unavailable.", "Some valuation evidence is unavailable in this snapshot."],
    [
      "Technical and valuation evidence are incomplete.",
      "Some technical and valuation evidence is unavailable in this snapshot.",
    ],
  ];

  for (const [source, expected] of cases) {
    const workspace = workspaceFixture();
    workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text = source;
    const before = structuredClone(workspace);

    assert.equal(projectHomepageBriefing(workspace).primaryLimitation, expected);
    assert.deepEqual(workspace, before);
  }
});

test("briefing maps every research state to exact reader status and conclusion copy", () => {
  const cases = [
    ["COMPLETE", "Evidence ready", "The current research snapshot is ready to explore."],
    ["CONSTRAINED", "Evidence constrained", "The current research identifies candidates, but key evidence remains incomplete."],
    ["INSUFFICIENT", "Evidence insufficient", "Available evidence is not sufficient for a reliable research conclusion."],
  ];

  for (const [state, statusLabel, conclusion] of cases) {
    const workspace = workspaceFixture();
    workspace.research_state = state;
    workspace.conclusion.status = state;
    const briefing = projectHomepageBriefing(workspace);
    assert.deepEqual({ statusLabel: briefing.statusLabel, conclusion: briefing.conclusion }, { statusLabel, conclusion });
  }
});

test("briefing does not claim candidates when no persisted ranking or owned evidence exists", () => {
  const workspace = workspaceFixture();
  workspace.ranking.items = [];
  workspace.ranking.total = 0;
  workspace.selected_company.evidence_summary = [];
  workspace.conclusion.unavailable_factors = [];

  const briefing = projectHomepageBriefing(workspace);
  assert.equal(briefing.statusLabel, "Evidence constrained");
  assert.equal(briefing.conclusion, "No current research candidates are recorded for this snapshot.");
  assert.equal(briefing.strongestEvidence, null);

  workspace.research_state = "INSUFFICIENT";
  workspace.conclusion.status = "INSUFFICIENT";
  assert.equal(
    projectHomepageBriefing(workspace).conclusion,
    "Available evidence is not sufficient for a reliable research conclusion.",
  );
});

test("briefing suppresses unsafe non-factor audit limitations without fabricating detail", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text = "Largest factor contribution Correlation 36.548 drives the score.";
  assert.equal(
    projectHomepageBriefing(workspace).primaryLimitation,
    "This snapshot includes recorded evidence limitations.",
  );
});

test("candidates preserve backend order, limit supporting records, and use canonical snapshot routes", () => {
  const workspace = workspaceFixture();
  const before = structuredClone(workspace);
  const candidates = projectHomepageCandidates(workspace, "AI");

  assert.equal(candidates.featured.label, "Featured Candidate");
  assert.equal(candidates.featured.code, "000001");
  assert.equal(candidates.featured.href, `/stocks/000001?theme=AI&date=${date}#evidence-summary`);
  assert.equal(candidates.featured.reason, "Recorded supporting evidence makes this subject a current research focus for deeper review.");
  assert.equal(candidates.featured.state, "CONSTRAINED");
  assert.deepEqual(candidates.featured.strongestEvidence, { kind: "EVIDENCE", text: "Observed support" });
  assert.equal(candidates.featured.primaryLimitation, "Recorded limitation");
  assert.deepEqual(candidates.supporting.map((item) => item.code), ["000002", "000003"]);
  assert.deepEqual(candidates.supporting.map((item) => item.label), ["Current Candidate", "Current Candidate"]);
  assert.deepEqual(candidates.supporting.map((item) => item.rank), [2, 3]);
  assert.equal(
    candidates.supporting[0].reason,
    "Review the available evidence and limitations for this subject in the constrained snapshot.",
  );
  assert.equal("strongestEvidence" in candidates.supporting[0], false);
  assert.equal("primaryLimitation" in candidates.supporting[0], false);
  assert.deepEqual(workspace, before);
  assert.doesNotMatch(JSON.stringify(candidates), /Top Pick|Best Stock|recommend|configured universe/i);

  const zhCandidates = projectHomepageCandidates(workspace, "AI", "zh");
  const enCandidates = projectHomepageCandidates(workspace, "AI", "en");
  assert.equal(zhCandidates.featured.href, `/stocks/000001?theme=AI&date=${date}&lang=zh#evidence-summary`);
  assert.equal(enCandidates.featured.href, `/stocks/000001?theme=AI&date=${date}&lang=en#evidence-summary`);
  assert.deepEqual(
    zhCandidates.supporting.map((item) => item.href),
    ["000002", "000003"].map((code) => `/stocks/${code}?theme=AI&date=${date}&lang=zh#evidence-summary`),
  );
});

test("candidate subject evidence requires exact featured and selected-company code identity", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.subject.code = "999999";
  workspace.selected_company.evidence_summary[2].text = "must not escape";
  workspace.selected_company.evidence_summary[3].text = "hidden limitation";

  const featured = projectHomepageCandidates(workspace, "AI").featured;
  assert.equal(featured.strongestEvidence, null);
  assert.equal(featured.primaryLimitation, null);
  assert.equal(featured.reason, "No subject-specific reason is recorded for this snapshot.");
  assert.doesNotMatch(JSON.stringify(featured), /must not escape|hidden limitation/i);
});

test("candidate evidence uses reader semantics and suppresses numeric audit detail without mutation", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary.find((item) => item.category === "SUPPORT").text =
    "Largest available contribution: Correlation 36.548.";
  workspace.selected_company.evidence_summary.find((item) => item.category === "CONSTRAINT").text =
    "Not available factors: technical, value; neutral-value substitution values only explain the recorded score.";
  const before = structuredClone(workspace);

  const featured = projectHomepageCandidates(workspace, "AI").featured;
  assert.deepEqual(featured.strongestEvidence, {
    kind: "EVIDENCE",
    text: "Observed relationships support the current research focus.",
  });
  assert.equal(
    featured.primaryLimitation,
    "Some technical and valuation evidence is unavailable in this snapshot.",
  );
  assert.equal(
    featured.reason,
    "Recorded supporting evidence makes this subject a current research focus for deeper review.",
  );
  assert.doesNotMatch(
    JSON.stringify(featured),
    /36\.548|contribution|factor|neutral-value|score|rank 1/i,
  );
  assert.deepEqual(workspace, before);
});

test("candidate preserves context semantics instead of presenting context as evidence", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary = workspace.selected_company.evidence_summary.filter(
    (item) => item.category !== "SUPPORT",
  );

  assert.deepEqual(projectHomepageCandidates(workspace, "AI").featured.strongestEvidence, {
    kind: "CONTEXT",
    text: "Context is recorded, but no supporting evidence is available.",
  });
  assert.equal(
    projectHomepageCandidates(workspace, "AI").featured.reason,
    "Recorded context keeps this subject in focus while supporting evidence is unavailable.",
  );
});

test("candidate partial-only evidence keeps explicit missing limitation and immutable owned reason", () => {
  const workspace = workspaceFixture();
  workspace.selected_company.evidence_summary = workspace.selected_company.evidence_summary.filter(
    (item) => item.category === "SUPPORT",
  );
  workspace.conclusion.unavailable_factors = [];
  const before = structuredClone(workspace);

  const featured = projectHomepageCandidates(workspace, "AI").featured;
  assert.deepEqual(featured.strongestEvidence, { kind: "EVIDENCE", text: "Observed support" });
  assert.equal(featured.primaryLimitation, null);
  assert.equal(
    featured.reason,
    "Recorded supporting evidence makes this subject a current research focus for deeper review.",
  );
  assert.deepEqual(workspace, before);
});

test("candidate projection fails closed for invalid codes and empty rankings", () => {
  const invalid = workspaceFixture();
  invalid.ranking.items[0].code = "not-a-code";
  assert.equal(projectHomepageCandidates(invalid, "AI").featured.href, null);

  const empty = workspaceFixture();
  empty.ranking.items = [];
  empty.ranking.total = 0;
  assert.deepEqual(projectHomepageCandidates(empty, "AI"), { featured: null, supporting: [] });
});

test("supporting candidates are exactly the immutable backend-order slice after Featured", () => {
  const workspace = workspaceFixture();
  const before = structuredClone(workspace);
  const candidates = projectHomepageCandidates(workspace, "AI");

  assert.deepEqual(
    candidates.supporting.map((candidate) => candidate.code),
    workspace.ranking.items.slice(1, 3).map((item) => item.code),
  );
  assert.equal(candidates.supporting.length, 2);
  assert.deepEqual(workspace, before);

  workspace.ranking.items = workspace.ranking.items.slice(0, 1);
  assert.deepEqual(projectHomepageCandidates(workspace, "AI").supporting, []);
});

test("supporting candidate reasons use only reader-facing global snapshot state", () => {
  const cases = [
    [
      "COMPLETE",
      "Review the evidence recorded for this subject in the current snapshot.",
    ],
    [
      "CONSTRAINED",
      "Review the available evidence and limitations for this subject in the constrained snapshot.",
    ],
    [
      "INSUFFICIENT",
      "Inspect what is known and missing while evidence remains insufficient.",
    ],
  ];

  for (const [state, expectedReason] of cases) {
    const workspace = workspaceFixture();
    workspace.research_state = state;
    workspace.conclusion.status = state;
    const before = structuredClone(workspace);
    const supporting = projectHomepageCandidates(workspace, "AI").supporting;

    assert.deepEqual(
      supporting.map((candidate) => candidate.code),
      workspace.ranking.items.slice(1, 3).map((item) => item.code),
    );
    assert.deepEqual(
      supporting.map((candidate) => candidate.href),
      workspace.ranking.items
        .slice(1, 3)
        .map((item) => `/stocks/${item.code}?theme=AI&date=${date}#evidence-summary`),
    );
    assert.deepEqual(supporting.map((candidate) => candidate.reason), [expectedReason, expectedReason]);
    assert.doesNotMatch(
      JSON.stringify(supporting),
      /Top Pick|Best Stock|recommend|outperform|score|ranked|outrank/i,
    );
    assert.deepEqual(workspace, before);
  }
});

test("insufficient research preserves exact persisted candidates and communicates their state", () => {
  const workspace = workspaceFixture();
  workspace.research_state = "INSUFFICIENT";
  workspace.conclusion.status = "INSUFFICIENT";
  const before = structuredClone(workspace);

  const candidates = projectHomepageCandidates(workspace, "AI");
  assert.notEqual(candidates.featured, null);
  assert.deepEqual(
    [candidates.featured, ...candidates.supporting].map((item) => item.code),
    workspace.ranking.items.slice(0, 3).map((item) => item.code),
  );
  assert.equal(candidates.featured.state, "INSUFFICIENT");
  assert.equal(candidates.featured.primaryLimitation, "Recorded limitation");
  assert.deepEqual(candidates.supporting.map((item) => item.state), ["INSUFFICIENT", "INSUFFICIENT"]);
  assert.doesNotMatch(JSON.stringify(candidates), /Top Pick|Best Stock|recommend|buy/i);
  assert.deepEqual(workspace, before);
});

test("market context clones and chronologically sorts real history without mutating the workspace", () => {
  const workspace = workspaceFixture();
  const before = structuredClone(workspace);
  const view = projectHomepageMarketContext(workspace);

  assert.equal(view.source, "market");
  assert.equal(view.contextDate, date);
  assert.equal(view.primaryState, "YELLOW");
  assert.deepEqual(view.points, [
    { date: "2026-08-08", status: "GREEN" },
    { date: "2026-08-09", status: "ORANGE" },
    { date, status: "YELLOW" },
  ]);
  assert.notStrictEqual(view.points, workspace.market_context.history);
  assert.notStrictEqual(view.points[0], workspace.market_context.history[1]);
  assert.deepEqual(workspace, before);
});

test("market context uses real theme history only when market context is absent", () => {
  const workspace = workspaceFixture();
  workspace.market_context = null;
  const before = structuredClone(workspace);
  const view = projectHomepageMarketContext(workspace);

  assert.equal(view.source, "theme");
  assert.equal(view.contextDate, date);
  assert.equal(view.primaryState, "THEME_CONTEXT_OBSERVED");
  assert.deepEqual(view.points.map((point) => point.date), ["2026-08-09", date]);
  assert.deepEqual(workspace, before);
});

test("theme strength suppresses fallback and not-computed values and their trajectory", () => {
  for (const calculationState of ["NEUTRAL_FALLBACK", "NOT_COMPUTED"]) {
    const workspace = workspaceFixture();
    workspace.market_context = null;
    workspace.theme_context.strength_components = [
      {
        id: "momentum",
        score: 72,
        availability: "AVAILABLE",
        calculation_state: "OBSERVED",
        fallback_reason: null,
      },
      {
        id: "breadth",
        score: calculationState === "NEUTRAL_FALLBACK" ? 50 : null,
        availability: "UNAVAILABLE",
        calculation_state: calculationState,
        fallback_reason: "No complete breadth input",
      },
    ];
    const before = structuredClone(workspace);

    const view = projectHomepageMarketContext(workspace);
    assert.equal(view.source, "theme");
    assert.equal(view.primaryState, "THEME_CONTEXT_LIMITED");
    assert.deepEqual(view.points, []);
    assert.doesNotMatch(String(view.primaryState), /64/);
    assert.notStrictEqual(view.points, workspace.theme_context.index_history);
    assert.deepEqual(workspace, before);
  }
});

test("unavailable market and theme inputs produce an honest empty trend", () => {
  const workspace = workspaceFixture();
  workspace.market_context.availability = "UNAVAILABLE";
  workspace.theme_context.index_availability = "UNAVAILABLE";
  workspace.theme_context.strength_availability = "UNAVAILABLE";

  assert.deepEqual(projectHomepageMarketContext(workspace), {
    source: "unavailable",
    contextDate: null,
    primaryState: null,
    points: [],
  });
});

test("outputs preserve backend order and clone only enterable primary records", () => {
  const workspace = workspaceFixture();
  const before = structuredClone(workspace);
  const view = projectHomepageOutputs(workspace);

  assert.deepEqual(view.primary.map((item) => item.id), ["ranking", "signals"]);
  assert.deepEqual(view.primary[0], workspace.outputs[0]);
  assert.notStrictEqual(view.primary[0], workspace.outputs[0]);
  assert.deepEqual(Object.keys(view.primary[0]), ["id", "label", "href", "availability"]);
  assert.deepEqual(Object.keys(view), ["primary"]);
  assert.deepEqual(workspace, before);
});

test("outputs normalize only conservative same-origin paths and owned fragments", () => {
  const workspace = workspaceFixture();
  workspace.outputs = [
    { id: "report", label: "Legacy report", href: "  /report?theme=AI#summary  ", availability: "AVAILABLE" },
    { id: "signals", label: "Self loop", href: "#research-outputs", availability: "AVAILABLE" },
    { id: "signals", label: "Owned fragment", href: "#signals", availability: "AVAILABLE" },
    { id: "theme-index", label: "Theme route", href: "/themes/AI/index", availability: "AVAILABLE" },
    { id: "ranking", label: "Protocol relative", href: "//external.example/ranking", availability: "AVAILABLE" },
    { id: "ranking", label: "External scheme", href: "https://external.example/ranking", availability: "AVAILABLE" },
    { id: "ranking", label: "Backslash route", href: "/reports\\outside", availability: "AVAILABLE" },
    { id: "ranking", label: "Whitespace route", href: "/reports/bad route", availability: "AVAILABLE" },
    { id: "ranking", label: "Encoded backslash route", href: "/reports/%5Coutside", availability: "AVAILABLE" },
    { id: "ranking", label: "Encoded whitespace route", href: "/reports/bad%20route", availability: "AVAILABLE" },
    { id: "ranking", label: "Malformed fragment", href: "#bad fragment", availability: "AVAILABLE" },
    { id: "ranking", label: "Empty fragment", href: "#", availability: "AVAILABLE" },
    { id: "ranking", label: "Empty route", href: "   ", availability: "AVAILABLE" },
    { id: "theme-index", label: "Unavailable route", href: "/themes/AI/index", availability: "UNAVAILABLE" },
  ];
  const before = structuredClone(workspace);

  const view = projectHomepageOutputs(workspace);
  assert.deepEqual(view.primary.map((item) => item.href), [
    "#signals",
    "/themes/AI/index",
  ]);
  assert.deepEqual(Object.keys(view), ["primary"]);
  assert.deepEqual(workspace, before);
});

test("homepage v4 sources avoid prohibited ranking and coverage claims", () => {
  const sourcePaths = [
    "src/lib/research-dashboard/home-presentation.ts",
    "src/lib/research-dashboard/homepage.ts",
    "src/components/research-dashboard/homepage-v2.tsx",
    "src/components/research-dashboard/research-state-briefing.tsx",
    "src/components/research-dashboard/current-candidates.tsx",
    "src/components/research-dashboard/market-daily-context.tsx",
  ].filter((path) => existsSync(path));
  const sources = sourcePaths.map((path) => readFileSync(path, "utf8")).join("\n");

  assert.doesNotMatch(
    sources,
    /Top Pick|Best Stock|recommend(?:ation|ed|s|ing)?|91 stocks coverage|configured universe size/i,
  );
});

test("research state briefing owns the reader conclusion hierarchy without dashboard claims", () => {
  const briefingPath = "src/components/research-dashboard/research-state-briefing.tsx";
  assert.equal(existsSync(briefingPath), true, "ResearchStateBriefing must exist");
  const briefing = readFileSync(briefingPath, "utf8");

  assert.match(briefing, /data-v4-region="research-state-briefing"/);
  assert.match(briefing, /data-primary-conclusion/);
  assert.match(briefing, /data-strongest-evidence/);
  assert.match(briefing, /data-primary-limitation/);
  assert.match(briefing, /copy\.briefing\.noSupport/);
  assert.match(
    briefing,
    /briefing\.strongestEvidence\?\.kind === "EVIDENCE"[\s\S]*copy\.briefing\.strongestEvidence/,
  );
  assert.match(
    briefing,
    /briefing\.strongestEvidence\?\.kind === "CONTEXT"[\s\S]*copy\.briefing\.researchContext/,
  );
  assert.match(briefing, /copy\.briefing\.supportStatus/);
  assert.match(briefing, /\{evidenceLabel\}/);
  assert.match(briefing, /copy\.briefing\.kicker/);
  assert.match(briefing, /briefing\.statusLabel/);
  assert.doesNotMatch(briefing, /experience-section-dense/);
  assert.match(briefing, /data-judgment-support/);
  assert.doesNotMatch(briefing, /<dl\b|grid-cols-2/);
  assert.doesNotMatch(briefing, /briefing\.state|experience-surface-subtle|lg:text-5xl/);
  assert.doesNotMatch(
    briefing,
    /grid-cols-4|coverage|universeSize|metric-card|recommend(?:ation|ed|s|ing)?|fixed-91/i,
  );
});

test("Homepage happy path follows the approved overview, happening, and explore stages", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const scene = readFileSync("src/components/homepage-jawad/jawad-scene.tsx", "utf8");
  const overviewIndex = jawad.indexOf('data-workspace-stage="overview"');
  const happeningIndex = jawad.indexOf('data-workspace-stage="happening"');
  const exploreIndex = jawad.indexOf('data-workspace-stage="explore"');

  assert.match(homepage, /<JawadHomepage/);
  assert.match(homepage, /focusLabel=\{copy\.candidates\.focus\}/);
  assert.notEqual(overviewIndex, -1);
  assert.notEqual(happeningIndex, -1);
  assert.notEqual(exploreIndex, -1);
  assert.ok(overviewIndex < happeningIndex);
  assert.ok(happeningIndex < exploreIndex);
  assert.equal((jawad.match(/data-workspace-stage=/g) ?? []).length, 3);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.doesNotMatch(homepage, /<MarketDailyContext|<EvidenceOverview|<ResearchOutputsSection/);
  assert.doesNotMatch(homepage, /ResearchEngineState/);
  assert.doesNotMatch(homepage, /<Hero3D\b/);
});

test("Research Focus is one editorial decision path rather than a data card", () => {
  const candidatePath = "src/components/research-dashboard/current-candidates.tsx";
  assert.equal(existsSync(candidatePath), true, "CurrentCandidates must exist");
  const source = readFileSync(candidatePath, "utf8");

  assert.match(source, /data-v4-region="current-candidates"/);
  assert.match(source, /data-featured-candidate/);
  assert.match(source, /copy\.candidates\.focus/);
  assert.match(source, /copy\.candidates\.current/);
  assert.match(source, /copy\.candidates\.choose/);
  assert.match(source, /data-why-this-subject/);
  assert.match(source, /copy\.candidates\.why/);
  assert.match(source, /copy\.candidates\.exploreResearch/);
  assert.match(source, /copy\.candidates\.none/);
  assert.match(source, /featured\.reason/);
  assert.match(source, /featured\.href/);
  assert.match(
    source,
    /aria-describedby="research-strongest-evidence research-primary-limitation"/,
  );
  assert.doesNotMatch(source, /data-evidence-forming|data-main-uncertainty/);
  const featuredBlock = source.split("export function SupportingCandidates")[0];
  const focusOrder = [
    "copy.candidates.focus",
    "data-why-this-subject",
    "href={featured.href}",
  ].map((marker) => featuredBlock.indexOf(marker));
  assert.ok(focusOrder.every((position) => position >= 0));
  assert.deepEqual(focusOrder, [...focusOrder].sort((left, right) => left - right));
  assert.match(featuredBlock, /\{featured\.code\}/);
  assert.doesNotMatch(featuredBlock, /grid-cols-2|<dl\b/);
  assert.doesNotMatch(
    featuredBlock,
    /rounded-\[var\(--dm-radius-decision\)\][^"\n]*border/,
  );
  assert.doesNotMatch(source, /final_score|factor_summary|coverage|featured\.rank/);
  assert.doesNotMatch(source, /Top Pick|Best Stock|recommend(?:ation|ed|s|ing)?|\bBuy\b/i);
  assert.equal((source.match(/<article\b/g) ?? []).length, 1);
});

test("Current Candidates has one Featured owner and one quieter Supporting list owner", () => {
  const source = readFileSync("src/components/research-dashboard/current-candidates.tsx", "utf8");

  assert.equal((source.match(/data-featured-candidate/g) ?? []).length, 1);
  assert.equal((source.match(/data-supporting-candidates/g) ?? []).length, 1);
  assert.match(source, /candidates\.supporting\.map/);
  assert.match(source, /copy\.candidates\.supporting/);
  assert.match(source, /supporting\.reason/);
  assert.match(source, /supporting\.href/);
  assert.doesNotMatch(source, /supporting\.final_score|supporting\.rank|supporting\.factor_summary/);
  assert.doesNotMatch(source, /data-supporting-candidates[\s\S]*grid-cols-3|data-supporting-candidates[\s\S]*experience-surface-selected/);
  assert.equal((source.match(/<article\b/g) ?? []).length, 1, "supporting paths must not become equal card articles");
});

test("Homepage Evidence Overview no longer composes the Top Subjects wall", () => {
  const source = readFileSync("src/components/research-dashboard/evidence-overview.tsx", "utf8");

  assert.doesNotMatch(source, /import\s+\{\s*TopSubjects\s*\}/);
  assert.doesNotMatch(source, /<TopSubjects\b/);
});

test("Homepage composes Theme Strength before the Current Focus exploration stage", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const happeningIndex = jawad.indexOf('data-workspace-stage="happening"');
  const exploreIndex = jawad.indexOf('data-workspace-stage="explore"');
  const happening = jawad.slice(happeningIndex, exploreIndex);
  const explore = jawad.slice(exploreIndex);

  assert.match(homepage, /projectHomepageCandidates/);
  assert.match(homepage, /<JawadHomepage/);
  assert.equal((happening.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.equal((explore.match(/<LazyRelationshipGraph\b/g) ?? []).length, 1);
  assert.doesNotMatch(jawad, /OpportunityDiscovery|unifiedPresentation\.discovery/);
  assert.doesNotMatch(homepage, /candidateOwnsSupportingDetails/);
  assert.notEqual(happeningIndex, -1);
  assert.ok(happeningIndex < exploreIndex);
  assert.doesNotMatch(homepage, /<SupportingCandidates\b|<CurrentCandidates\b|<ResearchStateBriefing\b|<MarketDailyContext\b/);
});

test("Research State Briefing can yield supporting-detail ownership without an empty rail", () => {
  const source = readFileSync("src/components/research-dashboard/research-state-briefing.tsx", "utf8");

  assert.match(source, /showSupportingDetails = true/);
  assert.match(source, /showSupportingDetails &&/);
  assert.match(source, /showSupportingDetails\s*\?/);
  assert.match(source, /data-judgment-support/);
  assert.doesNotMatch(source, /<dl\b|grid-cols-2/);
});

test("F1 Overview separates the left product narrative from the right spatial Pulse owner", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const scene = readFileSync("src/components/homepage-jawad/jawad-scene.tsx", "utf8");
  const firstViewportStart = jawad.indexOf('id="research-network"');
  const firstViewportEnd = jawad.indexOf("</section>", firstViewportStart);
  const firstViewportSources = jawad.slice(firstViewportStart, firstViewportEnd);
  const narrativeIndex = firstViewportSources.indexOf("data-stage-one-narrative");
  const spatialIndex = firstViewportSources.indexOf("data-stage-one-spatial-pulse");
  const narrative = firstViewportSources.slice(narrativeIndex, spatialIndex);
  const spatial = firstViewportSources.slice(spatialIndex);

  assert.match(homepage, /brand=\{copy\.product\.name\}/);
  assert.match(homepage, /systemLabel=\{copy\.product\.systemLabel\}/);
  assert.match(homepage, /focusLabel=\{copy\.candidates\.focus\}/);
  assert.match(homepage, /candidateName=\{featured\?\.name \?\? null\}/);
  assert.ok(narrativeIndex >= 0 && spatialIndex > narrativeIndex);
  assert.match(narrative, /id="research-workspace-heading"/);
  assert.match(narrative, /<h1[^>]*>\{brand\}<\/h1>/);
  assert.match(narrative, /\{systemLabel\}/);
  assert.match(narrative, /overview\.copy\.valueProposition/);
  assert.equal((narrative.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((narrative.match(/<OpportunityPulse\b/g) ?? []).length, 0);
  assert.equal((spatial.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((firstViewportSources.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((firstViewportSources.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(firstViewportSources, /unifiedPresentation\?\.overview\.ctas/);
  assert.doesNotMatch(firstViewportSources, /<CandidatesStage\b|<HotThemesStage\b|<MarketSignalStage\b|\{focusLabel\}|\{candidateName\}|strongestEvidence|primaryLimitation|coverage|score|rank/i);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.doesNotMatch(scene, /(?:import\s+Link|<Link\b|buildHeroHomeLinks|buildHomeSectionHref|router\.|scrollIntoView|href=)/);
  assert.doesNotMatch(scene, /RESEARCH_NETWORK_NODES|Research workflow|Market Data|Decision Engine|Research Output|grid-cols-4/i);
  assert.doesNotMatch(homepage, /data-home-status-strip/);
});

test("F1 configured Search stays in the left owner while one bounded Pulse moves right", () => {
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const heroStart = jawad.indexOf('data-workspace-stage="overview"');
  const heroEnd = jawad.indexOf("</section>", heroStart);
  const hero = jawad.slice(heroStart, heroEnd);
  const narrativeIndex = hero.indexOf("data-stage-one-narrative");
  const spatialIndex = hero.indexOf("data-stage-one-spatial-pulse");
  const narrative = hero.slice(narrativeIndex, spatialIndex);
  const spatial = hero.slice(spatialIndex);

  assert.match(narrative, /<ConfiguredResearchSearch\b/);
  assert.doesNotMatch(narrative, /<OpportunityPulse\b/);
  assert.equal((spatial.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((hero.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((hero.match(/data-stage-one-action/g) ?? []).length, 0);
  assert.doesNotMatch(hero, /className=\{styles\.heroActions\}/);
  assert.ok(narrativeIndex >= 0 && spatialIndex > narrativeIndex);
});

test("Task 2 Homepage IA reduces Overview to one Today Judgment without theme or signal surfaces", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const overview = readFileSync("src/components/homepage-jawad/market-overview-stage.tsx", "utf8");
  const overviewStart = jawad.indexOf('data-workspace-stage="overview"');
  const overviewEnd = jawad.indexOf("</section>", overviewStart);
  const overviewStage = jawad.slice(overviewStart, overviewEnd);

  assert.match(homepage, /proposition=\{copy\.product\.proposition\}/);
  assert.equal((overview.match(/data-today-judgment/g) ?? []).length, 1);
  assert.match(overview, /presentation\.todayJudgment/);
  assert.doesNotMatch(overview, /presentation\.items|limitation|coverage|score|rank/i);
  assert.doesNotMatch(overviewStage, /<HotThemesStage\b|<MarketSignalStage\b|<CandidatesStage\b/);
  assert.equal((jawad.match(/import \{ HotThemesStage \}/g) ?? []).length, 0);
  assert.equal((jawad.match(/import \{ MarketSignalStage \}/g) ?? []).length, 1);
  const happeningStart = jawad.indexOf('data-workspace-stage="happening"');
  const exploreStart = jawad.indexOf('data-workspace-stage="explore"');
  assert.equal((jawad.slice(happeningStart, exploreStart).match(/<MarketSignalStage\b/g) ?? []).length, 1);
});

test("mobile composition keeps one persistent Jawad scene without report-card duplication", () => {
  const homepage = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const scene = readFileSync("src/components/homepage-jawad/jawad-scene.tsx", "utf8");
  const css = readFileSync("src/components/homepage-jawad/jawad-homepage.module.css", "utf8");
  assert.match(css, /@media \(max-width: 47\.99rem\)/);
  assert.match(css, /\.focusStage \[data-jawad-focus-plane\],[\s\S]*\.evidenceStage \[data-jawad-evidence-plane\][\s\S]*width:\s*calc\(100% - 1\.5rem\)/);
  assert.match(css, /@media \(max-width: 24\.375rem\)/);
  assert.match(css, /@media \(max-width: 22\.5rem\)/);
  assert.match(scene, /const MOBILE_STAGE_POSES/);
  assert.match(scene, /const poses = mobile \? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.match(homepage, /data-workspace-stage="overview"[\s\S]*data-workspace-stage="happening"[\s\S]*data-workspace-stage="explore"/);
  assert.match(homepage, /data-product-proposition[\s\S]*className=\{styles\.proposition\}/);
  assert.match(homepage, /id="research-workspace-heading"/);
  assert.doesNotMatch(homepage.slice(0, homepage.indexOf("</section>")), /ResearchStateBriefing|CurrentCandidates/);
  assert.doesNotMatch(homepage, /<SupportingCandidates\b|<ResearchConditionsSection\b|<EvidenceOverview\b/);
});

test("Homepage request feedback remains inside the initial composition for every non-data state", () => {
  const homepage = readFileSync("src/components/research-dashboard/homepage-v2.tsx", "utf8");
  const jawad = readFileSync("src/components/homepage-jawad/jawad-homepage.tsx", "utf8");
  const heroIdIndex = jawad.indexOf('id="research-network"');
  const heroSectionStart = jawad.lastIndexOf("<section", heroIdIndex);
  const heroSectionEnd = jawad.indexOf("</section>", heroIdIndex);
  const heroSection = jawad.slice(heroSectionStart, heroSectionEnd);
  const focusSectionStart = jawad.indexOf('id="evidence-overview"');
  const evidenceSectionStart = jawad.indexOf('id="signals"');

  assert.equal(homepage.indexOf("</section>"), -1, "the integration boundary cannot prove DOM placement");
  assert.equal([heroIdIndex, heroSectionStart, heroSectionEnd, focusSectionStart, evidenceSectionStart].every((index) => index >= 0), true);
  assert.match(homepage, /requestPanel=\{!workspace \? <HomepageRequestPanel\b/);
  assert.equal((homepage.match(/<HomepageRequestPanel\b/g) ?? []).length, 1);
  assert.match(heroSection, /!unifiedPresentation \? requestPanel : null/);
  assert.match(heroSection, /\{unifiedPresentation \? \([\s\S]*className=\{styles\.heroSearch\}/);
  assert.doesNotMatch(heroSection, /unifiedPresentation\?\.overview\.ctas/);
  assert.equal((jawad.match(/!unifiedPresentation \? requestPanel : null/g) ?? []).length, 1);
  assert.equal(jawad.slice(focusSectionStart, evidenceSectionStart).includes("requestPanel"), false);
  assert.equal(jawad.slice(evidenceSectionStart).includes("requestPanel"), false);
  assert.match(homepage, /role="status"/);
  assert.match(homepage, /role="alert"/);
  assert.match(homepage, /copy\.request\.availableDates/);
  assert.match(homepage, /retry-evidence-button/);
});
