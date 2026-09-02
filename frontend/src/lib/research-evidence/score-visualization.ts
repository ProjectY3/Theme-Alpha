import type { Availability, CalculationState } from "./contract";

type Factor = {
  id: string;
  label: string;
  weight: number;
  contribution: number | null;
  availability: Availability;
  calculation_state: CalculationState;
  display_score: number | null;
};

type ScoreInput = { final_score: number; factors: Factor[] };

export function projectScoreContribution(score: ScoreInput) {
  if (!Number.isFinite(score.final_score)) {
    throw new Error("final score must be finite");
  }

  const factors = score.factors.map((factor) => {
    if (
      factor.calculation_state === "NEUTRAL_FALLBACK" &&
      factor.display_score !== null
    ) {
      throw new Error("neutral fallback display must be null");
    }
    if (
      ![factor.weight, factor.contribution]
        .filter((value): value is number => value !== null)
        .every(Number.isFinite)
    ) {
      throw new Error("factor values must be finite");
    }
    return {
      id: factor.id,
      label: factor.label,
      weight: factor.weight,
      contribution: factor.contribution,
      availability: factor.availability,
      state: factor.calculation_state,
      displayScore: factor.display_score,
    };
  });

  const primary = factors.filter((factor) => factor.availability === "AVAILABLE");
  const audit = factors.filter((factor) => factor.availability !== "AVAILABLE");
  const primaryScale = Math.max(
    1,
    ...primary.map((factor) => Math.max(0, factor.contribution ?? 0)),
  );

  return {
    finalScore: score.final_score,
    primary: primary.map((factor) => ({
      ...factor,
      visualRatio: Math.max(0, factor.contribution ?? 0) / primaryScale,
    })),
    audit: audit.map((factor) => ({ ...factor, visualRatio: null })),
  };
}
