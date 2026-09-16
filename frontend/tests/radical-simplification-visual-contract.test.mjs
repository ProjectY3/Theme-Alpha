import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));

function readSource(relativePath) {
  return readFileSync(`${frontendRoot}/${relativePath}`, "utf8");
}

function matches(source, pattern) {
  return [...source.matchAll(pattern)];
}

test("Homepage exposes exactly the overview, happening, and explore visible stages", () => {
  const homepage = readSource("src/components/homepage-jawad/jawad-homepage.tsx");
  const visibleStages = matches(homepage, /data-workspace-stage=["']([^"']+)["']/g)
    .map((match) => match[1]);

  assert.deepEqual(
    visibleStages,
    ["overview", "happening", "explore"],
    "the Homepage must expose exactly three visible stages in the frozen order",
  );
  assert.doesNotMatch(
    homepage,
    /\b(?:HotThemesStage|EvidenceStage|JawadFocusReveal)\b/,
    "legacy and extra composition owners must be absent from the simplified Homepage owner",
  );
});

test("Stage 1 contains only brand, product value, search, one Opportunity Pulse, and the persistent sphere", () => {
  const homepage = readSource("src/components/homepage-jawad/jawad-homepage.tsx");
  const pulse = readSource("src/components/homepage-jawad/opportunity-pulse.tsx");
  const overview = homepage.match(/<section\b(?=[^>]*data-workspace-stage=["']overview["'])[^>]*>[\s\S]*?<\/section>/)?.[0];

  assert.ok(overview, "Homepage must expose one overview stage");
  const narrativeStart = overview.indexOf("data-stage-one-narrative");
  const spatialStart = overview.indexOf("data-stage-one-spatial-pulse");
  assert.ok(narrativeStart >= 0 && spatialStart > narrativeStart, "Stage 1 must expose dedicated left narrative and right spatial/Pulse owners");
  const narrative = overview.slice(narrativeStart, spatialStart);
  const spatial = overview.slice(spatialStart);
  assert.equal(matches(narrative, /<h1\b/g).length, 1, "the left narrative retains one brand heading");
  assert.equal(matches(narrative, /data-product-proposition(?:=|\s|>)/g).length, 1, "the left narrative retains one product value statement");
  assert.equal(matches(narrative, /<ConfiguredResearchSearch\b/g).length, 1, "Search remains the only left product entry");
  assert.equal(matches(narrative, /<OpportunityPulse\b/g).length, 0, "Pulse must leave the left narrative flow");
  assert.equal(matches(spatial, /<OpportunityPulse\b/g).length, 1, "the right spatial owner contains exactly one Opportunity Pulse");
  assert.equal(matches(overview, /<OpportunityPulse\b/g).length, 1, "Stage 1 must contain exactly one Opportunity Pulse owner");
  assert.doesNotMatch(overview, /MarketOverviewStage|data-today-judgment|data-stage-one-action|data-primary-research-action|heroActions|<Link\b/, "Stage 1 must not render judgment or CTA surfaces");
  assert.doesNotMatch(overview, /Today Judgment|Current Focus|Evidence|Limitation|全市场最热|实时|机会升级/i, "Stage 1 must not add forbidden owners or urgency language");
  assert.match(pulse, /locale\s*===\s*["']zh["']\s*\?\s*["']当前值得关注["']\s*:\s*["']Opportunity Pulse["']/, "the Pulse must own the exact F1 bilingual title");
  assert.doesNotMatch(pulse, /\b(?:rank|score|rating|recommendation|BUY|SELL)\b/i, "the Pulse must not expose evaluation semantics");
  assert.doesNotMatch(pulse, /data-(?:rank|score|rating|status|recommendation)|>\s*(?:Status|状态)\s*</i, "the Pulse must not render status or evaluation chrome");
});

test("Opportunity Pulse owns exact-date evidence requests, cancellation, stale-response protection, and fail-closed states", () => {
  const pulse = readSource("src/components/homepage-jawad/opportunity-pulse.tsx");
  const projection = readSource("src/lib/research-dashboard/opportunity-pulse.ts");
  const homepageV2 = readSource("src/components/research-dashboard/homepage-v2.tsx");

  assert.match(homepageV2, /selectOpportunityPulseSeeds\(workspace\.ranking\.items\)/, "HomepageV2 must derive seeds directly from backend ranking order");
  assert.match(homepageV2, /opportunityPulse=\{workspace\s*\?\s*\{[\s\S]*?theme,[\s\S]*?researchDate:\s*workspace\.research_date,[\s\S]*?locale,[\s\S]*?seeds:\s*opportunityPulseSeeds,[\s\S]*?\}\s*:\s*null\}/, "HomepageV2 must pass only A1 context and seeds");
  const unifiedProjectionCall = homepageV2.match(/projectUnifiedHomePresentation\([\s\S]*?\n\s*\)\n\s*:\s*null;/)?.[0];
  assert.ok(unifiedProjectionCall, "HomepageV2 must retain one unified presentation call");
  assert.doesNotMatch(unifiedProjectionCall, /opportunityPulse/i, "Opportunity Pulse must stay outside UnifiedHomePresentation");
  assert.equal(matches(pulse, /new AbortController\(\)/g).length, 1, "the Pulse effect must own one AbortController");
  assert.match(projection, /Promise\.allSettled\(/, "the Pulse loader must isolate per-seed request failures");
  assert.match(projection, /fetchEvidence\(\{[\s\S]*?theme:\s*request\.theme,[\s\S]*?date:\s*request\.researchDate,[\s\S]*?code:\s*seed\.code,[\s\S]*?signal,?[\s\S]*?\}\)/, "every request must use the exact research date and seed code");
  assert.match(projection, /result\.status\s*!==\s*["']fulfilled["']|result\.value\.state\s*!==\s*["']data["']/, "only fulfilled data responses may render");
  assert.match(projection, /selected_company\.price/, "the Pulse loader must read change from evidence-owned selected company price");
  assert.match(projection, /projectOpportunityPulseItem\(/, "the loader must pass evidence through the pure fail-closed projector");
  assert.match(pulse, /controller\.abort\(\)/, "effect cleanup must abort all in-flight requests");
  assert.match(projection, /signal\.aborted\s*\|\|\s*!isCurrent\(\)/, "completion must guard against aborted or stale updates");
  assert.match(pulse, /\},\s*\[requestIdentity\]\);/, "equivalent seed arrays must not retrigger the effect by reference");
  assert.doesNotMatch(pulse, /\},\s*\[[^\]]*\bseeds\b[^\]]*\]\);/, "the effect must not depend on the unstable seeds reference");
  assert.match(homepageV2.replaceAll("\r", ""), /opportunityPulse=\{workspace\s*\?/, "HomepageV2 must bind Pulse lifetime to current workspace inputs");
  assert.match(readSource("src/components/homepage-jawad/jawad-homepage.tsx"), /<OpportunityPulse[\s\S]*?key=\{buildOpportunityPulseRequestIdentity\(opportunityPulse\)\}/, "changed research context must remount the Pulse into loading state");
  assert.match(pulse, /role=["']status["']/, "loading must expose a neutral accessible status");
  assert.match(pulse, /当前配置研究范围暂无足够的同日机会信号|Not enough same-date opportunity signals in the configured research scope/, "empty projections must fail closed to bounded configured-scope copy");
  assert.match(pulse, /当前配置研究范围暂时无法读取|configured research scope is temporarily unavailable/, "transport failures must remain explicit without implying market coverage");
  assert.match(pulse, /changePct\s*>=\s*0[\s\S]*toFixed\(2\)/, "change values must render with an explicit sign and two decimals");
});

test("Opportunity Pulse styling stays compact, translucent, token-owned, and mobile-safe", () => {
  const css = readSource("src/components/homepage-jawad/jawad-homepage.module.css");
  const pulseSurface = css.match(/\.opportunityPulse\s*\{[\s\S]*?\n\}/)?.[0];
  const mobile = css.slice(css.indexOf("@media (max-width: 47.99rem)"));

  assert.ok(pulseSurface, "Jawad CSS must own one Opportunity Pulse surface");
  assert.match(pulseSurface, /background:\s*rgba\(/, "the Pulse must remain translucent");
  assert.match(pulseSurface, /backdrop-filter:\s*blur\(/, "the Pulse must reuse the glass vocabulary");
  assert.doesNotMatch(pulseSurface, /animation:|box-shadow:|radial-gradient|grid-template-columns/, "the Pulse must not add animation, glow, grid, or card-wall ownership");
  assert.match(mobile, /\.heroSpatialPulse\s*\{[\s\S]*?grid-column:\s*1[\s\S]*?width:\s*100%/, "mobile must recompose the right Pulse owner below the spatial hero instead of shrinking desktop columns");
  assert.match(mobile, /\.opportunityPulse\s*\{[\s\S]*?max-width:\s*100%[\s\S]*?overflow-x:\s*(?:hidden|clip)/, "mobile Pulse must remain readable without horizontal overflow");
});

test("P2 mobile Pulse hit regions clear the compact fixed Rail at 390 and 360", () => {
  const css = readSource("src/components/homepage-jawad/jawad-homepage.module.css");
  const linkRule = css.match(/\.opportunityPulseLink\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const mobile = css.slice(css.indexOf("@media (max-width: 47.99rem)"));
  const mobileHeroRule = mobile.match(/\.hero\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";
  const narrow360 = css.slice(css.indexOf("@media (max-width: 22.5rem)"));
  const narrow360HeroRule = narrow360.match(/\.hero\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? "";

  assert.match(linkRule, /box-sizing:\s*border-box/);
  assert.match(linkRule, /min-height:\s*44px/);
  assert.match(
    mobileHeroRule,
    /padding:\s*calc\(5\.75rem \+ env\(safe-area-inset-top\)\) 0 calc\(5rem \+ env\(safe-area-inset-bottom\)\)/,
    "Stage 1 must reserve the fixed Rail footprint below every Pulse hit region",
  );
  assert.ok(
    css.indexOf(narrow360HeroRule) > css.indexOf(mobileHeroRule),
    "the 360px Hero override is later in the cascade and therefore owns the effective bottom safe area",
  );
  assert.match(
    narrow360HeroRule,
    /padding-bottom:\s*calc\(5rem \+ env\(safe-area-inset-bottom\)\)/,
    "the later 360px override must preserve the same Rail-safe bottom inset",
  );

  const railHeight = 44;
  const railBottom = 0.65 * 16;
  const heroBottomSafeSpace = 5 * 16;
  for (const viewportHeight of [844, 800]) {
    const pulseHitRegionBottom = viewportHeight - heroBottomSafeSpace;
    const railHitRegionTop = viewportHeight - railBottom - railHeight;
    assert.ok(
      pulseHitRegionBottom + 12 <= railHitRegionTop,
      `${viewportHeight}px Stage 1 must keep at least 12px between Pulse and Rail hit regions`,
    );
  }
});

test("DEV-B Stage 2 contains one Theme Context owner and one supporting 60-record theme-index visual", () => {
  const happening = readSource("src/components/homepage-jawad/market-signal-stage.tsx");
  const visual = readSource("src/components/homepage-jawad/theme-explorer-chart.tsx");
  const sharedVisual = readSource("src/components/research-visualizations/theme-strength-chart.tsx");
  const presentation = readSource("src/lib/research-dashboard/unified-home-presentation.ts");

  assert.equal(matches(happening, /<ThemeExplorerChart\b/g).length, 1, "Stage 2 must render one ThemeExplorerChart");
  assert.match(happening, /<ThemeExplorerChart\s+history=\{signal\.history\}\s+label=\{signal\.copy\.chartLabel\}/, "the chart accessible name must use the truthful supporting-chart label");
  assert.equal(matches(happening, /signal\.history\.length\s*===\s*60/g).length, 1, "the supporting chart must require exactly 60 observations");
  assert.equal(matches(happening, /<h2 id=["']theme-context-heading["']>\{signal\.intelligence\.title\}<\/h2>/g).length, 1, "Theme Context must own the visible heading");
  assert.equal(matches(happening, /data-theme-context-supporting-chart/g).length, 1);
  assert.match(presentation, /themeContextChartLabel:\s*\(theme:\s*string\)\s*=>\s*`\$\{theme\}主题指数 · 60 个可用记录`/);
  assert.match(presentation, /themeContextChartLabel:\s*\(theme:\s*string\)\s*=>\s*`\$\{theme\} theme index · 60 available records`/);
  assert.doesNotMatch(presentation, /60日|60 日|60-day|exactly 60 days/i, "Stage 2 visible and accessible copy must not imply 60 consecutive days");
  assert.match(presentation, /context\?\.index_availability\s*!==\s*["']AVAILABLE["']/, "theme history must remain AVAILABLE-only");
  assert.match(presentation, /history\.length\s*!==\s*60/, "theme history must retain its exact 60-point projection guard");
  assert.match(presentation, /!Number\.isFinite\(point\.value\)/, "theme history must reject non-finite values");
  assert.match(visual, /<ThemeStrengthChart\b/, "the Homepage wrapper must delegate to the shared professional chart owner");
  assert.match(sharedVisual, /createChart\(/, "the shared chart must use the installed professional chart owner");
  assert.equal(matches(sharedVisual, /createSeriesMarkers\(/g).length, 1, "the shared chart must render one real latest-point mark");
});

test("DEV-B removes the old product-focus and expansion boundary while retaining no faux controls", () => {
  const happening = readSource("src/components/homepage-jawad/market-signal-stage.tsx");
  const presentation = readSource("src/lib/research-dashboard/unified-home-presentation.ts");
  assert.equal(matches(happening, /data-theme-static-label|data-theme-coverage-note/g).length, 0);
  assert.doesNotMatch(happening, /signal\.(?:productFocusLabel|usableThemes|subjects)/);
  assert.doesNotMatch(happening, /<select\b|role=["']listbox["']|<option\b|aria-haspopup=["']listbox["']/, "a single usable theme must not create a selector or fake alternate options");
  assert.match(presentation, /themeContextTitle:\s*"主题背景"/);
  assert.match(presentation, /themeContextTitle:\s*"Theme Context"/);
});

test("DEV-B Stage 2 contains one ordered six-slot intelligence surface", () => {
  const happening = readSource("src/components/homepage-jawad/market-signal-stage.tsx");
  const presentation = readSource("src/lib/research-dashboard/unified-home-presentation.ts");
  assert.equal(matches(happening, /data-theme-context-intelligence(?:=|\s|>)/g).length, 1);
  assert.equal(matches(happening, /data-ai-interpretation|data-ai-section/g).length, 0);
  assert.equal(matches(happening, /data-theme-indicator(?:=|\s|>)/g).length, 0, "Stage 2 must not revive metric chrome");
  for (const id of ["current-position", "market-behavior", "capital-flow", "news-catalysts", "key-risks", "next-validation"]) assert.match(presentation, new RegExp(`section\\("${id}"`));
  assert.match(happening, /signal\.intelligence\.sections\.map/);
  assert.doesNotMatch(happening, /(?:primary[_A-Z-]?limitation|data-[^\s>]*limitation|主要限制|volatility|波动率)/i, "Stage 2 must not add limitation or volatility chrome");
  assert.match(presentation, /NOT_CONNECTED/);
  assert.match(presentation, /PARTIAL/);
});

test("Stage 2 happening seam contains only the market signal owner", () => {
  const homepage = readSource("src/components/homepage-jawad/jawad-homepage.tsx");
  const stage = homepage.match(/<section\b(?=[^>]*data-workspace-stage=["']happening["'])[^>]*>[\s\S]*?<\/section>/)?.[0];

  assert.ok(stage, "Homepage must expose one happening stage");
  assert.equal(matches(stage, /<MarketSignalStage\b/g).length, 1, "happening must contain one MarketSignalStage");
  assert.doesNotMatch(stage, /<(?:CandidatesStage|EvidenceStage|JawadFocusReveal|ConfiguredResearchSearch)\b/, "happening must not contain another product owner");
});

test("DEV-C Stage 3 contains one bounded relationship graph and no retired discovery owner", () => {
  const graph = readSource("src/components/homepage-jawad/relationship-graph.tsx");
  const model = readSource("src/lib/research-dashboard/relationship-graph.ts");
  const homepage = readSource("src/components/homepage-jawad/jawad-homepage.tsx");
  const scene = readSource("src/components/homepage-jawad/jawad-scene.tsx");
  const presentation = readSource("src/lib/research-dashboard/unified-home-presentation.ts");
  const stage = homepage.match(/<section\b(?=[^>]*data-workspace-stage=["']explore["'])[^>]*>[\s\S]*?<\/section>/)?.[0];

  assert.ok(stage, "Homepage must expose one explore stage");
  assert.equal(matches(stage, /<LazyRelationshipGraph\b/g).length, 1, "explore must contain one lazy RelationshipGraph owner");
  assert.doesNotMatch(stage, /<(?:EvidenceStage|MarketSignalStage|JawadFocusReveal)\b/, "explore must not contain another major content owner");
  assert.equal(matches(graph, /data-relationship-graph(?:=|\s|>)/g).length, 1, "Stage 3 must render one graph region");
  assert.match(graph, /buildRelationshipGraphTransitionFrame\(/);
  assert.match(graph, /frame\.nodes\.map\(/);
  assert.match(graph, /frame\.edges\.map\(/);
  assert.match(model, /原型关系数据/);
  assert.match(model, /Prototype relationship data/);
  assert.doesNotMatch(presentation, /discoveryTitle|discoveryScope|discoverySeeds|OpportunityDiscovery/);
  assert.doesNotMatch(graph, /BUY|SELL|Score|Ranking|Verification|Audit|Limitation/i, "Stage 3 must not expose raw direction or evaluation chrome");
  assert.doesNotMatch(graph, /stateLabel|whyLabel|<table\b|data-card|Card\b|ConfiguredResearchSearch/, "Stage 3 must remain one graph rather than a status, search, table, or card-wall UI");
  const desktopScales = [...scene.matchAll(/const DESKTOP_STAGE_POSES = \{[\s\S]*?(?:hero|focus|evidence): \{[^}]*?scale:\s*([\d.]+)/g)].map((match) => Number(match[1]));
  const mobilePoseBlock = scene.slice(scene.indexOf("const MOBILE_STAGE_POSES"), scene.indexOf("function subscribeToReducedMotion"));
  const mobileScales = [...mobilePoseBlock.matchAll(/(?:hero|focus|evidence): \{[^}]*?scale:\s*([\d.]+)/g)].map((match) => Number(match[1]));
  const desktopPoseBlock = scene.slice(scene.indexOf("const DESKTOP_STAGE_POSES"), scene.indexOf("const MOBILE_STAGE_POSES"));
  const normalizedDesktopScales = [...desktopPoseBlock.matchAll(/(?:hero|focus|evidence): \{[^}]*?scale:\s*([\d.]+)/g)].map((match) => Number(match[1]));
  assert.equal(normalizedDesktopScales.length, 3, "desktop must expose three stable sphere scales");
  assert.equal(mobileScales.length, 3, "mobile must expose three stable sphere scales");
  assert.ok(Math.max(...normalizedDesktopScales) / Math.min(...normalizedDesktopScales) <= 1.105, `desktop sphere scale must stay within approximately ±5%, got ${normalizedDesktopScales}`);
  assert.ok(Math.max(...mobileScales) / Math.min(...mobileScales) <= 1.105, `mobile sphere scale must stay within approximately ±5%, got ${mobileScales}`);
  assert.equal(desktopScales.length > 0, true);
  assert.doesNotMatch(scene, /ResearchGraphNodes|data-research-graph-label|市场|主题|研究/, "A2 must keep the persistent sphere free of semantic stage labels");
});

test("Secondary first viewport contains only WorkspacePrimaryChart and WorkspaceAnalysis", () => {
  const dashboard = readSource("src/components/research-dashboard/stock-research-dashboard.tsx");
  const opening = dashboard.match(/<WorkspaceOpening\b[\s\S]*?<\/WorkspaceOpening>/)?.[0];

  assert.ok(opening, "the Secondary workspace must retain an explicit first-viewport opening region");
  const directRegions = matches(opening, /<(Workspace[A-Z][A-Za-z]+)\b/g).map((match) => match[1]);
  assert.deepEqual(
    directRegions,
    ["WorkspaceOpening", "WorkspacePrimaryChart", "WorkspaceAnalysis"],
    "the Secondary first viewport must contain only the primary chart and analysis",
  );
  assert.doesNotMatch(
    opening,
    /ScoreRail|EngineScore|Context|Evidence|Related|KeyEvents/,
    "the Secondary first viewport must not expose score, context, evidence, related, or event regions",
  );
});

test("Secondary primary chart keeps one price-activity owner around its Kline plus Volume protagonist", () => {
  const dashboard = readSource("src/components/research-dashboard/stock-research-dashboard.tsx");
  const priceStructure = readSource("src/components/research-evidence/price-market-structure.tsx");
  const workspaceLocale = readSource("src/components/research-workspace/workspace-locale.ts");
  const opening = dashboard.match(/<WorkspaceOpening\b[\s\S]*?<\/WorkspaceOpening>/)?.[0];
  assert.ok(opening, "the Secondary workspace must retain an explicit first-viewport opening region");
  const primaryChart = opening.match(/<WorkspacePrimaryChart\b[\s\S]*?<\/WorkspacePrimaryChart>/)?.[0];

  assert.ok(primaryChart, "the Secondary opening must contain WorkspacePrimaryChart");
  const priceActivitySections = matches(
    primaryChart,
    /<section\b(?=[^>]*\bid=["']price-activity["'])(?=[^>]*\bdata-price-activity-target(?:=|\s|>))[^>]*>[\s\S]*?<\/section>/g,
  );
  assert.equal(priceActivitySections.length, 1, "WorkspacePrimaryChart must contain exactly one accessible price-activity section");
  assert.equal(matches(priceActivitySections[0][0], /<PriceMarketStructure\b/g).length, 1, "the price-activity section must contain exactly one PriceMarketStructure");
  assert.equal(matches(priceStructure, /<InteractivePriceActivity\b/g).length, 1, "PriceMarketStructure must own the interactive price/activity visual");
  assert.match(workspaceLocale, /volume:\s*["']volume["']/, "the price/activity locale owner must retain Volume semantics");
  assert.match(workspaceLocale, /volume:\s*["']成交量["']/, "the Chinese price/activity locale owner must retain Volume semantics");
});

test("P7 Secondary AI Opportunity Dock contains exactly four localized bounded sections in semantic order", () => {
  const dashboard = readSource("src/components/research-dashboard/stock-research-dashboard.tsx");
  const shell = readSource("src/components/research-workspace/workspace-shell.tsx");
  const explanation = readSource("src/components/research-dashboard/research-explanation.tsx");
  const workspaceLocale = readSource("src/components/research-workspace/workspace-locale.ts");
  const opening = dashboard.match(/<WorkspaceOpening\b[\s\S]*?<\/WorkspaceOpening>/)?.[0];
  assert.ok(opening, "the Secondary workspace must retain an explicit first-viewport opening region");
  const analysis = opening.match(/<WorkspaceAnalysis\b[\s\S]*?<\/WorkspaceAnalysis>/)?.[0];

  assert.ok(analysis, "the Secondary opening must contain one WorkspaceAnalysis region");
  assert.equal(matches(analysis, /<ResearchExplanation\b/g).length, 1, "current WorkspaceAnalysis must contain one ResearchExplanation branch");
  assert.doesNotMatch(analysis, /HistoricalInspectionSummary|LinkedInspectionPanel/, "historical inspection stays chart-only");
  assert.match(dashboard, /\{current && <WorkspaceAnalysis/);
  assert.match(dashboard, /historicalContextAudit=\{!current \? <HistoricalContextAudit/);
  assert.match(readSource("src/components/research-dashboard/raw-evidence-methodology.tsx"), /mountAudit && \([\s\S]*historicalContextAudit/);
  assert.equal(matches(shell, /export function WorkspaceAnalysis\b/g).length, 1, "workspace-shell must own exactly one WorkspaceAnalysis component");
  assert.equal(matches(shell, /data-workspace-analysis(?:=|\s|>)/g).length, 1, "WorkspaceAnalysis must expose the approved workspace-analysis seam");
  assert.equal(matches(explanation, /data-ai-analysis(?:=|\s|>)/g).length, 1, "ResearchExplanation must own exactly one AI analysis");
  assert.equal(matches(explanation, /data-ai-analysis-section(?:=|\s|>)/g).length, 4, "ResearchExplanation must render exactly four AI analysis sections");
  const copyPaths = ["fundFlow", "position", "catalyst", "watch"].map((key) => `copy.aiAnalysis.${key}`);
  const copyPositions = copyPaths.map((copyPath) => explanation.indexOf(copyPath));
  assert.ok(copyPositions.every((position) => position >= 0), "ResearchExplanation must render all four approved AI analysis labels");
  assert.ok(copyPositions.every((position, index) => index === 0 || copyPositions[index - 1] < position), "AI analysis labels must stay ordered as current view, why, risk, then watch next");
  const chineseLabels = { fundFlow: "资金关注", position: "当前位置", catalyst: "新闻 / 事件催化", watch: "观察条件" };
  for (const [key, label] of Object.entries(chineseLabels)) {
    assert.equal(
      matches(workspaceLocale, new RegExp(`${key}\\s*:\\s*["']${label}["']`, "g")).length,
      1,
      `workspace locale must own aiAnalysis.${key} as the exact Chinese label: ${label}`,
    );
  }
});

test("P6 Secondary desktop opening is a chart canvas with a reserved AI dock, not an overlay or two equal cards", () => {
  const workspaceCss = readSource("src/components/research-workspace/workspace.module.css");
  const opening = workspaceCss.match(/\.opening\s*\{[\s\S]*?\n\}/)?.[0];
  const primaryChart = workspaceCss.match(/\.primaryChart\s*\{[\s\S]*?\n\}/)?.[0];
  const analysis = workspaceCss.match(/\.analysis\s*\{[\s\S]*?\n\}/)?.[0];
  const mobile = workspaceCss.slice(workspaceCss.indexOf("@media (max-width: 47.99rem)"));

  assert.ok(opening && primaryChart && analysis, "workspace CSS must own opening, chart, and analysis regions");
  assert.match(opening, /position:\s*relative/, "the opening must establish one spatial canvas");
  assert.match(opening, /grid-template-columns:\s*minmax\(0,\s*74fr\)\s+minmax\(19rem,\s*26fr\)/, "the chart must reserve a 74/26 non-overlapping dock region");
  assert.doesNotMatch(opening, /grid-template-columns:\s*minmax\(0,\s*2\.125fr\)/, "the old equal-card grid must be removed");
  assert.match(primaryChart, /width:\s*100%/, "the Kline canvas must own the full opening width");
  assert.match(analysis, /position:\s*relative/, "desktop AI analysis must stay in its reserved dock region");
  assert.match(analysis, /width:\s*auto/, "desktop AI analysis must consume only its reserved grid track");
  assert.doesNotMatch(analysis, /position:\s*absolute/, "desktop AI analysis must never obscure the chart or latest price scale");
  assert.match(mobile, /\.analysis\s*\{[\s\S]*?position:\s*(?:relative|static)/, "mobile must restore the AI analysis to document flow after the chart");
});

test("Secondary entrance resolves the real AI intelligence layer after the chart", () => {
  const entrance = readSource("src/components/research-workspace/workspace-entrance.tsx");

  assert.match(entrance, /data-workspace-chart-semantic-state="pending"/, "the dock must start behind the chart semantic authority");
  assert.match(entrance, /coordinator\.subscribe\(applySnapshot\)[\s\S]*coordinator\.reconcile\(\)/, "the dock must use the shared bounded entrance timeline");
  assert.doesNotMatch(entrance, /selector:\s*["']\[data-workspace-analysis\]["']/, "the dock must not run on an independent root animation");
  assert.doesNotMatch(entrance, /\[data-workspace-judgment\]/, "the entrance must not target the removed judgment owner");
});
