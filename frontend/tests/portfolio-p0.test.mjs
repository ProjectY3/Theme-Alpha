import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const component = await readFile(
  path.join(frontendRoot, "src", "components", "sections", "assistant-section.tsx"),
  "utf8",
);
const hero = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "hero-3d.tsx"),
  "utf8",
);
const aiNode = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "ai-node.tsx"),
  "utf8",
);
const page = await readFile(path.join(frontendRoot, "src", "app", "page.tsx"), "utf8");
const homepage = await readFile(path.join(frontendRoot, "src", "components", "research-dashboard", "homepage-v2.tsx"), "utf8");
const homepageContract = await readFile(path.join(frontendRoot, "src", "lib", "research-dashboard", "homepage.ts"), "utf8");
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
const starfield = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "starfield-background.tsx"),
  "utf8",
);
const network = await readFile(
  path.join(frontendRoot, "src", "components", "scene-3d", "research-network.ts"),
  "utf8",
);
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

function extractFunctionBlock(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `missing ${signature}`);
  const bodyMatch = source.slice(start + signature.length).match(/\)\s*(?::[^\{]+)?\{/);
  const bodyStart = bodyMatch?.index === undefined
    ? -1
    : start + signature.length + bodyMatch.index + bodyMatch[0].length - 1;
  assert.notEqual(bodyStart, -1, `missing ${signature} body`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  assert.fail(`unbalanced ${signature} body`);
}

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

test("homepage presents one clear AI Research System heading", () => {
  assert.equal((`${layout}\n${page}`.match(/<h1\b/g) ?? []).length, 0);
  for (const signature of ["function DesktopHeroNarrative", "function MobileHeroNarrative"]) {
    const presentation = extractFunctionBlock(hero, signature);
    assert.equal((presentation.match(/<h1\b/g) ?? []).length, 1);
    assert.match(presentation, /<h1[^>]*>\s*AI Research System\s*<\/h1>/);
  }
  assert.doesNotMatch(hero, /<h1[^>]*>\s*AI Research Workflow System\s*<\/h1>/);
  assert.match(hero, /isDesktop\s*\?[\s\S]*<DesktopHeroNarrative[\s\S]*:[\s\S]*<MobileHeroNarrative/);
  assert.match(hero, /把多源市场数据转化为可验证、可追溯的研究结论。/);
});

test("root layout mounts navigation, skip link, and the only main landmark", () => {
  const homepageSource = `${layout}\n${page}\n${hero}`;
  assert.match(layout, /import \{ Nav \} from "@\/components\/nav"/);
  assert.match(layout, /href="#main-content"/);
  assert.match(layout, /<Nav\s*\/>/);
  assert.equal((homepageSource.match(/<main\b/g) ?? []).length, 1);
  assert.match(layout, /<main id="main-content">/);
});

test("hero shows the approved workflow in order and one evidence link", () => {
  assert.deepEqual(
    [...network.matchAll(/stage:\s*"([^"]+)"[\s\S]*?label:\s*"([^"]+)"/g)].map((match) => match.slice(1)),
    [
      ["market-data", "Market Data"],
      ["decision-engine", "AI Research / Decision Engine"],
      ["evidence", "Evidence"],
      ["research-output", "Research Output"],
    ],
  );
  for (const signature of ["function DesktopHeroNarrative", "function MobileHeroNarrative"]) {
    const presentation = extractFunctionBlock(hero, signature);
    assert.match(presentation, /aria-label="Research workflow"/);
  }
  assert.ok((hero.match(/RESEARCH_NETWORK_NODES(?:\.map|\[)/g) ?? []).length >= 2);
  assert.match(hero, /import Link from "next\/link"/);
  const cta = extractFunctionBlock(hero, "function EvidenceCta");
  assert.match(cta, /<Link[\s\S]*?href=\{href\}[\s\S]*?>\s*查看研究证据\s*<\/Link>/);
  assert.doesNotMatch(cta, /91\/91/);
  assert.match(hero, /<ProofStrip aria-label=\{proof\.label\} items=\{proof\.items\}/);
  assert.doesNotMatch(hero, /91\/91 COVERAGE|5\/5 INDEX|>TRACEABLE</);
  assert.equal((hero.match(/<EvidenceCta href=\{ctaHref\}/g) ?? []).length, 2);
  assert.match(hero, /buildHeroHomeLinks/);
});

test("metadata and navigation use the approved portfolio positioning", () => {
  assert.match(layout, /title:\s*"[^"]*AI Opportunity Research System[^"]*"/);
  assert.match(layout, /description:\s*"[^"]*实验性 AI 研究系统[^"]*"/);
  assert.doesNotMatch(layout, /选股系统/);
  for (const label of ["Research System", "Research Evidence", "Methodology"]) assert.match(homepageContract, new RegExp(label));
  assert.match(nav, /buildHeaderHomeLinks/);
});

test("hero retires stale copy while preserving the existing 3D system", () => {
  assert.doesNotMatch(hero, /AI Advisor/i);
  assert.doesNotMatch(hero, /MOCK FEED/i);
  for (const preserved of ["Canvas", "AINode", "Connections", "CameraRig", "EffectComposer"]) {
    assert.match(hero, new RegExp(`<${preserved}\\b`));
  }
  assert.match(hero, /RESEARCH_NETWORK_NODES\.map/);
  assert.doesNotMatch(hero, /<ThemeGalaxy\b/);
  assert.match(page, /<ResearchSystemClient/);
  for (const section of ["MarketDailyContext", "ResearchEngineState", "ResearchConditionsSection", "ResearchOutputsSection", "SystemProofSection"]) assert.match(homepage, new RegExp(`<${section}\\b`));
  assert.doesNotMatch(page, /SnapScroll|ReportSection|AssistantSection|SignalsSection/);
});

test("homepage and hero use full container width without viewport compensation", () => {
  for (const source of [page, hero]) {
    assert.doesNotMatch(source, /\bw-screen\b/);
    assert.doesNotMatch(source, /\bleft-1\/2\b/);
    assert.doesNotMatch(source, /\b-translate-x-1\/2\b/);
  }
  assert.match(homepage, /min-h-screen bg-white/);
  assert.match(hero, /className="[^"]*min-h-\[720px\][^"]*\bw-full\b[^\"]*md:min-h-\[800px\]/);
});

test("homepage rejects fullscreen SnapScroll ownership and Hero viewport monopolization", () => {
  assert.doesNotMatch(page, /SnapScroll|ThemeFadeOut/);
  assert.doesNotMatch(hero, /\bh-screen\b/);
  assert.doesNotMatch(hero, /min-h-\[100dvh\]/);
  assert.match(homepage, /Research date/);
  assert.match(homepage, /Evidence coverage/);
});

test("primary navigation contracts instead of hiding horizontal overflow", () => {
  assert.doesNotMatch(nav, /overflow-x-auto/);
  assert.match(homepageContract, /Research System/);
  assert.match(homepageContract, /Research Evidence/);
  assert.match(homepageContract, /Methodology/);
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

test("hero keyboard path and mobile overlays remain reachable within safe areas", () => {
  assert.match(
    hero,
    /function EvidenceCta[\s\S]*?<Link[\s\S]*?href=\{href\}[\s\S]*?\bmin-h-11\b[\s\S]*?focus-visible:/,
  );
  assert.match(hero, /safe-area-inset-top/);
  assert.match(hero, /safe-area-inset-bottom/);
  assert.match(controls, /safe-area-inset-bottom/);
  assert.match(controls, /max-w-\[calc\(100vw-2rem\)\]/);
  assert.match(controls, /\bmin-h-11\b/);
  assert.match(clock, /safe-area-inset-top/);
  assert.match(clock, /hidden[^"\r\n]*sm:inline/);
});

test("mobile canvas keeps the scene while suppressing labels that collide with hero copy", () => {
  assert.match(aiNode, /useThree\(\(state\) => state\.size\.width < 768\)/);
  assert.match(aiNode, /\{!isNarrowViewport && \(\s*<Billboard/);
  assert.match(aiNode, /<Text\b/);
  assert.match(hero, /<Canvas\b/);
  assert.match(hero, /RESEARCH_NETWORK_NODES\.map/);
  assert.doesNotMatch(hero, /<ThemeGalaxy\b/);
  assert.doesNotMatch(hero, /isNarrowViewport\s*\?\s*reducedMotion/);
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

test("hero and global starfield skip WebGL while preserving hero copy", () => {
  assert.match(hero, /useReducedMotion\(\)/);
  assert.match(hero, /!reducedMotion\s*\?\s*\(/);
  assert.match(starfield, /useReducedMotion\(\)/);
  assert.match(starfield, /if \(reducedMotion\)/);
  assert.match(starfield, /radial-gradient/);
  for (const source of [hero, starfield]) {
    assert.match(source, /<Canvas\b/);
  }
  assert.match(hero, /<h1[^>]*>\s*AI Research System\s*<\/h1>/);
  assert.match(hero, /buildHomeSectionHref\(\{ theme, date, section: "evidence-overview" \}\)/);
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

test("no-preference path retains all existing visual systems", () => {
  for (const preserved of ["Canvas", "AINode", "Connections", "CameraRig", "EffectComposer"]) {
    assert.match(hero, new RegExp(`<${preserved}\\b`));
  }
  assert.match(hero, /RESEARCH_NETWORK_NODES\.map/);
  assert.match(snapScroll, /addEventListener\(["']scroll["']/);
  assert.match(themeFadeOut, /addEventListener\(["']scroll["']/);
  assert.match(revealSection, /new IntersectionObserver/);
  assert.match(customCursor, /requestAnimationFrame/);
  assert.match(clock, /setInterval/);
});
