import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");

export function assertSingleGraphJsxOwner(source) {
  const tree = ts.createSourceFile('graph-contract.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(tree.parseDiagnostics.length, 0, 'graph JSX source must parse');
  let owners = 0;
  function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
      && node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute)
        && attribute.name.getText(tree) === 'data-relationship-graph')) owners += 1;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.equal(owners, 1, 'exactly one JSX graph owner must exist');
}

function balancedBlock(source, signature) {
  const signatureIndex = source.indexOf(signature);
  assert.notEqual(signatureIndex, -1, `${signature} must exist`);
  const open = source.indexOf("{", signatureIndex + signature.length);
  assert.notEqual(open, -1, `${signature} must own a block`);
  let depth = 0;
  for (let cursor = open; cursor < source.length; cursor += 1) {
    if (source[cursor] === "{") depth += 1;
    if (source[cursor] === "}") depth -= 1;
    if (depth === 0) return source.slice(signatureIndex, cursor + 1);
  }
  assert.fail(`${signature} block must close`);
}

export function jawadSources() {
  return {
    integration: read("src/components/research-dashboard/homepage-v2.tsx"),
    homepage: read("src/components/homepage-jawad/jawad-homepage.tsx"),
    marketSignal: read("src/components/homepage-jawad/market-signal-stage.tsx"),
    relationshipGraph: read("src/components/homepage-jawad/relationship-graph.tsx"),
    lazyRelationshipGraph: read("src/components/homepage-jawad/lazy-relationship-graph.tsx"),
    scene: read("src/components/homepage-jawad/jawad-scene.tsx"),
    controller: read("src/components/homepage-jawad/jawad-stage-controller.tsx"),
    stageProgress: read("src/components/homepage-jawad/jawad-stage-progress.ts"),
    styles: read("src/components/homepage-jawad/jawad-homepage.module.css"),
    nav: read("src/components/nav.tsx"),
    locale: read("src/lib/research-dashboard/homepage-locale.ts"),
  };
}

export function ownedSection(source, id) {
  const idIndex = source.indexOf(`id="${id}"`);
  const start = source.lastIndexOf("<section", idIndex);
  const end = source.indexOf("</section>", idIndex);
  assert.equal([idIndex, start, end].every((index) => index >= 0), true, `${id} section must exist`);
  const body = source.slice(start, end);
  const opening = body.slice(0, body.indexOf(">") + 1);
  return { body, opening, start, end };
}

export function assertJawadIntegrationContract(sources = jawadSources()) {
  const { integration } = sources;
  assert.match(integration, /import \{ JawadHomepage \} from "@\/components\/homepage-jawad\/jawad-homepage";/);
  assert.equal((integration.match(/<JawadHomepage\b/g) ?? []).length, 1);
}

export function assertJawadSceneContract(sources = jawadSources()) {
  const { homepage, scene } = sources;
  assert.match(homepage, /const JawadScene = dynamic\(\(\) => import\("\.\/jawad-scene"\)\);/);
  assert.equal((homepage.match(/<JawadScene\s*\/>/g) ?? []).length, 1);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  assert.match(homepage, /data-jawad-grid/);
  assert.match(homepage, /data-jawad-vignette/);
  assert.match(scene, /data-jawad-starfield/);
  assert.match(scene, /data-jawad-anchor/);
}

export function assertJawadStageContract() {
  const { homepage, controller } = jawadSources();
  assert.match(homepage, /import \{ JawadStageController \} from "\.\/jawad-stage-controller";/);
  assert.equal((homepage.match(/<JawadStageController>/g) ?? []).length, 1);
  assert.equal((controller.match(/gsap\.timeline\(/g) ?? []).length, 1);
  assert.match(controller, /scrollTrigger:\s*\{/);
  assert.match(controller, /progress:\s*2/);

  const stageTokens = ["overview", "happening", "explore"].map((stage) => `data-workspace-stage="${stage}"`);
  const positions = stageTokens.map((token) => homepage.indexOf(token));
  assert.equal(positions.every((position) => position >= 0), true);
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right));
  assert.equal((homepage.match(/data-workspace-stage=/g) ?? []).length, 3);
}

export function assertJawadNavigationContract(sources = jawadSources()) {
  const { controller, stageProgress } = sources;
  const expectedTargets = [
    ["research-workspace-heading", 0],
    ["research-network", 0],
    ["configured-research-search", 0],
    ["theme-strength", 1],
    ["market-context", 1],
    ["research-subjects", 2],
    ["current-focus", 2],
  ];
  for (const [id, stage] of expectedTargets) {
    assert.match(stageProgress, new RegExp(`"${id}": ${stage}`));
  }
  for (const id of ["signals", "evidence", "evidence-overview", "research-outputs", "system-proof"]) {
    assert.doesNotMatch(stageProgress, new RegExp(`"?${id}"?: [012]`));
  }
  assert.match(controller, /const settleStageAtTarget = \(target: 0 \| 1 \| 2\)/);
  assert.equal((controller.match(/window\.addEventListener\(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor\)/g) ?? []).length, 2);
  assert.equal((controller.match(/window\.removeEventListener\(HOMEPAGE_LINK_FOCUS_EVENT, handleAnnouncedAnchor\)/g) ?? []).length, 2);
  assert.match(controller, /const applyReducedMotionStage = \(progress: number\)/);
}

export function assertJawadRetiredSystemsContract() {
  const { integration, homepage, scene } = jawadSources();
  assert.doesNotMatch(`${integration}\n${homepage}\n${scene}`, /ResearchUniverse|SignalField|ResearchLens|ResearchInstrument|Txemalon|Spline|Keyboard/);
}

export function assertJawadWorldContract() {
  const sources = jawadSources();
  assertJawadIntegrationContract(sources);
  assertJawadSceneContract(sources);
  assertJawadStageContract();
  assertJawadNavigationContract(sources);
  assertJawadRetiredSystemsContract();
}

export function assertJawadHeroContract() {
  const { homepage } = jawadSources();
  const overview = ownedSection(homepage, "research-network");
  assert.match(overview.opening, /data-workspace-stage="overview"/);
  assert.equal((overview.body.match(/<h1\b/g) ?? []).length, 1);
  assert.match(overview.body, /id="research-workspace-heading"/);
  assert.match(overview.body, /data-product-proposition/);
  assert.match(overview.body, /\{brand\}/);
  assert.match(overview.body, /\{systemLabel\}/);
  assert.match(overview.body, /unifiedPresentation\?\.overview\.copy\.valueProposition \?\? proposition/);
  assert.equal((overview.body.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((overview.body.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((overview.body.match(/data-primary-research-action|<Link\b|<a\b/g) ?? []).length, 0);
  assert.doesNotMatch(overview.body, /candidateName|candidateHref|candidateJudgment|strongestEvidence|primaryLimitation|rank|score|coverage|availability|provenance|source[_ -]?id|audit|research_date|final_score/i);
}

export function assertJawadFocusEvidenceContract() {
  const { relationshipGraph, lazyRelationshipGraph, homepage, marketSignal } = jawadSources();
  const happening = ownedSection(homepage, "evidence-overview");
  const explore = ownedSection(homepage, "signals");
  assert.match(happening.opening, /data-workspace-stage="happening"/);
  assert.match(explore.opening, /data-workspace-stage="explore"/);
  assert.equal((homepage.match(/data-jawad-focus-plane/g) ?? []).length, 1);
  assert.equal((homepage.match(/data-jawad-evidence-plane/g) ?? []).length, 1);
  assert.equal((happening.body.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.equal((marketSignal.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.equal((marketSignal.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.match(marketSignal, /signal\.intelligence\.sections\.map/);
  assert.doesNotMatch(marketSignal, /data-theme-indicator/);
  assert.equal((explore.body.match(/<LazyRelationshipGraph\b/g) ?? []).length, 1);
  assert.match(lazyRelationshipGraph, /import\("\.\/relationship-graph"\)/);
  assert.match(lazyRelationshipGraph, /isRelationshipHash\(window\.location\.hash\)/);
  assert.match(lazyRelationshipGraph, /IntersectionObserver/);
  assertSingleGraphJsxOwner(relationshipGraph);
  assert.doesNotMatch(`${happening.body}\n${explore.body}`, /selected_company|Selected Company|selected-company|strongestEvidence|primaryLimitation|verificationStatus|rank|score|coverage|availability|provenance|source[_ -]?id|audit|final_score/i);
}

export function assertJawadNoCandidateContract() {
  const { relationshipGraph, lazyRelationshipGraph, homepage, marketSignal } = jawadSources();
  const overview = ownedSection(homepage, "research-network");
  const happening = ownedSection(homepage, "evidence-overview");
  const explore = ownedSection(homepage, "signals");
  assert.equal((overview.body.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((overview.body.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((overview.body.match(/data-primary-research-action|<Link\b|<a\b/g) ?? []).length, 0);
  assert.equal((happening.body.match(/<MarketSignalStage\b/g) ?? []).length, 1);
  assert.equal((marketSignal.match(/<ThemeExplorerChart\b/g) ?? []).length, 1);
  assert.equal((marketSignal.match(/data-theme-context-intelligence/g) ?? []).length, 1);
  assert.match(marketSignal, /signal\.intelligence\.sections\.map\(/);
  assert.doesNotMatch(marketSignal, /data-theme-indicator/);
  assert.equal((explore.body.match(/<LazyRelationshipGraph\b/g) ?? []).length, 1);
  assert.match(lazyRelationshipGraph, /import\("\.\/relationship-graph"\)/);
  assert.match(lazyRelationshipGraph, /isRelationshipHash\(window\.location\.hash\)/);
  assert.match(lazyRelationshipGraph, /IntersectionObserver/);
  assertSingleGraphJsxOwner(relationshipGraph);
  assert.doesNotMatch(
    `${overview.body}\n${happening.body}\n${explore.body}`,
    /candidateName|candidateHref|candidateJudgment|strongestEvidence|primaryLimitation|verificationStatus|emptyFocusMessage|data-(?:focus|evidence)-research-action/,
  );
}

export function assertJawadRequestContract() {
  const { integration, homepage } = jawadSources();
  const overview = ownedSection(homepage, "research-network");
  const happening = ownedSection(homepage, "evidence-overview");
  const explore = ownedSection(homepage, "signals");
  assert.match(integration, /requestPanel=\{!workspace \? <HomepageRequestPanel\b/);
  assert.equal((integration.match(/<HomepageRequestPanel\b/g) ?? []).length, 1);
  assert.match(overview.body, /\{!unifiedPresentation \? requestPanel : null\}/);
  assert.equal((homepage.match(/!unifiedPresentation \? requestPanel : null/g) ?? []).length, 1);
  assert.doesNotMatch(happening.body, /requestPanel/);
  assert.doesNotMatch(explore.body, /requestPanel/);
  assert.match(integration, /role="status"/);
  assert.match(integration, /role="alert"/);
  assert.match(integration, /request-empty-heading/);
  assert.match(integration, /request-error-heading/);
  assert.match(integration, /retry-evidence-button/);
}

export function assertJawadAnchorContract() {
  const { homepage } = jawadSources();
  const overview = ownedSection(homepage, "research-network");
  const happening = ownedSection(homepage, "evidence-overview");
  const explore = ownedSection(homepage, "signals");
  assert.match(overview.opening, /data-workspace-stage="overview"/);
  for (const id of ["market-context", "research-state"]) assert.match(happening.body, new RegExp(`id="${id}"`));
  assert.match(explore.body, /id="research-outputs"/);
  assert.doesNotMatch(happening.body, /id="signals"|id="research-outputs"|id="system-proof"/);
  assert.doesNotMatch(explore.body, /id="evidence-overview"|id="market-context"|id="research-state"|id="system-proof"/);
  assert.doesNotMatch(homepage, /id="system-proof"/);
  const ids = ["research-network", "market-context", "research-state", "evidence-overview", "signals", "research-outputs"];
  for (const id of ids) assert.equal((homepage.match(new RegExp(`id="${id}"`, "g")) ?? []).length, 1, id);
}

export function assertJawadMobileContract() {
  const { scene, styles } = jawadSources();
  assert.match(scene, /const mobileWorldQuery = "\(max-width: 47\.99rem\)"/);
  assert.match(scene, /const MOBILE_STAGE_POSES/);
  assert.match(scene, /const poses = mobile \? MOBILE_STAGE_POSES : DESKTOP_STAGE_POSES/);
  assert.match(scene, /if \(window\.matchMedia\("\(pointer: coarse\)"\)\.matches \|\| reducedMotion\) return/);
  assert.equal((scene.match(/<Canvas\b/g) ?? []).length, 1);
  const mobile = balancedBlock(styles, "@media (max-width: 47.99rem)");
  assert.match(styles, /overflow-x:\s*clip/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) \{[\s\S]*?\.stageRailLink\s*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) \{[\s\S]*?\.stageRailLabel\s*\{[^}]*display:\s*flex/);
  assert.match(styles, /\.stageRailLabel\s*\{[^}]*opacity:\s*0[^}]*visibility:\s*hidden/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) \{[\s\S]*?\.stageRailLink:hover:not\(:focus-visible\) \.stageRailLabel\s*\{[^}]*opacity:\s*0[^}]*visibility:\s*hidden/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) \{[\s\S]*?\.stageRailLink:focus-visible \.stageRailLabel\s*\{[^}]*opacity:\s*1[^}]*visibility:\s*visible/);
  assert.match(styles, /\.stageRailLink:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  assert.match(styles, /@media \(max-width: 47\.99rem\) \{[\s\S]*?\.relationshipGraph\s*\{[^}]*width:\s*calc\(100vw - 1\.5rem\)/);
  assert.match(styles, /\.relationshipGraphBack\s*\{[^}]*min-height:\s*44px/);
  assert.doesNotMatch(mobile, /overflow-x:\s*(?:auto|scroll)/);
}

export function assertJawadReducedMotionContract() {
  const { scene, controller, styles } = jawadSources();
  assert.match(scene, /function ReducedMotionWorld[\s\S]*?<StaticAnchor mobile=\{mobile\} stageProgress=\{stageProgress\} \/>[\s\S]*?<StaticStarfield mobile=\{mobile\} \/>/);
  assert.match(scene, /\{reducedMotion \? \([\s\S]*?<ReducedMotionWorld mobile=\{mobile\} \/>[\s\S]*?\) : \([\s\S]*?<AnimatedWorld mouse=\{mouse\} mobile=\{mobile\} \/>[\s\S]*?<AnimatedStarfield mobile=\{mobile\} \/>/);
  assert.match(scene, /document\.addEventListener\("visibilitychange", onStoreChange\)[\s\S]*document\.removeEventListener\("visibilitychange", onStoreChange\)/);
  assert.match(scene, /frameloop=\{resolveJawadSceneFrameloop\(reducedMotion, visibilityState\)\}/);
  assert.match(controller, /reduceMotion:\s*"\(prefers-reduced-motion: reduce\)"/);
  assert.match(controller, /gsap\.set\(\[heroCopy, focusPlane, evidencePlane\], \{ clearProps: "all" \}\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.relationshipNodeAction,[\s\S]*?\.relationshipNodeStatic,[\s\S]*?\.relationshipGraphBack\s*\{[^}]*animation:\s*none !important[^}]*transition:\s*none !important/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.stageRailLink,[\s\S]*?\.stageRailDot,[\s\S]*?\.stageRailLabel\s*\{[^}]*transition:\s*none/);
}

export function assertJawadHeaderLocaleContract() {
  const { nav } = jawadSources();
  assert.match(nav, /buildHeaderHomeLinks\(context, activeLocale, localeQueryRepresentation\)/);
  assert.match(nav, /buildHomepageLocaleHref\(window\.location\.href, locale\)/);
  assert.match(nav, /const ownsProductLocale = routeKind !== null/);
  assert.match(nav, /<Link href=\{brandHref\}[\s\S]*?\{copy\.product\.name\}[\s\S]*?<\/Link>/);
  assert.equal((nav.match(/data-homepage-minimal-header/g) ?? []).length, 1);
  assert.match(nav, /data-homepage-minimal-header role="group"[\s\S]*?aria-label=\{copy\.nav\.languageLabel\}/);
  assert.match(nav, /\{ownsProductLocale \? \([\s\S]*?data-homepage-minimal-header[\s\S]*?\) : \([\s\S]*?data-home-desktop-navigation/);
  assert.match(nav, /\{!ownsProductLocale \? <nav[\s\S]*?data-home-mobile-navigation/);
  assert.match(nav, /button type="button" aria-pressed=\{activeLocale === locale\}[\s\S]*?min-h-11 min-w-11/);
  assert.match(nav, /locale === "zh" \? <>中<\/> : <>EN<\/>/);
  const minimalStart = nav.indexOf("data-homepage-minimal-header");
  const minimalEnd = nav.indexOf(") : (", minimalStart);
  assert.equal(minimalStart >= 0 && minimalEnd > minimalStart, true);
  assert.doesNotMatch(nav.slice(minimalStart, minimalEnd), /<nav\b|links\.map|data-home-(?:desktop|mobile)-navigation/);
}
