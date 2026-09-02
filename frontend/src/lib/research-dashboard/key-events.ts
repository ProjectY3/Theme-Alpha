import type {
  EvidenceWorkspace,
  TimelineFact,
  TimelineItem,
} from "../research-evidence/contract";

export type KeyEventKind =
  | "PRICE_RULE"
  | "SCORE_CHANGE"
  | "THEME_CHANGE"
  | "PERSISTED_RULE_EVENT";

export interface KeyEventView {
  id: string;
  date: string;
  kind: KeyEventKind;
  title: string;
  facts: TimelineFact[];
  sourceRefs: string[];
  criterionRef: string;
}

const PRICE_RULE_IDS = ["SINGLE_DAY_DRAWDOWN", "THREE_DAY_DRAWDOWN"] as const;
const SCORE_FIELDS = ["final_score", "rating"] as const;
const THEME_FIELDS = ["theme_index", "theme_strength"] as const;

function cloneFacts(facts: TimelineFact[]) {
  return facts.map((fact) => ({ ...fact }));
}

function mergeRefs(before: string[], after: string[]) {
  return [...new Set([...before, ...after])];
}

function factsByLabel(record: TimelineItem) {
  const result = new Map<string, TimelineFact>();
  for (const fact of record.facts) {
    if (result.has(fact.label)) return null;
    result.set(fact.label, fact);
  }
  return result;
}

function changedRecord(
  kind: "SCORE_CHANGE" | "THEME_CHANGE",
  current: TimelineItem,
  previous: TimelineItem,
  labels: readonly string[],
): KeyEventView | null {
  const currentFacts = factsByLabel(current);
  const previousFacts = factsByLabel(previous);
  if (!currentFacts || !previousFacts) return null;
  const facts: TimelineFact[] = [];
  for (const label of labels) {
    const before = previousFacts.get(label);
    const after = currentFacts.get(label);
    if (!before || !after || Object.is(before.value, after.value)) continue;
    facts.push(
      { label: `before_${label}`, value: before.value, unit: before.unit },
      { label: `after_${label}`, value: after.value, unit: after.unit },
    );
  }
  if (!facts.length) return null;
  return {
    id: `key-${kind.toLowerCase()}-${current.id}`,
    date: current.date,
    kind,
    title: kind === "SCORE_CHANGE" ? "Persisted score changed" : "Persisted theme context changed",
    facts,
    sourceRefs: mergeRefs(previous.source_refs, current.source_refs),
    criterionRef: `${previous.id}->${current.id}`,
  };
}

function adjacentChanges(
  timeline: TimelineItem[],
  type: "SCORE" | "THEME",
  kind: "SCORE_CHANGE" | "THEME_CHANGE",
  labels: readonly string[],
) {
  const records = timeline.filter((record) => record.type === type);
  for (const [index, current] of records.entries()) {
    const previous = records[index + 1];
    if (!previous) break;
    const event = changedRecord(kind, current, previous, labels);
    if (event) return [event];
  }
  return [];
}

function persistedEvents(workspace: EvidenceWorkspace): KeyEventView[] {
  const timelineById = new Map(
    workspace.selected_company.timeline
      .filter((record) => record.type === "RULE_EVENT")
      .map((record) => [record.id, record] as const),
  );
  return workspace.selected_company.rule_events.flatMap((event) => {
    const timeline = timelineById.get(`event-${event.id}`);
    if (!timeline) return [];
    return [{
      id: timeline.id,
      date: event.date,
      kind: "PERSISTED_RULE_EVENT" as const,
      title: timeline.title,
      facts: cloneFacts(timeline.facts),
      sourceRefs: [...event.source_refs],
      criterionRef: event.id,
    }];
  });
}

function priceEvents(workspace: EvidenceWorkspace): KeyEventView[] {
  const price = workspace.selected_company.timeline.find(
    (record) => record.type === "PRICE" && record.date === workspace.research_date,
  );
  if (!price) return [];

  const ruleEvents = PRICE_RULE_IDS.flatMap((id) => {
    const rule = workspace.selected_company.rule_evaluations.find((candidate) => candidate.id === id);
    if (rule?.result !== "TRIGGERED") return [];
    return [{
      id: `key-price-${price.id}-${id.toLowerCase()}`,
      date: price.date,
      kind: "PRICE_RULE" as const,
      title: `${rule.label} triggered`,
      facts: cloneFacts(price.facts),
      sourceRefs: [...price.source_refs],
      criterionRef: id,
    }];
  });

  const persistedIds = new Set(workspace.selected_company.rule_events.map((event) => event.id));
  const referencedEvents = workspace.selected_company.timeline.flatMap((record) => {
    if (record.type !== "RULE_EVENT" || !record.id.startsWith("event-")) return [];
    const eventId = record.id.slice("event-".length);
    if (!persistedIds.has(eventId)) return [];
    const explicitlyReferencesPrice = record.facts.some(
      (fact) => fact.label === "related_timeline_id" && fact.value === price.id,
    );
    if (!explicitlyReferencesPrice) return [];
    return [{
      id: `key-price-${price.id}-${eventId}`,
      date: price.date,
      kind: "PRICE_RULE" as const,
      title: "Persisted event references exact-date price",
      facts: cloneFacts(price.facts),
      sourceRefs: [...price.source_refs],
      criterionRef: eventId,
    }];
  });
  return [...ruleEvents, ...referencedEvents].slice(0, 1);
}

export function projectKeyEvents(workspace: EvidenceWorkspace): KeyEventView[] {
  const timeline = workspace.selected_company.timeline;
  return [
    ...persistedEvents(workspace),
    ...priceEvents(workspace),
    ...adjacentChanges(timeline, "SCORE", "SCORE_CHANGE", SCORE_FIELDS),
    ...adjacentChanges(timeline, "THEME", "THEME_CHANGE", THEME_FIELDS),
  ];
}
