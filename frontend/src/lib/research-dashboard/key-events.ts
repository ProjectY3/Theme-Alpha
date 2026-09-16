import type { EvidenceWorkspace, TimelineFact, TimelineItem } from "../research-evidence/contract";

export type KeyEventKind = "PRICE_RULE" | "SCORE_CHANGE" | "THEME_CHANGE" | "PERSISTED_RULE_EVENT";
export type KeyEventTitleKind = "priceCondition" | "scoreChange" | "themeChange" | "persistedEvent";
export interface KeyEventView {
  readonly id: string;
  readonly date: string;
  readonly kind: KeyEventKind;
  readonly titleKind: KeyEventTitleKind;
  readonly facts: readonly Readonly<TimelineFact>[];
  readonly sourceRefs: readonly string[];
  readonly criterionRef: string;
}

const MAX_EVENTS = 5;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = new Set(["PRICE", "SCORE", "THEME", "RULE_EVENT"]);
const TRANSPORT_KIND_PRIORITY: Readonly<Record<TimelineItem["type"], number>> = Object.freeze({
  RULE_EVENT: 0,
  SCORE: 1,
  PRICE: 2,
  THEME: 3,
});
const PRICE_RULES = new Set(["SINGLE_DAY_DRAWDOWN", "THREE_DAY_DRAWDOWN"]);
const SCORE_LABELS = ["final_score", "rating"] as const;
const THEME_LABEL_SETS = [
  ["theme_index", "theme_strength"],
  ["theme_index"],
  ["theme_strength"],
] as const;
const VALID_UNITS = new Set([null, "price", "percent", "volume", "amount", "score", "index"]);

function legalDate(value: unknown, asOf: string): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === value &&
    value <= asOf
  );
}

function validRefs(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (ref) => typeof ref === "string" && ref.length > 0 && ref.trim() === ref,
    ) &&
    new Set(value).size === value.length
  );
}

function same(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function cloneFacts(value: unknown): readonly Readonly<TimelineFact>[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const output: Readonly<TimelineFact>[] = [];

  for (const fact of value as TimelineFact[]) {
    if (
      !fact ||
      typeof fact.label !== "string" ||
      !fact.label ||
      seen.has(fact.label) ||
      !VALID_UNITS.has(fact.unit) ||
      (typeof fact.value === "number" && !Number.isFinite(fact.value)) ||
      (fact.value !== null && typeof fact.value !== "number" && typeof fact.value !== "string")
    ) {
      return null;
    }
    seen.add(fact.label);
    output.push(Object.freeze({ label: fact.label, value: fact.value, unit: fact.unit }));
  }

  return Object.freeze(output);
}

function validTypedFacts(item: TimelineItem) {
  const facts = cloneFacts(item.facts);
  if (!facts) return false;
  const labels = new Set(facts.map((fact) => fact.label));

  if (item.type === "PRICE") {
    const units: Record<string, string> = {
      open: "price",
      high: "price",
      low: "price",
      close: "price",
      volume: "volume",
      amount: "amount",
      change_pct: "percent",
      turnover: "percent",
    };
    if (
      facts.some(
        (fact) =>
          !(fact.label in units) || fact.unit !== units[fact.label] || typeof fact.value !== "number",
      )
    ) {
      return false;
    }
    return labels.has("change_pct");
  }

  if (item.type === "SCORE") {
    if (labels.size !== 2 || !labels.has("final_score") || !labels.has("rating")) return false;
    const score = facts.find((fact) => fact.label === "final_score");
    const rating = facts.find((fact) => fact.label === "rating");
    return (
      typeof score?.value === "number" &&
      score.unit === "score" &&
      typeof rating?.value === "string" &&
      ["AAA", "AA", "A", "B", "C"].includes(rating.value) &&
      rating.unit === null
    );
  }

  if (item.type === "THEME") {
    return (
      facts.length >= 1 &&
      facts.length <= 2 &&
      facts.every(
        (fact) =>
          (fact.label === "theme_index" && typeof fact.value === "number" && fact.unit === "index") ||
          (fact.label === "theme_strength" && typeof fact.value === "number" && fact.unit === "score"),
      )
    );
  }

  return true;
}

function validBase(item: TimelineItem, asOf: string) {
  return (
    Boolean(item.id) &&
    legalDate(item.date, asOf) &&
    KINDS.has(item.type) &&
    typeof item.title === "string" &&
    item.title.length > 0 &&
    validRefs(item.source_refs) &&
    validTypedFacts(item)
  );
}

function validTimelineTransportOrder(workspace: EvidenceWorkspace) {
  const seenIds = new Set<string>();
  let previous: TimelineItem | null = null;
  for (const item of workspace.selected_company.timeline) {
    if (seenIds.has(item.id) || !validBase(item, workspace.research_date)) return false;
    seenIds.add(item.id);
    if (previous) {
      if (item.date > previous.date) return false;
      if (item.date === previous.date) {
        const previousPriority = TRANSPORT_KIND_PRIORITY[previous.type];
        const currentPriority = TRANSPORT_KIND_PRIORITY[item.type];
        if (
          currentPriority < previousPriority ||
          (currentPriority === previousPriority && item.id <= previous.id)
        ) {
          return false;
        }
      }
    }
    previous = item;
  }
  return true;
}

function typedRecords(
  workspace: EvidenceWorkspace,
  type: TimelineItem["type"],
  allowSameDate = false,
): readonly TimelineItem[] | null {
  const list = workspace.selected_company.timeline.filter((item) => item.type === type);
  const ids = new Set<string>();
  for (const item of list) {
    if (ids.has(item.id) || !validBase(item, workspace.research_date)) return null;
    ids.add(item.id);
  }
  if (allowSameDate) {
    let previous: TimelineItem | null = null;
    for (const item of list) {
      if (
        previous &&
        (item.date > previous.date || (item.date === previous.date && item.id <= previous.id))
      ) {
        return null;
      }
      previous = item;
    }
    return list;
  }
  let priorDate = "9999-99-99";
  for (const item of list) {
    if (item.date >= priorDate) return null;
    priorDate = item.date;
  }
  return list;
}

function event(
  kind: KeyEventKind,
  titleKind: KeyEventTitleKind,
  id: string,
  date: string,
  facts: readonly Readonly<TimelineFact>[],
  sourceRefs: readonly string[],
  criterionRef: string,
): KeyEventView {
  return Object.freeze({
    id,
    date,
    kind,
    titleKind,
    facts: Object.freeze([...facts]),
    sourceRefs: Object.freeze([...sourceRefs]),
    criterionRef,
  });
}

function persistedEvents(workspace: EvidenceWorkspace): KeyEventView[] {
  const timeline = typedRecords(workspace, "RULE_EVENT", true);
  if (!timeline) return [];
  const eventIds = new Set<string>();
  const byId = new Map<string, (typeof workspace.selected_company.rule_events)[number]>();

  for (const item of workspace.selected_company.rule_events) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id ||
      eventIds.has(item.id) ||
      !legalDate(item.date, workspace.research_date) ||
      item.type !== "research-event" ||
      !(["INFO", "WARNING", "CRITICAL"] as const).includes(item.severity) ||
      typeof item.content !== "string" ||
      !item.content ||
      !(["FULL", "PARTIAL"] as const).includes(item.evidence_quality) ||
      !validRefs(item.source_refs)
    ) {
      return [];
    }
    eventIds.add(item.id);
    byId.set(item.id, item);
  }

  const output: KeyEventView[] = [];
  for (const record of timeline) {
    if (!record.id.startsWith("event-")) continue;
    const persisted = byId.get(record.id.slice(6));
    if (!persisted) continue;
    const facts = cloneFacts(record.facts);
    if (
      !facts ||
      facts.length !== 1 ||
      facts[0].label !== "event" ||
      facts[0].value !== persisted.content ||
      facts[0].unit !== null ||
      record.date !== persisted.date ||
      !same(record.source_refs, persisted.source_refs)
    ) {
      return [];
    }
    output.push(
      event(
        "PERSISTED_RULE_EVENT",
        "persistedEvent",
        record.id,
        record.date,
        facts,
        record.source_refs,
        persisted.id,
      ),
    );
  }
  return output;
}

function priceEvent(workspace: EvidenceWorkspace): KeyEventView[] {
  const prices = typedRecords(workspace, "PRICE");
  if (!prices) return [];
  const price = prices.find((item) => item.date === workspace.research_date);
  if (!price) return [];
  const facts = cloneFacts(price.facts);
  if (!facts) return [];
  const change = facts.find((fact) => fact.label === "change_pct");
  if (!change || typeof change.value !== "number" || !Number.isFinite(change.value)) return [];
  const rule = workspace.selected_company.rule_evaluations.find(
    (item) => PRICE_RULES.has(item.id) && item.result === "TRIGGERED",
  );
  if (
    !rule ||
    rule.evaluated_at !== workspace.research_date ||
    !validRefs(rule.source_refs) ||
    !rule.source_refs.some((sourceRef) => price.source_refs.includes(sourceRef))
  ) {
    return [];
  }
  return [
    event(
      "PRICE_RULE",
      "priceCondition",
      `key-price-${price.id}-${rule.id.toLowerCase()}`,
      price.date,
      facts,
      price.source_refs,
      rule.id,
    ),
  ];
}

function changed(
  workspace: EvidenceWorkspace,
  type: "SCORE" | "THEME",
  kind: "SCORE_CHANGE" | "THEME_CHANGE",
): KeyEventView[] {
  const list = typedRecords(workspace, type);
  if (!list || list.length < 2) return [];
  const labelSets = type === "SCORE" ? [SCORE_LABELS] : THEME_LABEL_SETS;

  for (let index = 0; index < list.length - 1; index += 1) {
    const current = list[index];
    const previous = list[index + 1];
    const now = new Map(current.facts.map((fact) => [fact.label, fact]));
    const before = new Map(previous.facts.map((fact) => [fact.label, fact]));
    const labels = labelSets.find((set) => set.every((label) => now.has(label) && before.has(label)));
    if (!labels) return [];

    const facts: Readonly<TimelineFact>[] = [];
    for (const label of labels) {
      const earlier = before.get(label)!;
      const later = now.get(label)!;
      if (!Object.is(earlier.value, later.value)) {
        facts.push(
          Object.freeze({ label: `before_${label}`, value: earlier.value, unit: earlier.unit }),
          Object.freeze({ label: `after_${label}`, value: later.value, unit: later.unit }),
        );
      }
    }
    if (!facts.length) continue;

    const sourceRefs = [
      ...previous.source_refs,
      ...current.source_refs.filter((ref) => !previous.source_refs.includes(ref)),
    ];
    return [
      event(
        kind,
        kind === "SCORE_CHANGE" ? "scoreChange" : "themeChange",
        `key-${kind.toLowerCase()}-${current.id}`,
        current.date,
        facts,
        sourceRefs,
        `${previous.id}->${current.id}`,
      ),
    ];
  }
  return [];
}

export function projectKeyEvents(workspace: EvidenceWorkspace): readonly KeyEventView[] {
  if (!validTimelineTransportOrder(workspace)) return Object.freeze([]);
  const all = [
    ...persistedEvents(workspace),
    ...priceEvent(workspace),
    ...changed(workspace, "THEME", "THEME_CHANGE"),
  ];
  const seen = new Set<string>();
  const sourceType: Readonly<Record<KeyEventKind, TimelineItem["type"]>> = Object.freeze({
    PERSISTED_RULE_EVENT: "RULE_EVENT",
    SCORE_CHANGE: "SCORE",
    PRICE_RULE: "PRICE",
    THEME_CHANGE: "THEME",
  });
  const ordered: KeyEventView[] = [];
  for (const record of workspace.selected_company.timeline) {
    const projected = all.find((item) =>
      !seen.has(item.id) &&
      record.type === sourceType[item.kind] &&
      record.date === item.date &&
      (item.kind !== "PERSISTED_RULE_EVENT" || record.id === item.id),
    );
    if (!projected) continue;
    seen.add(projected.id);
    ordered.push(projected);
    if (ordered.length === MAX_EVENTS) break;
  }
  return Object.freeze(ordered);
}

const TITLE = {
  en: {
    persistedEvent: "Research event",
    priceCondition: "Exact price condition",
    scoreChange: "Recorded score change",
    themeChange: "Theme change",
  },
  zh: {
    persistedEvent: "研究事件",
    priceCondition: "精确价格条件",
    scoreChange: "已记录评分变化",
    themeChange: "主题变化",
  },
} as const;

export function projectKeyEventsPresentation(
  workspace: EvidenceWorkspace,
  locale: "en" | "zh" = "en",
) {
  return projectKeyEvents(workspace).map((item) =>
    Object.freeze({ ...item, title: TITLE[locale][item.titleKind] }),
  );
}

export function projectHistoricalTimelinePresentation(
  workspace: EvidenceWorkspace,
  records: readonly TimelineItem[],
  inspectionDate: string,
  locale: "en" | "zh" = "en",
) {
  if (
    records.length === 0 ||
    !legalDate(inspectionDate, workspace.research_date) ||
    records.some((record) => record.date !== inspectionDate) ||
    !validTimelineTransportOrder({
    ...workspace,
    selected_company: { ...workspace.selected_company, timeline: [...records] },
    })
  ) return Object.freeze([]);
  const persisted = new Map(persistedEvents(workspace).map((item) => [item.id, item]));
  const output: Readonly<{ id: string; date: string; title: string }>[] = [];
  for (const record of records) {
    if (record.type !== "RULE_EVENT") return Object.freeze([]);
    const match = persisted.get(record.id);
    const facts = cloneFacts(record.facts);
    if (
      !match ||
      !facts ||
      match.date !== record.date ||
      !same(match.sourceRefs, record.source_refs) ||
      JSON.stringify(match.facts) !== JSON.stringify(facts)
    ) return Object.freeze([]);
    output.push(Object.freeze({ id: match.id, date: match.date, title: TITLE[locale].persistedEvent }));
  }
  return Object.freeze(output.slice(0, MAX_EVENTS));
}
