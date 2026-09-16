export const CAPABILITY_STATUS = Object.freeze({
  AVAILABLE_NOW: "AVAILABLE_NOW",
  PARTIAL: "PARTIAL",
  UNAVAILABLE: "UNAVAILABLE",
} as const);

export type CapabilityStatus =
  (typeof CAPABILITY_STATUS)[keyof typeof CAPABILITY_STATUS];

const AVAILABLE_NOW_CAPABILITIES = [
  "themeRegistry",
  "themeResearchState",
  "themeRelativeState",
  "themeContext",
  "themeHistory",
  "themeLabels",
  "marketContext",
  "marketStateHistory",
  "candidateRanking",
  "currentFocus",
  "ohlcvActivity",
  "scoreExplanation",
  "evidenceSummary",
  "researchTimeline",
  "themeConcepts",
  "ownedOutputs",
  "researchConditionEvaluations",
  "configuredUniverseSearch",
] as const;

const PARTIAL_CAPABILITIES = [
  "hotThemes",
  "supportingCandidateRationale",
  "evidenceRelationshipGraph",
  "themeBreadth",
  "freshness",
  "priceTechnicalState",
  "valuationScale",
  "persistedSignalHistory",
] as const;

const UNAVAILABLE_CAPABILITIES = [
  "fundFlow",
  "capitalFlow",
  "institutionalFlow",
  "northboundFlow",
  "news",
  "newsSentiment",
  "socialSentiment",
  "eventSentiment",
  "fundamentals",
  "financialStatements",
  "valuationMultiples",
  "analystRatings",
  "analystTargets",
  "modelConfidence",
  "wholeMarketBreadth",
  "realTimeMarketScan",
  "wholeMarketCoverage",
  "orderBook",
  "tickStream",
  "liveMonitoring",
  "causalEvidenceGraph",
  "weightedRelationshipStrength",
  "directionalResearchSignal",
  "currentSubjectDirectionalSignal",
] as const;

export type ProductionPresentationCapability =
  | (typeof AVAILABLE_NOW_CAPABILITIES)[number]
  | (typeof PARTIAL_CAPABILITIES)[number]
  | (typeof UNAVAILABLE_CAPABILITIES)[number];

export type DeclaredPresentationCapability = Readonly<{
  capability: ProductionPresentationCapability;
  status: CapabilityStatus;
}>;

const declareCapabilities = <
  TCapability extends readonly ProductionPresentationCapability[],
>(
  capabilities: TCapability,
  status: CapabilityStatus,
): readonly DeclaredPresentationCapability[] =>
  capabilities.map((capability) => Object.freeze({ capability, status }));

export const PRODUCTION_PRESENTATION_CAPABILITIES = Object.freeze([
  ...declareCapabilities(
    AVAILABLE_NOW_CAPABILITIES,
    CAPABILITY_STATUS.AVAILABLE_NOW,
  ),
  ...declareCapabilities(PARTIAL_CAPABILITIES, CAPABILITY_STATUS.PARTIAL),
  ...declareCapabilities(UNAVAILABLE_CAPABILITIES, CAPABILITY_STATUS.UNAVAILABLE),
]) satisfies readonly DeclaredPresentationCapability[];

const CAPABILITY_STATUS_BY_NAME: ReadonlyMap<string, CapabilityStatus> = new Map(
  PRODUCTION_PRESENTATION_CAPABILITIES.map(({ capability, status }) => [
    capability,
    status,
  ]),
);

export type CapabilityResolution = Readonly<{
  capability: string;
  status: CapabilityStatus;
  known: boolean;
  availableNow: boolean;
}>;

export function resolvePresentationCapability(
  capability: string,
): CapabilityResolution {
  const declaredStatus = CAPABILITY_STATUS_BY_NAME.get(capability);
  const known = declaredStatus !== undefined;
  const status = declaredStatus ?? CAPABILITY_STATUS.UNAVAILABLE;

  return Object.freeze({
    capability,
    status,
    known,
    availableNow: status === CAPABILITY_STATUS.AVAILABLE_NOW,
  });
}

export type CapabilityRenderOptions = Readonly<{
  allowPartial?: boolean;
}>;

export function canRenderCapability(
  capability: string,
  options: CapabilityRenderOptions = {},
): boolean {
  const resolution = resolvePresentationCapability(capability);

  return (
    resolution.availableNow ||
    (resolution.known &&
      resolution.status === CAPABILITY_STATUS.PARTIAL &&
      options.allowPartial === true)
  );
}
