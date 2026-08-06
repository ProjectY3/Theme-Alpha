import {
  buildDailyResearchWatchlist,
  type AdvisorCandidate,
  type AdvisorMainline,
  type AdvisorReport,
  type Signal,
} from "./api";

export const EVIDENCE_CHAIN_FOOTER =
  "Evidence is matched by persisted identifiers and report date. Association is shown; causality is not inferred.";

export type EvidenceUnavailable = "Unavailable";
export type EvidenceObservation =
  | "Research opportunity observation"
  | "Risk observation"
  | "Risk condition observation";

export interface EvidenceChainCandidate {
  company: string | EvidenceUnavailable;
  code: string | EvidenceUnavailable;
  themes: string[] | EvidenceUnavailable;
  researchState: "ready" | "confirm";
  rank: number;
}

export interface EvidenceMainlineContext {
  label: string;
  strength: number | EvidenceUnavailable;
  rankChange: number | EvidenceUnavailable;
  confidence: "high" | "normal" | "low" | EvidenceUnavailable;
}

export interface EvidenceMarketContext {
  date: string;
  status: string;
}

export interface EvidenceSupportingContext {
  mainlines: EvidenceMainlineContext[] | EvidenceUnavailable;
  rankingScore: string | EvidenceUnavailable;
  market: EvidenceMarketContext | EvidenceUnavailable;
}

export interface EvidenceChain {
  candidate: EvidenceChainCandidate;
  evidenceObservations: Array<EvidenceObservation | EvidenceUnavailable>;
  supportingContext: EvidenceSupportingContext;
  interpretation:
    | "Current evidence meets the priority research screening criteria."
    | "Additional evidence confirmation is required.";
  riskAndInvalidation: string[] | EvidenceUnavailable;
  footer: typeof EVIDENCE_CHAIN_FOOTER;
}

export interface EvidenceMarketPoint {
  date?: string | null;
  status?: string | null;
}

export interface EvidenceMarketInput extends EvidenceMarketPoint {
  history?: EvidenceMarketPoint[] | null;
}

const OBSERVATION_BY_SIGNAL_TYPE: Partial<Record<Signal["signal_type"], EvidenceObservation>> = {
  buy: "Research opportunity observation",
  sell: "Risk observation",
  risk: "Risk condition observation",
};

const PROHIBITED_TERMS = [
  "\u4e70\u5165",
  "\u5356\u51fa",
  "\u6b62\u635f",
  "\u4ed3\u4f4d",
  "\u76ee\u6807\u4ef7",
  "\u4ea4\u6613\u4fe1\u53f7",
];

export function buildEvidenceChains(
  report: AdvisorReport | null,
  signals: Signal[] = [],
  market: EvidenceMarketInput | null = null,
): EvidenceChain[] {
  if (!report) return [];

  const watchlist = buildDailyResearchWatchlist(report);
  const rawSelectedCandidates = [
    ...(report.intraday?.ready ?? []),
    ...(report.intraday?.confirm ?? []),
  ].slice(0, watchlist.length);

  return watchlist.map((candidate, index) => {
    const rawCandidate = rawSelectedCandidates[index];
    const persistedThemes = persistedCandidateThemes(rawCandidate);
    return {
      candidate: {
        company: safeString(candidate.company) ?? "Unavailable",
        code: safeString(candidate.code) ?? "Unavailable",
        themes: persistedThemes.length > 0 ? persistedThemes : "Unavailable",
        researchState: candidate.researchState,
        rank: candidate.rank,
      },
      evidenceObservations: buildObservations(candidate.code, report.date, signals),
      supportingContext: {
        mainlines: buildMainlineContext(persistedThemes, report.mainlines),
        rankingScore: candidate.researchConfidenceScore === null
          ? "Unavailable"
          : `Candidate-ranking research score: ${candidate.researchConfidenceScore} (not a probability).`,
        market: findExactMarket(report.date, market),
      },
      interpretation: candidate.researchState === "ready"
        ? "Current evidence meets the priority research screening criteria."
        : "Additional evidence confirmation is required.",
      riskAndInvalidation: buildRiskAndInvalidation(rawCandidate, candidate.riskFactors),
      footer: EVIDENCE_CHAIN_FOOTER,
    };
  });
}

function persistedCandidateThemes(candidate: AdvisorCandidate | undefined): string[] {
  return candidate?.labels?.flatMap((label) => {
    const safeLabel = safeString(label);
    return safeLabel ? [safeLabel] : [];
  }) ?? [];
}

function buildRiskAndInvalidation(
  rawCandidate: AdvisorCandidate | undefined,
  riskFactors: string[],
): string[] | EvidenceUnavailable {
  const hasPersistedRiskInput = [rawCandidate?.risk, rawCandidate?.trigger]
    .some((value) => typeof value === "string" && value.length > 0);
  if (!hasPersistedRiskInput) return "Unavailable";

  const genericFallbacks = new Set([
    "Research evidence should be reviewed against persisted records.",
    "Additional research confirmation is required before priority changes.",
  ]);
  const converted = riskFactors.filter((factor) => !genericFallbacks.has(factor));
  return converted.length > 0 ? converted : "Unavailable";
}

function buildObservations(
  code: string | null,
  reportDate: string | null | undefined,
  signals: Signal[],
): Array<EvidenceObservation | EvidenceUnavailable> {
  if (!code || !reportDate) return ["Unavailable"];

  const observations = signals.flatMap((signal) => {
    if (signal.code !== code || signal.date !== reportDate) return [];
    const observation = OBSERVATION_BY_SIGNAL_TYPE[signal.signal_type];
    return observation ? [observation] : [];
  });
  const uniqueObservations = [...new Set(observations)];
  return uniqueObservations.length > 0 ? uniqueObservations : ["Unavailable"];
}

function buildMainlineContext(
  candidateThemes: string[],
  mainlines: AdvisorMainline[] | null | undefined,
): EvidenceMainlineContext[] | EvidenceUnavailable {
  const themeSet = new Set(candidateThemes);
  const matched = (mainlines ?? []).flatMap((mainline) => {
    const label = safeString(mainline.label);
    if (!label || !themeSet.has(label)) return [];
    return [{
      label,
      strength: availableNumber(mainline.strength),
      rankChange: availableNumber(mainline.rank_change),
      confidence: availableConfidence(mainline.confidence),
    }];
  });
  return matched.length > 0 ? matched : "Unavailable";
}

function findExactMarket(
  reportDate: string | null | undefined,
  market: EvidenceMarketInput | null,
): EvidenceMarketContext | EvidenceUnavailable {
  if (!reportDate || !market) return "Unavailable";

  const direct = market.date === reportDate ? market : null;
  const historical = market.history?.find((point) => point.date === reportDate) ?? null;
  const match = direct ?? historical;
  const status = safeString(match?.status);
  return match && status ? { date: reportDate, status } : "Unavailable";
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function availableNumber(value: number | null | undefined): number | EvidenceUnavailable {
  return finiteNumber(value) ?? "Unavailable";
}

function availableConfidence(
  value: AdvisorMainline["confidence"],
): "high" | "normal" | "low" | EvidenceUnavailable {
  return value === "high" || value === "normal" || value === "low" ? value : "Unavailable";
}

function safeString(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return PROHIBITED_TERMS.some((term) => value.includes(term)) ? null : value;
}
