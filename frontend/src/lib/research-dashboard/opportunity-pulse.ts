import type { HomepageLocale } from "./homepage-locale";
import { researchSubjectHref } from "./home-presentation";
import type { EvidenceRequest } from "../research-evidence/client";
import type { EvidenceResponse } from "../research-evidence/contract";

export type OpportunityPulseSeed = Readonly<{
  code: string;
  name: string;
}>;

export type OpportunityPulseEvidence = Readonly<{
  code: string;
  name: string;
  theme: string;
  priceDate: string;
  changePct: number;
}>;

export type OpportunityPulseItem = Readonly<{
  code: string;
  name: string;
  themeLabel: string;
  changePct: number;
  href: string;
}>;

export type OpportunityPulseRequest = Readonly<{
  theme: string;
  researchDate: string;
  locale: HomepageLocale;
  seeds: readonly OpportunityPulseSeed[];
}>;

export type OpportunityPulseLoadResult = Readonly<
  | { kind: "settled"; items: OpportunityPulseItem[] }
  | { kind: "error"; items: [] }
>;

export type OpportunityPulseFetchEvidence = (
  request: EvidenceRequest,
) => Promise<EvidenceResponse>;

export function selectOpportunityPulseSeeds(
  items: readonly Readonly<{ code?: string | null; name?: string | null }>[],
): OpportunityPulseSeed[] {
  const selected: OpportunityPulseSeed[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const code = item.code?.trim() ?? "";
    const name = item.name?.trim() ?? "";
    if (!/^\d{6}$/.test(code) || !name || seen.has(code)) continue;
    seen.add(code);
    selected.push({ code, name });
    if (selected.length === 5) break;
  }

  return selected;
}

export function projectOpportunityPulseItem(
  seed: OpportunityPulseSeed,
  evidence: OpportunityPulseEvidence,
  context: Readonly<{ theme: string; researchDate: string; locale: HomepageLocale }>,
): OpportunityPulseItem | null {
  if (
    seed.code !== evidence.code
    || evidence.theme !== context.theme
    || evidence.priceDate !== context.researchDate
    || !Number.isFinite(evidence.changePct)
  ) {
    return null;
  }

  return {
    code: seed.code,
    name: seed.name,
    themeLabel: evidence.theme,
    changePct: evidence.changePct,
    href: researchSubjectHref({
      code: seed.code,
      theme: context.theme,
      date: context.researchDate,
      lang: context.locale,
    }),
  };
}

export function buildOpportunityPulseRequestIdentity(
  request: OpportunityPulseRequest,
): string {
  return JSON.stringify([
    request.theme,
    request.researchDate,
    request.locale,
    request.seeds.slice(0, 5).map((seed) => [seed.code, seed.name]),
  ]);
}

export function parseOpportunityPulseRequestIdentity(
  identity: string,
): OpportunityPulseRequest {
  const [theme, researchDate, locale, seeds] = JSON.parse(identity) as [
    string,
    string,
    HomepageLocale,
    [string, string][],
  ];
  return {
    theme,
    researchDate,
    locale,
    seeds: seeds.map(([code, name]) => ({ code, name })),
  };
}

export async function loadOpportunityPulseItems(
  request: OpportunityPulseRequest,
  signal: AbortSignal,
  fetchEvidence: OpportunityPulseFetchEvidence,
): Promise<OpportunityPulseItem[]> {
  return (await loadOpportunityPulseResult(request, signal, fetchEvidence)).items;
}

export async function loadOpportunityPulseResult(
  request: OpportunityPulseRequest,
  signal: AbortSignal,
  fetchEvidence: OpportunityPulseFetchEvidence,
): Promise<OpportunityPulseLoadResult> {
  if (signal.aborted) return { kind: "settled", items: [] };
  const seeds = request.seeds.slice(0, 5);
  const results = await Promise.allSettled(
    seeds.map((seed) => Promise.resolve().then(() => fetchEvidence({
      theme: request.theme,
      date: request.researchDate,
      code: seed.code,
      signal,
    }))),
  );

  if (
    results.length > 0
    && results.every((result) => result.status === "rejected")
  ) {
    return { kind: "error", items: [] };
  }

  const items = results.flatMap((result, index) => {
    if (result.status !== "fulfilled" || result.value.state !== "data") return [];
    const workspace = result.value.data;
    const seed = seeds[index];
    const price = workspace.selected_company.price;
    if (!seed || !price || workspace.research_date !== request.researchDate) return [];
    const projected = projectOpportunityPulseItem(
      seed,
      {
        code: workspace.selected_company.subject.code,
        name: workspace.selected_company.subject.name,
        theme: workspace.selected_company.subject.theme,
        priceDate: price.date,
        changePct: price.change_pct,
      },
      request,
    );
    return projected ? [projected] : [];
  });

  return {
    kind: "settled",
    items: items.length >= 3 ? items : [],
  };
}

export async function completeOpportunityPulseRequest(
  request: OpportunityPulseRequest,
  signal: AbortSignal,
  fetchEvidence: OpportunityPulseFetchEvidence,
  isCurrent: () => boolean,
  commit: (result: OpportunityPulseLoadResult) => void,
): Promise<void> {
  const result = await loadOpportunityPulseResult(request, signal, fetchEvidence);
  if (signal.aborted || !isCurrent()) return;
  commit(result);
}
