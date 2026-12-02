/** Fixed-sample planning only; no task construction, provider calls or automatic promotion. */
export interface StudyPowerDesign {
  readonly minimumWorthwhileGain: number;
  /** Prospective assumption, never inferred from locked outcomes. Must exceed the margin. */
  readonly alternativeGain: number;
  readonly alpha: number;
  readonly power: number;
}
export interface StudyResources {
  readonly totalMs: number;
  readonly totalCalls: number;
  readonly developmentMs: number;
  readonly developmentCalls: number;
  readonly msPerIndependentUnit: number | null;
  readonly callsPerIndependentUnit: number | null;
}
export interface StudyCoverage {
  readonly independentUnits: number;
  readonly representativeSamplingAudited: boolean;
  readonly freshConfirmation: boolean;
  readonly graderAudited: boolean;
  readonly durabilityAudited: boolean;
  readonly powerDesignAudited: boolean;
}

/**
 * Sufficient, deliberately conservative bound, NOT a minimum sample requirement.
 * Independent equal-weight unit scores are paired differences in [-1, 1].
 * Hoeffding gives P(mean-Emean >= e) <= exp(-n*e^2/2).
 * Requiring r_alpha+r_beta < alternative-margin gives at least the planned power.
 * Units must encompass dependence (including repeated adaptation when that is the
 * estimand). Renamed repositories, model repeats and correlated branches are not units.
 */
export function planStudyConfirmation(
  design: StudyPowerDesign,
  coverage: StudyCoverage,
  resources: StudyResources,
) {
  validateInputs(design, coverage, resources);
  const gap = design.alternativeGain - design.minimumWorthwhileGain;
  const constant =
    Math.sqrt(Math.log(1 / design.alpha)) + Math.sqrt(Math.log(1 / (1 - design.power)));
  const requiredIndependentUnits = Math.floor((2 * constant * constant) / (gap * gap)) + 1;
  if (!Number.isSafeInteger(requiredIndependentUnits))
    throw new Error("HARNESS_EVALUATION_INVALID_POWER_DESIGN");
  const requiredMs =
    resources.msPerIndependentUnit === null
      ? null
      : requiredIndependentUnits * resources.msPerIndependentUnit;
  const requiredCalls =
    resources.callsPerIndependentUnit === null
      ? null
      : requiredIndependentUnits * resources.callsPerIndependentUnit;
  if (
    [requiredMs, requiredCalls].some(
      (value) => value !== null && (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER),
    )
  )
    throw new Error("HARNESS_EVALUATION_INVALID_STUDY_RESOURCES");
  const remainingMs = Math.max(0, resources.totalMs - resources.developmentMs);
  const remainingCalls = Math.max(0, resources.totalCalls - resources.developmentCalls);
  const reasons: string[] = [];
  if (!coverage.representativeSamplingAudited) reasons.push("sampling-not-qualified");
  if (!coverage.freshConfirmation) reasons.push("confirmation-not-fresh");
  if (!coverage.graderAudited) reasons.push("grader-not-qualified");
  if (!coverage.durabilityAudited) reasons.push("durability-not-qualified");
  if (!coverage.powerDesignAudited) reasons.push("power-design-not-qualified");
  if (coverage.independentUnits < requiredIndependentUnits)
    reasons.push("independent-coverage-insufficient");
  if (requiredMs === null || requiredCalls === null) reasons.push("throughput-not-measured");
  if (requiredMs !== null && requiredMs > remainingMs)
    reasons.push("time-reservation-insufficient");
  if (requiredCalls !== null && requiredCalls > remainingCalls)
    reasons.push("call-reservation-insufficient");
  return Object.freeze({
    method: "fixed-sample-hoeffding-sufficient-bound" as const,
    interpretation:
      "Conservative sufficient design, not proof that a smaller reviewed design cannot work." as const,
    design: Object.freeze({ ...design }),
    requiredIndependentUnits,
    availableIndependentUnits: coverage.independentUnits,
    requiredMs,
    requiredCalls,
    remainingMs,
    remainingCalls,
    eligible: reasons.length === 0,
    reasons: Object.freeze(reasons),
    billingHardCap: false as const,
    automaticProductionPromotion: false as const,
  });
}

/** Predeclared fixed-sample lower bound; never supports optional outcome-based stopping. */
export function independentUnitGainBound(differences: readonly number[], alpha: number) {
  if (
    differences.length === 0 ||
    differences.length > 100_000 ||
    differences.some((value) => !Number.isFinite(value) || value < -1 || value > 1) ||
    !Number.isFinite(alpha) ||
    alpha <= 0 ||
    alpha >= 0.5
  )
    throw new Error("HARNESS_EVALUATION_INVALID_POWER_DESIGN");
  const mean = differences.reduce((sum, value) => sum + value, 0) / differences.length;
  return {
    mean,
    lower: Math.max(-1, mean - Math.sqrt((2 * Math.log(1 / alpha)) / differences.length)),
  };
}

function validateInputs(
  design: StudyPowerDesign,
  coverage: StudyCoverage,
  resources: StudyResources,
) {
  validateDesign(design);
  validateResources(coverage, resources);
}

function validateDesign(design: StudyPowerDesign) {
  if (
    !Number.isFinite(design.minimumWorthwhileGain) ||
    design.minimumWorthwhileGain < 0 ||
    !Number.isFinite(design.alternativeGain) ||
    design.alternativeGain <= design.minimumWorthwhileGain ||
    design.alternativeGain > 1 ||
    !Number.isFinite(design.alpha) ||
    design.alpha <= 0 ||
    design.alpha >= 0.5 ||
    !Number.isFinite(design.power) ||
    design.power <= 0.5 ||
    design.power >= 1
  )
    throw new Error("HARNESS_EVALUATION_INVALID_POWER_DESIGN");
}

function validateResources(coverage: StudyCoverage, resources: StudyResources) {
  const integers = [
    coverage.independentUnits,
    resources.totalMs,
    resources.totalCalls,
    resources.developmentMs,
    resources.developmentCalls,
  ];
  if (
    integers.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    resources.totalMs > 7_200_000 ||
    resources.developmentMs > resources.totalMs ||
    resources.developmentCalls > resources.totalCalls
  )
    throw new Error("HARNESS_EVALUATION_INVALID_STUDY_RESOURCES");
  for (const value of [resources.msPerIndependentUnit, resources.callsPerIndependentUnit])
    if (
      value !== null &&
      (!Number.isFinite(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER)
    )
      throw new Error("HARNESS_EVALUATION_INVALID_STUDY_RESOURCES");
  for (const value of [
    coverage.representativeSamplingAudited,
    coverage.freshConfirmation,
    coverage.graderAudited,
    coverage.durabilityAudited,
    coverage.powerDesignAudited,
  ])
    if (typeof value !== "boolean") throw new Error("HARNESS_EVALUATION_INVALID_STUDY_RESOURCES");
}
