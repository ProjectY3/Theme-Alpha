import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (path) => readFileSync(path, "utf8");

function loadPresentation() {
  const path = "src/lib/research-dashboard/workspace-presentation.ts";
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  Function("exports", "module", "require", output)(loaded.exports, loaded, require);
  return loaded.exports;
}

function loadStockPresentation() {
  const path = "src/lib/research-dashboard/stock-presentation.ts";
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (id) => {
    if (id === "../research-evidence/price-presentation") return {};
    if (id === "./navigation") {
      return { STOCK_WORKSPACE_SEARCH_INPUT_ID: "workspace-configured-search-input", STOCK_WORKSPACE_SEARCH_TARGET_ID: "workspace-configured-search" };
    }
    return require(id);
  };
  Function("exports", "module", "require", output)(loaded.exports, loaded, localRequire);
  return loaded.exports;
}

function loadWorkspaceLocale() {
  const path = "src/components/research-workspace/workspace-locale.ts";
  const output = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path,
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (id) => id === "@/lib/research-dashboard/homepage-locale"
    ? {
        resolveProductLocaleQuery: (values) => values?.length === 1 && values[0] === "en" ? "en" : "zh",
        resolveProductLocaleValue: (value) => value === "en" ? "en" : "zh",
      }
    : require(id);
  Function("exports", "module", "require", output)(loaded.exports, loaded, localRequire);
  return loaded.exports;
}

function contextWorkspace(overrides = {}) {
  return {
    research_date: "2026-08-10",
    theme: { display_name: "人工智能" },
    theme_context: {
      date: "2026-08-10",
      index_availability: "AVAILABLE",
      index_history: [
        { date: "2026-08-10", value: 105, change_pct: 1.2 },
        { date: "2026-08-01", value: 90, change_pct: null },
      ],
      strength_score: 62,
      strength_availability: "AVAILABLE",
      strength_components: [{ availability: "AVAILABLE", calculation_state: "OBSERVED" }],
      evidence_quality: "FULL",
      rank: 2,
    },
    market_context: {
      date: "2026-08-10",
      availability: "AVAILABLE",
      weighted_change_pct: 0.45,
      status: "GREEN",
      evidence_quality: "FULL",
    },
    ...overrides,
  };
}

function source(id, logicalResource, fields, overrides = {}) {
  return {
    id,
    source_type: "DATABASE",
    source_name: id,
    logical_resource: logicalResource,
    fields,
    source_date: "2026-08-10",
    availability: "AVAILABLE",
    configured_provider_chain: [],
    observed_source: id,
    observed_source_availability: "AVAILABLE",
    note: null,
    ...overrides,
  };
}

function evidenceWorkspace(overrides = {}) {
  const base = {
    research_date: "2026-08-10",
    provenance: [
      source("theme-index", "theme_index", ["index_value", "change_pct"]),
      source("market-status", "market_status", ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"]),
      source("stock-daily", "stock_daily", ["ohlcv", "amount", "turnover", "market_cap"]),
      source("stock-scores", "stock_scores", ["final_score", "rating", "factor_scores"]),
      source("missing", "stock_scores", ["factor_scores"], {
        source_date: null,
        availability: "UNAVAILABLE",
        observed_source: null,
        observed_source_availability: "UNAVAILABLE",
      }),
    ],
    selected_company: {
      evidence_summary: [
        { id: "theme", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548.", source_refs: ["stock-scores", "stock-daily", "theme-index"] },
        { id: "theme-direct", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme-index"] },
        { id: "market", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market-status", "theme-index"] },
        { id: "price", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["stock-daily", "stock-scores"] },
        { id: "ranking", category: "CONTEXT", text: "Rank 1/91, rating AAA, persisted score 59.014.", source_refs: ["stock-scores"] },
        { id: "gap", category: "DATA_GAP", text: "Unavailable factors: technical, valuation; neutral fallback values only explain the persisted score.", source_refs: ["missing"] },
      ],
    },
  };
  return { ...base, ...overrides };
}

function rawAuditInput(input) {
  const metric = { expected: 1, observed: 1, status: "COMPLETE", source_date: "2026-08-10" };
  return {
    schema_version: "research-evidence-v2",
    methodology_version: "method-v1",
    methodology_fingerprint: "fingerprint",
    pipeline_version: "pipeline-v1",
    pipeline_version_availability: "AVAILABLE",
    request: { requested_date: "2026-08-10", requested_code: "002049", date_resolution: "EXACT", code_resolution: "EXACT" },
    coverage: { stock_rows: metric, score_rows: metric, market_indices: metric, theme_index: metric },
    selected_company: {
      evidence_summary: input.selected_company.evidence_summary,
      price: null,
      score: { factors: [{
        id: "correlation",
        label: "Correlation",
        stored_score: 36.548,
        effective_score: 36.548,
        display_score: 36.548,
        weight: 1,
        contribution: 36.548,
        availability: "AVAILABLE",
        calculation_state: "OBSERVED",
        fallback_applied: false,
        fallback_value: null,
        fallback_reason: null,
        method: "recorded",
        inputs: [],
        source_refs: ["stock-scores", "stock-daily", "theme-index"],
      }] },
    },
  };
}

test("P8 theme trajectory accepts real DESC transport but fails malformed duplicate future and endpoint data closed", () => {
  const { projectWorkspaceContext } = loadPresentation();
  const valid = projectWorkspaceContext(contextWorkspace());
  assert.deepEqual(valid.points.map((point) => point.date), ["2026-08-01", "2026-08-10"]);
  assert.equal(valid.currentPointIndex, 1);
  assert.equal(valid.themeEvidenceQuality, "FULL");
  assert.equal(valid.marketEvidenceQuality, "FULL");
  assert.deepEqual(valid.limitations, ["THEME_HISTORY_PARTIAL"]);

  const partial = projectWorkspaceContext(contextWorkspace({
    theme_context: { ...contextWorkspace().theme_context, evidence_quality: "PARTIAL" },
    market_context: { ...contextWorkspace().market_context, evidence_quality: "PARTIAL" },
  }));
  assert.equal(partial.themeEvidenceQuality, "PARTIAL");
  assert.equal(partial.marketEvidenceQuality, "PARTIAL");
  assert.deepEqual(partial.limitations, ["THEME_HISTORY_PARTIAL", "THEME_CONTEXT_PARTIAL", "MARKET_CONTEXT_PARTIAL"]);

  const unavailable = projectWorkspaceContext(contextWorkspace({ theme_context: null, market_context: null }));
  assert.equal(unavailable.themeEvidenceQuality, null);
  assert.equal(unavailable.marketEvidenceQuality, null);
  assert.deepEqual(unavailable.limitations, ["THEME_HISTORY_UNAVAILABLE", "THEME_STRENGTH_UNAVAILABLE", "MARKET_CONTEXT_UNAVAILABLE"]);

  const invalidHistories = [
    [{ date: "2026-08-10", value: 105, change_pct: 1 }, { date: "2026-99-01", value: 90, change_pct: 0 }],
    [{ date: "2026-08-10", value: 105, change_pct: 1 }, { date: "2026-08-10", value: 90, change_pct: 0 }],
    [{ date: "2026-08-11", value: 106, change_pct: 1 }, { date: "2026-08-10", value: 105, change_pct: 1 }],
    [{ date: "2026-08-09", value: 105, change_pct: 1 }, { date: "2026-08-01", value: 90, change_pct: 0 }],
    [{ date: "2026-08-10", value: Number.NaN, change_pct: 1 }, { date: "2026-08-01", value: 90, change_pct: 0 }],
    [{ date: "2026-08-10", value: 105, change_pct: Number.POSITIVE_INFINITY }, { date: "2026-08-01", value: 90, change_pct: 0 }],
  ];
  for (const index_history of invalidHistories) {
    const view = projectWorkspaceContext(contextWorkspace({
      theme_context: { ...contextWorkspace().theme_context, index_history },
    }));
    assert.equal(view.state, "unavailable");
    assert.deepEqual(view.points, []);
    assert.equal(view.currentPointIndex, null);
  }
});

test("P8 evidence facts derive categories from validated provenance, stay single-sentence, bounded and immutable", () => {
  const { formatEvidenceReaderFact, projectWorkspaceEvidenceList } = loadPresentation();
  const input = evidenceWorkspace();
  const before = structuredClone(input);
  const view = projectWorkspaceEvidenceList(input);
  assert.deepEqual(input, before);
  assert.equal(view.items.length, 3);
  assert.deepEqual(view.items.map((item) => item.semantic), [
    "themeSupport", "marketBehavior", "priceStructure",
  ]);
  const zhFacts = view.items.map((item) => formatEvidenceReaderFact(item.readerFact, "zh"));
  const enFacts = view.items.map((item) => formatEvidenceReaderFact(item.readerFact, "en"));
  assert.deepEqual(zhFacts, [
    "2026-08-10 的主题指数变化记录为 +1.20%。",
    "2026-08-10 有可核对的市场表现记录。",
    "2026-08-10 有可核对的价格与交易活动记录。",
  ]);
  assert.deepEqual(enFacts, [
    "The theme-index change recorded on 2026-08-10 was +1.20%.",
    "A market-behavior record is available for 2026-08-10.",
    "A price and trading-activity record is available for 2026-08-10.",
  ]);
  assert.ok([...zhFacts, ...enFacts].every((fact) => fact.length <= 180));
  assert.doesNotMatch(zhFacts.join(" "), /确定性|中性回退|持久|验证|可用性/);
  assert.doesNotMatch(enFacts.join(" "), /deterministic|neutral fallback|persisted|verification|availability/i);
  assert.doesNotMatch(zhFacts.join(" "), /因子|贡献|相关性|概念重合|GREEN|状态码/);
  assert.doesNotMatch(enFacts.join(" "), /factor|contribution|correlation|concept overlap|GREEN|status code/i);
  assert.ok(view.items.every((item) => item.sources.length > 0));
  assert.equal(view.omittedEvidenceCount, 3);
  assert.equal(view.unprojectableEvidenceCount, 2);

  const renamed = evidenceWorkspace();
  renamed.selected_company.evidence_summary.forEach((item, index) => { item.id = `opaque-${index}`; });
  assert.deepEqual(
    projectWorkspaceEvidenceList(renamed).items.map((item) => item.semantic),
    view.items.map((item) => item.semantic),
  );
});

test("P8 fully valid support and context evidence is available without degradation", () => {
  const { projectWorkspaceEvidenceList } = loadPresentation();
  const input = evidenceWorkspace({
    provenance: [
      source("theme-index", "theme_index", ["index_value", "change_pct"]),
      source("market-status", "market_status", ["sh_change", "hs300_change", "zz500_change", "zz1000_change", "cyb_change"]),
      source("stock-daily", "stock_daily", ["ohlcv", "amount", "turnover", "market_cap"]),
      source("stock-scores", "stock_scores", ["final_score", "rating", "factor_scores"]),
    ],
    selected_company: { evidence_summary: [
      { id: "theme", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme-index"] },
      { id: "market", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market-status", "theme-index"] },
      { id: "price", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["stock-daily", "stock-scores"] },
    ] },
  });
  const before = structuredClone(input);
  const view = projectWorkspaceEvidenceList(input);
  assert.deepEqual(input, before);
  assert.equal(view.state, "available");
  assert.deepEqual(view.items.map((item) => item.semantic), ["themeSupport", "marketBehavior", "priceStructure"]);
  assert.deepEqual(view.items.map((item) => item.state), ["support", "context", "context"]);
  assert.deepEqual(view.items.map((item) => item.titleKind), ["marketTheme", "marketTheme", "conditions"]);
  assert.equal(view.unprojectableEvidenceCount, 0);
  assert.equal(view.omittedEvidenceCount, 0);
});

test("P8 semantic claims require the exact entailing provenance tuples", () => {
  const { projectWorkspaceEvidenceList } = loadPresentation();
  const factorItem = { id: "factor", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548." };
  for (const provenance of [
    [source("only-theme", "theme_index", ["index_value", "change_pct"])],
    [source("only-daily", "stock_daily", ["ohlcv", "amount", "turnover", "market_cap"])],
    [source("score-missing-field", "stock_scores", ["final_score", "rating"])],
    [source("score-wrong-field", "stock_scores", ["factor_score"])],
  ]) {
    const view = projectWorkspaceEvidenceList({
      research_date: "2026-08-10",
      provenance,
      selected_company: { evidence_summary: [{ ...factorItem, source_refs: provenance.map((item) => item.id) }] },
    });
    assert.equal(view.state, "unavailable");
    assert.equal(view.items.length, 0);
    assert.equal(view.unprojectableEvidenceCount, 1);
  }

  const invalidSemanticFixtures = [
    {
      provenance: [source("market", "market_status", ["status"]), source("theme", "theme_index", ["index_value", "change_pct"])],
      item: { id: "market", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market", "theme"] },
    },
    {
      provenance: [source("score", "stock_scores", ["final_score"])],
      item: { id: "gap", category: "DATA_GAP", text: "Unavailable factors: valuation; neutral fallback values only explain the persisted score.", source_refs: ["score"] },
    },
  ];
  for (const fixture of invalidSemanticFixtures) {
    const view = projectWorkspaceEvidenceList({
      research_date: "2026-08-10",
      provenance: fixture.provenance,
      selected_company: { evidence_summary: [fixture.item] },
    });
    assert.equal(view.items.length, 0);
    assert.equal(view.unprojectableEvidenceCount, 1);
  }

  const directPrice = projectWorkspaceEvidenceList({
    research_date: "2026-08-10",
    provenance: [source("daily", "stock_daily", ["ohlcv"]), source("score", "stock_scores", ["final_score"])],
    selected_company: { evidence_summary: [{
      id: "conditions",
      category: "CONTEXT",
      text: "2 deterministic condition evaluations triggered; persisted events 0.",
      source_refs: ["daily", "score"],
    }] },
  });
  assert.equal(directPrice.items[0].semantic, "priceStructure");
  assert.equal(directPrice.items[0].sourceClass, "priceActivity");
});

test("F4 factor contributions never enter reader Evidence under any valid audit tuple", () => {
  const { projectWorkspaceEvidenceList } = loadPresentation();
  const matrix = [
    {
      label: "Correlation",
      sources: [
        source("score", "stock_scores", ["final_score", "rating", "factor_scores"]),
        source("daily", "stock_daily", ["ohlcv"]),
        source("theme", "theme_index", ["index_value", "change_pct"]),
      ],
    },
    {
      label: "Technical",
      sources: [
        source("score", "stock_scores", ["final_score", "rating", "factor_scores"]),
        source("daily", "stock_daily", ["ohlcv"]),
      ],
    },
    {
      label: "Concept Overlap",
      sources: [
        source("score", "stock_scores", ["final_score", "rating", "factor_scores"]),
        source("concepts", "concepts.json", ["company_name", "concepts"]),
      ],
    },
    {
      label: "Scale Heuristic",
      sources: [
        source("score", "stock_scores", ["final_score", "rating", "factor_scores"]),
        source("daily", "stock_daily", ["ohlcv", "market_cap"]),
      ],
    },
  ];
  const project = (label, sources) => projectWorkspaceEvidenceList({
    research_date: "2026-08-10",
    provenance: sources,
    selected_company: { evidence_summary: [{
      id: `factor-${label}`,
      category: "SUPPORT",
      text: `Largest available contribution: ${label} 12.500.`,
      source_refs: sources.map((item) => item.id),
    }] },
  });

  for (const fixture of matrix) {
    const input = structuredClone(fixture.sources);
    const excluded = project(fixture.label, input);
    assert.deepEqual(input, fixture.sources);
    assert.equal(excluded.state, "unavailable", fixture.label);
    assert.equal(excluded.items.length, 0, fixture.label);

    for (let sourceIndex = 0; sourceIndex < fixture.sources.length; sourceIndex += 1) {
      const missingResource = fixture.sources.filter((_, index) => index !== sourceIndex);
      assert.equal(project(fixture.label, missingResource).items.length, 0, `${fixture.label} missing resource ${sourceIndex}`);
      for (const field of fixture.sources[sourceIndex].fields) {
        const missingField = fixture.sources.map((entry, index) => index === sourceIndex
          ? { ...entry, fields: entry.fields.filter((candidate) => candidate !== field) }
          : entry);
        if (["factor_scores", "ohlcv", "market_cap", "index_value", "change_pct", "company_name", "concepts"].includes(field)) {
          assert.equal(project(fixture.label, missingField).items.length, 0, `${fixture.label} missing field ${field}`);
        }
      }
    }
  }

  const wrongTuples = [
    ["Correlation", matrix[1].sources],
    ["Technical", matrix[2].sources],
    ["Concept Overlap", matrix[1].sources],
    ["Scale Heuristic", matrix[1].sources.map((entry) => entry.logical_resource === "stock_daily" ? { ...entry, fields: ["ohlcv"] } : entry)],
    ["Sentiment", [...matrix[0].sources, source("concepts", "concepts.json", ["company_name", "concepts"])]],
  ];
  for (const [label, sources] of wrongTuples) {
    const view = project(label, sources);
    assert.equal(view.state, "unavailable", `${label} wrong tuple`);
    assert.equal(view.items.length, 0, `${label} wrong tuple`);
  }
});

test("P8 support fails closed for degraded provenance and invalid prose never becomes a primary fact", () => {
  const { projectWorkspaceEvidenceList } = loadPresentation();
  const degraded = evidenceWorkspace({
    provenance: [
      source("theme-index", "theme_index", ["index_value", "change_pct"], {
        observed_source: null,
        observed_source_availability: "UNAVAILABLE",
      }),
    ],
    selected_company: { evidence_summary: [
      { id: "not-semantic", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme-index"] },
    ] },
  });
  const degradedView = projectWorkspaceEvidenceList(degraded);
  assert.equal(degradedView.items.length, 0);
  assert.equal(degradedView.state, "unavailable");

  for (const text of [
    "First sentence. Second sentence.",
    `${"A".repeat(181)}.`,
    "No terminal punctuation",
  ]) {
    const invalid = projectWorkspaceEvidenceList({
      ...evidenceWorkspace(),
      selected_company: { evidence_summary: [
        { id: "opaque", category: "CONTEXT", text, source_refs: ["stock-daily"] },
      ] },
    });
    assert.equal(invalid.items.length, 0);
    assert.equal(invalid.state, "unavailable");
    assert.equal(invalid.omittedEvidenceCount, 1);
  }
  const partiallyProjectable = projectWorkspaceEvidenceList({
    ...evidenceWorkspace(),
    selected_company: { evidence_summary: [
      { id: "valid", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["stock-daily", "stock-scores"] },
      { id: "invalid", category: "CONTEXT", text: "First sentence. Second sentence.", source_refs: ["stock-daily", "stock-scores"] },
    ] },
  });
  assert.equal(partiallyProjectable.items.length, 1);
  assert.equal(partiallyProjectable.state, "limited");
  assert.equal(partiallyProjectable.unprojectableEvidenceCount, 1);

  const unknownAudit = projectWorkspaceEvidenceList({
    ...evidenceWorkspace(),
    selected_company: { evidence_summary: [
      { id: "unknown", category: "CONTEXT", text: "Pipeline persisted backend order and audit availability.", source_refs: ["market-status"] },
    ] },
  });
  assert.equal(unknownAudit.items.length, 0);
  assert.equal(unknownAudit.unprojectableEvidenceCount, 1);
});

test("F4 primary Evidence uses four reader categories and keeps factor/source tuples secondary", () => {
  const { projectWorkspaceEvidenceList, formatEvidenceReaderFact } = loadPresentation();
  const input = evidenceWorkspace({
    selected_company: { evidence_summary: [
      { id: "theme-direct", category: "SUPPORT", text: "Theme index changed 1.20% on 2026-08-10.", source_refs: ["theme-index"] },
      { id: "market", category: "CONTEXT", text: "Market context GREEN; theme index available.", source_refs: ["market-status", "theme-index"] },
      { id: "price", category: "CONTEXT", text: "2 deterministic condition evaluations triggered; persisted events 0.", source_refs: ["stock-daily", "stock-scores"] },
      { id: "gap", category: "DATA_GAP", text: "Unavailable factors: technical, valuation; neutral fallback values only explain the persisted score.", source_refs: ["missing"] },
      { id: "factor", category: "SUPPORT", text: "Largest available contribution: Correlation 36.548.", source_refs: ["stock-scores", "stock-daily", "theme-index"] },
    ] },
  });
  const view = projectWorkspaceEvidenceList(input);
  const raw = loadStockPresentation().projectRawEvidenceAudit(rawAuditInput(input));
  const primary = view.items.map((item) => ({
    semantic: item.semantic,
    state: item.state,
    dates: item.dates,
    sourceNames: item.sources.map((source) => source.name),
    sentence: formatEvidenceReaderFact(item.readerFact, "zh"),
  }));
  const allowed = new Set(["themeSupport", "marketBehavior", "priceStructure"]);
  assert.equal(raw.factorAudit[0].contribution, 36.548);
  assert.deepEqual(raw.factorAudit[0].sourceRefs, ["stock-scores", "stock-daily", "theme-index"]);
  assert.deepEqual(raw.evidenceSummary.at(-1).sourceRefs, ["stock-scores", "stock-daily", "theme-index"]);
  assert.ok(primary.length > 0);
  assert.ok(primary.every((item) => allowed.has(item.semantic)));
  assert.deepEqual(primary.map((item) => item.semantic), ["themeSupport", "marketBehavior", "priceStructure"]);
  assert.ok(primary.every((item) => item.dates.includes("2026-08-10")));
  assert.ok(primary.every((item) => item.sourceNames.every((name) => typeof name === "string" && name.length > 0)));
  assert.doesNotMatch(JSON.stringify(primary), /factor|贡献|相关性|概念重合|source-|AVAILABLE|UNAVAILABLE/i);
  assert.equal(input.selected_company.evidence_summary.some((item) => /Correlation 36\.548/.test(item.text)), true);
  assert.equal(input.provenance.some((item) => item.id === "stock-scores"), true);
});

test("P8 presentation is ordered, localized and keeps audit detail out of primary evidence", () => {
  const dashboard = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const evidence = read("src/components/research-workspace/evidence-list.tsx");
  const evidenceStyles = read("src/components/research-workspace/evidence-list.module.css");
  const locale = read("src/components/research-workspace/workspace-locale.ts");
  const presentation = read("src/lib/research-dashboard/workspace-presentation.ts");
  const runner = read("tests/browser-support/capture_p8.py");
  assert.ok(dashboard.indexOf('id="context"') < dashboard.indexOf('id="evidence"'));
  assert.match(dashboard, /<SecondaryRelative metrics=\{metrics\} relative=\{relative\} locale=\{locale\}/);
  assert.match(locale, /marketThemeContext:\s*"所属主题近期走势"/);
  assert.match(locale, /evidence:\s*"支持证据"/);
  assert.match(locale, /marketThemeContext:\s*"Recent theme trend"/);
  assert.match(locale, /evidence:\s*"Supporting evidence"/);
  assert.doesNotMatch(locale, /question:\s*"为什么相信当前研究焦点？"|question:\s*"Why believe this current research focus\?"/);
  assert.match(evidence, /<h2>\{copy\.evidence\}<\/h2>/);
  assert.doesNotMatch(evidence, /copy\.question/);
  assert.doesNotMatch(evidence, /为什么相信当前研究焦点|Why believe this current research focus/);
  assert.doesNotMatch(presentation, /rankingContext|kind:\s*"ranking"/);
  assert.doesNotMatch(dashboard, /EngineScorePanel|WorkspaceStatusRail|score-decomposition|Recorded constraints/);
  assert.match(runner, /ordinaryAuditOwners/);
  assert.match(runner, /#score-decomposition/);
  assert.match(evidence, /data-evidence-semantic=\{item\.semantic\}/);
  assert.match(evidence, /data-data-state=/);
  assert.doesNotMatch(evidence, /<details|<summary|item\.detail|source\.id|source\.availability|copy\.availability/);
  assert.match(evidence, /className=\{styles\.fact\}>\{formatEvidenceReaderFact\(item\.readerFact, locale\)\}/);
  assert.doesNotMatch(evidence, /className=\{styles\.sources\}|sourceRefs|source_refs/);
  assert.doesNotMatch(evidence, /svg|network|selectedEvidence/i);
  assert.match(evidenceStyles, /\.list > li\s*\{[^}]*border:\s*0[^}]*background:\s*transparent/);
  assert.match(read("src/components/research-workspace/workspace.module.css"), /\.evidencePrimaryGroup\s*\{[^}]*var\(--ta-glass-primary\)/);
});

test("V3 Context keeps exact date and value interactive while primary audit presentation is removed", () => {
  const dashboard = read("src/components/research-dashboard/stock-research-dashboard.tsx");
  const context = read("src/components/research-workspace/context-visualization.tsx");
  const locale = read("src/components/research-workspace/workspace-locale.ts");

  assert.match(locale, /marketThemeContext:\s*"所属主题近期走势"/);
  assert.match(locale, /marketThemeContext:\s*"Recent theme trend"/);
  assert.match(context, /copy\.trendTitle/);
  assert.match(context, /interpretation\.direction/);
  assert.match(context, /data-theme-strength-point-date/);
  assert.match(context, /data-theme-strength-point-value/);
  assert.doesNotMatch(context, /exactRecords|auditSummary|themeEvidenceQuality|marketEvidenceQuality/);
  assert.doesNotMatch(dashboard, /data-context-audit/);
});

test("V3 Context copy exposes one truthful partial limitation without audit fallback fields", () => {
  const locale = loadWorkspaceLocale();
  assert.match(locale.getWorkspaceCopy("zh").contextVisualization.partialNote, /不完整/);
  assert.match(locale.getWorkspaceCopy("en").contextVisualization.partialNote, /partial/i);
});
