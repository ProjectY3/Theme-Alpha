import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import * as graphContract from "./jawad-approved-contract.mjs";
import { fileURLToPath } from "node:url";
import {
  assertJawadFocusEvidenceContract,
  assertJawadAnchorContract,
  assertJawadHeaderLocaleContract,
  assertJawadHeroContract,
  assertJawadMobileContract,
  assertJawadNoCandidateContract,
  assertJawadReducedMotionContract,
  assertJawadRequestContract,
  assertJawadWorldContract,
  jawadSources,
  ownedSection,
} from "./jawad-approved-contract.mjs";

test('JSX graph owner ignores selector and comment strings around one real owner', () => {
  assert.equal(typeof graphContract.assertSingleGraphJsxOwner, 'function');
  graphContract.assertSingleGraphJsxOwner(`
    const selector = '[data-relationship-graph]';
    // <section data-relationship-graph />
    const example = '<section data-relationship-graph />';
    export const Graph = () => <section data-relationship-graph><span>{selector}</span></section>;
  `);
  graphContract.assertSingleGraphJsxOwner('export const Graph = () => <section data-relationship-graph />;');
});

test('JSX graph owner rejects missing ownership despite selector and comment text', () => {
  assert.equal(typeof graphContract.assertSingleGraphJsxOwner, 'function');
  assert.throws(() => graphContract.assertSingleGraphJsxOwner(`
    const selector = '[data-relationship-graph]';
    // data-relationship-graph
    export const Graph = () => <section data-other="data-relationship-graph" />;
  `), /exactly one JSX graph owner/);
});

test('JSX graph owner rejects two actual owners rather than accepting token adjustments', () => {
  assert.equal(typeof graphContract.assertSingleGraphJsxOwner, 'function');
  assert.throws(() => graphContract.assertSingleGraphJsxOwner(
    'export const Graph = () => <><section data-relationship-graph /><section data-relationship-graph /></>;'
  ), /exactly one JSX graph owner/);
});

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const component = await readFile(
  path.join(frontendRoot, "src", "components", "sections", "assistant-section.tsx"),
  "utf8",
);
const retiredHeroExists = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "hero-3d.tsx"),
  "utf8",
).then(() => true, () => false);
const focusVisual = await readFile(
  path.join(frontendRoot, "src", "components", "research-dashboard", "research-focus-visualization.tsx"),
  "utf8",
);
const candidates = await readFile(
  path.join(frontendRoot, "src", "components", "research-dashboard", "current-candidates.tsx"),
  "utf8",
);
const page = await readFile(path.join(frontendRoot, "src", "app", "page.tsx"), "utf8");
const homepage = await readFile(path.join(frontendRoot, "src", "components", "research-dashboard", "homepage-v2.tsx"), "utf8");
const homepageContract = await readFile(path.join(frontendRoot, "src", "lib", "research-dashboard", "homepage.ts"), "utf8");
const homepageLocale = await readFile(path.join(frontendRoot, "src", "lib", "research-dashboard", "homepage-locale.ts"), "utf8");
const layout = await readFile(path.join(frontendRoot, "src", "app", "layout.tsx"), "utf8");
const nav = await readFile(path.join(frontendRoot, "src", "components", "nav.tsx"), "utf8");
const controls = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "glass-controls.tsx"),
  "utf8",
);
const clock = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "live-clock.tsx"),
  "utf8",
);
const ranking = await readFile(
  path.join(frontendRoot, "src", "components", "research-evidence", "ranking-table.tsx"),
  "utf8",
);
const reducedMotionHook = await readFile(
  path.join(frontendRoot, "src", "hooks", "use-reduced-motion.ts"),
  "utf8",
).catch(() => "");
const snapScroll = await readFile(
  path.join(frontendRoot, "src", "components", "sections", "snap-scroll.tsx"),
  "utf8",
);
const themeFadeOut = await readFile(
  path.join(frontendRoot, "src", "components", "sections", "theme-fade-out.tsx"),
  "utf8",
);
const revealSection = await readFile(
  path.join(frontendRoot, "src", "components", "sections", "reveal-section.tsx"),
  "utf8",
);
const customCursor = await readFile(
  path.join(frontendRoot, "src", "components", "custom-cursor.tsx"),
  "utf8",
);

test("assistant section represents message failures as an accessible error", () => {
  assert.match(
    component,
    /const \[error, setError\] = useState<string \| null>\(null\)/,
  );
  assert.match(component, /role="alert"/);
  assert.match(component, /助手提醒暂时不可用，请稍后重试。/);
  assert.match(
    component,
    /\.catch\(\(\) => \{[\s\S]*?setMessages\(\[\]\);[\s\S]*?setError\("助手提醒暂时不可用，请稍后重试。"\)/,
  );
});

test("assistant section renders loading then error then legal empty then data", () => {
  const loadingBranch = component.indexOf("{loading ? (");
  const errorBranch = component.indexOf(") : error ? (");
  const emptyBranch = component.indexOf(") : messages.length === 0 ? (");
  const dataBranch = component.indexOf("<RevealSection", emptyBranch);

  assert.ok(loadingBranch >= 0, "loading branch is required");
  assert.ok(errorBranch > loadingBranch, "error must follow loading");
  assert.ok(emptyBranch > errorBranch, "legal empty must follow error");
  assert.ok(dataBranch > emptyBranch, "data must follow legal empty");
});

test("assistant session changes clear stale errors and re-enter loading", () => {
  assert.match(
    component,
    /onClick=\{\(\) => \{[\s\S]*?setLoading\(true\);[\s\S]*?setError\(null\);[\s\S]*?setSession\(item\.value\);/,
  );
  assert.match(
    component,
    /useEffect\(\(\) => \{[\s\S]*?fetchAssistantMessages[\s\S]*?\}, \[session\]\);/,
  );
  assert.doesNotMatch(
    component,
    /useEffect\(\(\) => \{\s*let cancelled = false;\s*setLoading\(true\)/,
  );
});

test("assistant summary failure does not erase successfully loaded messages", () => {
  assert.match(
    component,
    /catch \{\s*if \(!cancelled\) setSummary\(null\);\s*\}/,
  );
  assert.doesNotMatch(
    component,
    /catch \{\s*if \(!cancelled\) \{\s*setSummary\(null\);\s*setMessages\(\[\]\)/,
  );
});

test("Stage 1 overview presents one clear Theme Alpha heading and proposition", () => {
  assert.equal((`${layout}\n${page}`.match(/<h1\b/g) ?? []).length, 0);
  assertJawadHeroContract();
});

test("root layout mounts navigation, skip link, and the only main landmark", () => {
  const homepageSource = `${layout}\n${page}\n${homepage}`;
  assert.match(layout, /import \{ HomepageSkipLink, Nav \} from "@\/components\/nav"/);
  assert.match(nav, /href="#main-content"/);
  assert.match(layout, /<HomepageSkipLink\s*\/>/);
  assert.match(layout, /<Nav\s*\/>/);
  assert.equal((homepageSource.match(/<main\b/g) ?? []).length, 1);
  assert.match(layout, /<main id="main-content">/);
});

test("Stage 1 overview owns configured search and opportunity pulse with zero CTA", () => {
  assertJawadHeroContract();
  assertJawadNoCandidateContract();
  assertJawadRequestContract();
  const overview = ownedSection(jawadSources().homepage, "research-network").body;
  assert.equal((overview.match(/<ConfiguredResearchSearch\b/g) ?? []).length, 1);
  assert.equal((overview.match(/<OpportunityPulse\b/g) ?? []).length, 1);
  assert.equal((overview.match(/data-primary-research-action|<Link\b|<a\b/g) ?? []).length, 0);
});

test("metadata and localized copy identify one AI Market Research System", () => {
  assert.match(layout, /title:\s*"[^"]*AI Market Research System[^"]*"/i);
  assert.match(layout, /description:\s*"[^"]*AI Market Research System[^"]*"/i);
  assert.match(homepageLocale, /systemLabel:\s*"AI 市场研究系统"/);
  assert.match(homepageLocale, /systemLabel:\s*"AI Market Research System"/);
  assert.match(homepageLocale, /proposition:\s*"从市场变化中，找到值得继续研究的机会与风险。"/);
  assert.match(homepageLocale, /proposition:\s*"(?=[^"]*market change)(?=[^"]*opportunit)(?=[^"]*risk)(?=[^"]*further research)[^"]*"/i);
  assert.doesNotMatch(`${layout}\n${homepageLocale}`, /AI Research Workflow System|portfolio|选股系统/i);
  assert.match(nav, /buildHeaderHomeLinks/);
});

test("homepage retires old Hero systems while keeping one unlabelled Jawad sphere anchor", () => {
  assert.equal(retiredHeroExists, false);
  assert.match(page, /<ResearchSystemClient/);
  assertJawadWorldContract();
});

test("homepage stages and discovery keep bounded responsive Jawad composition", () => {
  assertJawadWorldContract();
  assertJawadMobileContract();
  assert.match(jawadSources().styles, /overflow-x:\s*clip/);
});

test("homepage rejects retired SnapScroll ownership and orders overview happening explore", () => {
  assert.doesNotMatch(page, /SnapScroll|ThemeFadeOut/);
  assertJawadWorldContract();
  assertJawadAnchorContract();
  const source = jawadSources().homepage;
  const positions = ["overview", "happening", "explore"].map((stage) => source.indexOf(`data-workspace-stage="${stage}"`));
  assert.equal(positions.every((position) => position >= 0), true);
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right));
});

test("primary navigation uses distinct product meanings with a first-class Search destination", () => {
  assertJawadHeaderLocaleContract();
  assert.doesNotMatch(nav, /overflow-x-auto/);
  assert.match(homepageLocale, /currentFocus:\s*"当前焦点"/);
  assert.match(homepageLocale, /currentFocus:\s*"Current Focus"/);
  assert.match(homepageLocale, /researchSubjects:\s*"研究对象"/);
  assert.match(homepageLocale, /researchSubjects:\s*"Research Subjects"/);
  assert.match(homepageLocale, /researchEvidence:\s*"研究证据"/);
  assert.match(homepageLocale, /researchEvidence:\s*"Research Evidence"/);
  assert.match(homepageLocale, /search:\s*"搜索"/);
  assert.match(homepageLocale, /search:\s*"Search"/);
  assert.match(homepageContract, /HOME_PRIMARY_SECTION_CONTRACT/);
  assert.match(nav, /links\.map[\s\S]*href=\{link\.href\}[\s\S]*\{link\.label\}/);
  assert.match(nav, /\bmin-h-11\b/);
  assert.match(nav, /focus-visible:/);
});

test("ranking uses real stock detail links instead of row click navigation", () => {
  assert.doesNotMatch(ranking, /useRouter/);
  assert.doesNotMatch(ranking, /router\.push/);
  assert.doesNotMatch(ranking, /<TableRow[\s\S]*?onClick=/);
  assert.match(ranking, /ResearchSubjectLink/);
  assert.match(ranking, /code=\{item\.code\}[\s\S]*theme=\{theme\}[\s\S]*date=\{date\}/);
  assert.match(ranking, /focus-visible:/);
});

test("canonical focus action and retained mobile overlays remain reachable within safe areas", () => {
  assert.match(
    candidates,
    /<Link[\s\S]*?href=\{featured\.href\}[\s\S]*?\bmin-h-11\b[\s\S]*?focus-visible:/,
  );
  assert.match(candidates, /\[primaryActionAttribute\]:\s*""/);
  assert.match(controls, /safe-area-inset-bottom/);
  assert.match(controls, /max-w-\[calc\(100vw-2rem\)\]/);
  assert.match(controls, /\bmin-h-11\b/);
  assert.match(clock, /safe-area-inset-top/);
  assert.match(clock, /hidden[^"\r\n]*sm:inline/);
});

test("mobile Jawad world exposes overview before happening and explore", () => {
  assertJawadWorldContract();
  assertJawadMobileContract();
  const source = jawadSources().homepage;
  const positions = ["overview", "happening", "explore"].map((stage) => source.indexOf(`data-workspace-stage="${stage}"`));
  assert.equal(positions.every((position) => position >= 0), true);
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right));
});

test("reduced motion hook is SSR-safe and cleans up media-query subscriptions", () => {
  assert.match(reducedMotionHook, /useSyncExternalStore/);
  assert.match(reducedMotionHook, /["']\(prefers-reduced-motion: reduce\)["']/);
  assert.match(reducedMotionHook, /matchMedia\(REDUCED_MOTION_QUERY\)/);
  assert.match(reducedMotionHook, /addEventListener\(["']change["']/);
  assert.match(reducedMotionHook, /removeEventListener\(["']change["']/);
  assert.match(reducedMotionHook, /getServerSnapshot/);
  assert.match(reducedMotionHook, /return true/);
});

test("Theme Explorer and Opportunity Discovery preserve reduced-motion final states", () => {
  assertJawadFocusEvidenceContract();
  assertJawadReducedMotionContract();
  assert.match(jawadSources().scene, /frameloop=\{resolveJawadSceneFrameloop\(reducedMotion, visibilityState\)\}/);
});

test("snap and fade effects do not register scroll work when motion is reduced", () => {
  assert.match(snapScroll, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(snapScroll, /useEffect\(\(\) => \{\s*if \(reducedMotion\) return;/);
  assert.match(snapScroll, /\}, \[reducedMotion\]\)/);
  assert.match(themeFadeOut, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(themeFadeOut, /useEffect\(\(\) => \{\s*if \(reducedMotion\)/);
  assert.match(themeFadeOut, /opacity:\s*reducedMotion \? 1/);
  assert.match(themeFadeOut, /transform:\s*reducedMotion \? ["']none["']/);
  assert.doesNotMatch(themeFadeOut, /\bh-screen\b/);
  assert.match(themeFadeOut, /min-h-\[100dvh\]/);
});

test("reveal content is immediate and observer-free when motion is reduced", () => {
  assert.match(revealSection, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(revealSection, /useEffect\(\(\) => \{\s*if \(reducedMotion\)/);
  assert.match(revealSection, /opacity:\s*reducedMotion \? 1/);
  assert.match(revealSection, /transform:\s*reducedMotion \? ["']none["']/);
  assert.match(revealSection, /transition:\s*reducedMotion\s*\?\s*["']none["']/);
  assert.match(revealSection, /new IntersectionObserver/);
});

test("cursor and live clock avoid listeners, RAF, interval, and animated DOM", () => {
  assert.match(customCursor, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(customCursor, /if \(reducedMotion/);
  assert.match(customCursor, /requestAnimationFrame/);
  assert.match(customCursor, /if \(reducedMotion \|\| !isPointerFine\) return null/);
  assert.match(clock, /const reducedMotion = useReducedMotion\(\)/);
  assert.match(clock, /useEffect\(\(\) => \{\s*if \(reducedMotion\) return;/);
  assert.match(clock, /if \(reducedMotion \|\| !now\) return null/);
  assert.match(clock, /animate-ping/);
});

test("no-preference path retains unrelated visual systems without restoring Hero ownership", () => {
  assert.equal(retiredHeroExists, false);
  assert.match(focusVisual, /data-research-focus-visualization/);
  assert.doesNotMatch(`${homepage}\n${focusVisual}`, /<Canvas\b|AINode|Connections|CameraRig|EffectComposer|RESEARCH_NETWORK_NODES/);
  assert.match(snapScroll, /addEventListener\(["']scroll["']/);
  assert.match(themeFadeOut, /addEventListener\(["']scroll["']/);
  assert.match(revealSection, /new IntersectionObserver/);
  assert.match(customCursor, /requestAnimationFrame/);
  assert.match(clock, /setInterval/);
});
