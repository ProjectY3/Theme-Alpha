import assert from "node:assert/strict";

export const ZH_NON_ZERO_SLOT_CONTRACTS = Object.freeze({
  strengthening: Object.freeze({
    risks: "若短窗口转弱并失去当前区间位置，现有观察需要重新评估。",
    validation: "下一条可用记录重点观察短窗口表现是否延续，并核对区间位置是否保持。",
  }),
  weakening: Object.freeze({
    risks: "若短窗口继续转弱，当前区间位置可能需要重新评估。",
    validation: "下一条可用记录重点观察短窗口表现是否延续，并核对区间位置是否保持。",
  }),
  steady: Object.freeze({
    risks: "若短窗口转弱并失去当前区间位置，现有观察需要重新评估。",
    validation: "下一条可用记录重点观察短窗口表现是否延续，并核对区间位置是否保持。",
  }),
});

export function assertZhNonZeroSlots(actual, branch) {
  const expected = ZH_NON_ZERO_SLOT_CONTRACTS[branch];
  assert.ok(expected, `unknown ZH non-zero branch: ${branch}`);
  assert.deepEqual(actual, expected, `ZH ${branch} slots 5/6 must match the exact branch contract`);
  assert.doesNotMatch(`${actual.risks}\n${actual.validation}`, /\b(?:if|short-window|range|record|reassessment|check)\b/i);
}

const MOBILE_QUERY = "@media (max-width: 47.99rem)";
const RAIL_SAFE_PADDING = /padding:\s*calc\(5\.25rem \+ env\(safe-area-inset-top\)\) 0 calc\(6\.75rem \+ env\(safe-area-inset-bottom\)\)/;
const FOCUS_STAGE_TOKEN = /\.focusStage(?![-_a-zA-Z0-9])/;
const PADDING_OVERRIDE = /(?:^|[;\s])(?:padding|padding-top|padding-bottom|padding-block|padding-block-start|padding-block-end)\s*:/im;

function findClosingBrace(styles, openingBrace) {
  let depth = 1;
  for (let index = openingBrace + 1; index < styles.length; index += 1) {
    if (styles[index] === "{") depth += 1;
    if (styles[index] === "}") depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
}

function collectRules(styles, offset = 0, mediaQueries = []) {
  const rules = [];
  let cursor = 0;
  while (cursor < styles.length) {
    const openingBrace = styles.indexOf("{", cursor);
    if (openingBrace === -1) break;
    const closingBrace = findClosingBrace(styles, openingBrace);
    if (closingBrace === -1) break;
    const prelude = styles.slice(cursor, openingBrace).trim();
    const body = styles.slice(openingBrace + 1, closingBrace);
    const index = offset + cursor;
    if (/^@media\b/i.test(prelude)) {
      rules.push(...collectRules(body, offset + openingBrace + 1, [...mediaQueries, prelude]));
    } else if (prelude && !prelude.startsWith("@")) {
      rules.push({ selector: prelude, body, index, mediaQueries });
    }
    cursor = closingBrace + 1;
  }
  return rules;
}

function excludesMobile(mediaQuery) {
  const widths = [...mediaQuery.matchAll(/min-width\s*:\s*([0-9.]+)\s*(rem|px)/gi)];
  return widths.some(([, rawValue, unit]) => {
    const value = Number(rawValue);
    return unit.toLowerCase() === "rem" ? value >= 48 : value >= 768;
  });
}

function isMobileApplicable(mediaQueries) {
  return !mediaQueries.some(excludesMobile);
}

export function assertMobileFocusPaddingOwnership(styles) {
  const mobileStart = styles.indexOf(MOBILE_QUERY);
  assert.notEqual(mobileStart, -1, "mobile CSS query must exist");
  const rules = collectRules(styles);
  const owner = rules.find(({ selector, body, mediaQueries }) => (
    selector === ".focusStage"
    && mediaQueries.includes(MOBILE_QUERY)
    && RAIL_SAFE_PADDING.test(body)
  ));
  assert.ok(owner, "mobile CSS must own the exact Rail-safe focus-stage padding shorthand");

  const laterOverride = rules.find(({ selector, body, index, mediaQueries }) => (
    index > owner.index
    && FOCUS_STAGE_TOKEN.test(selector)
    && isMobileApplicable(mediaQueries)
    && PADDING_OVERRIDE.test(body)
  ));
  assert.equal(
    laterOverride,
    undefined,
    `later equal-or-higher-priority focus-stage padding override is forbidden: ${laterOverride?.selector ?? "unknown"}`,
  );
  return true;
}
