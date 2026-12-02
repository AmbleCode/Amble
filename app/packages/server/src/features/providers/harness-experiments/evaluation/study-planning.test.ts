import { expect, test } from "vitest";
import { independentUnitGainBound, planStudyConfirmation } from "./study-planning.js";

const design = { minimumWorthwhileGain: 0.05, alternativeGain: 0.15, alpha: 0.05, power: 0.8 };
const coverage = {
  independentUnits: 10_000,
  representativeSamplingAudited: true,
  freshConfirmation: true,
  graderAudited: true,
  durabilityAudited: true,
  powerDesignAudited: true,
};
const resources = {
  totalMs: 7_200_000,
  totalCalls: 100_000,
  developmentMs: 0,
  developmentCalls: 0,
  msPerIndependentUnit: 1000,
  callsPerIndependentUnit: 2,
};

test("prospective sufficient design exceeds the practical margin with declared confidence and power", () => {
  const plan = planStudyConfirmation(design, coverage, resources);
  const n = plan.requiredIndependentUnits;
  const adverseDeviation = Math.sqrt((2 * Math.log(1 / (1 - design.power))) / n);
  const lower =
    design.alternativeGain - adverseDeviation - Math.sqrt((2 * Math.log(1 / design.alpha)) / n);
  expect(lower).toBeGreaterThan(design.minimumWorthwhileGain);
  expect(plan.eligible).toBe(true);
  expect(plan.method).toBe("fixed-sample-hoeffding-sufficient-bound");
});

test("stronger confidence, power and smaller effect headroom require more independent units", () => {
  const base = planStudyConfirmation(design, coverage, resources).requiredIndependentUnits;
  for (const changed of [
    { ...design, alpha: 0.01 },
    { ...design, power: 0.9 },
    { ...design, alternativeGain: 0.1 },
  ])
    expect(
      planStudyConfirmation(changed, coverage, resources).requiredIndependentUnits,
    ).toBeGreaterThan(base);
});

test("repeated or renamed tasks do not manufacture qualified independent coverage", () => {
  const plan = planStudyConfirmation(
    design,
    { ...coverage, independentUnits: 7, representativeSamplingAudited: false },
    resources,
  );
  expect(plan.eligible).toBe(false);
  expect(plan.reasons).toContain("sampling-not-qualified");
  expect(plan.reasons).toContain("independent-coverage-insufficient");
});

test("development overhead is reserved before confirmation and unknown throughput blocks admission", () => {
  const plan = planStudyConfirmation(design, coverage, {
    ...resources,
    developmentMs: 7_199_999,
    developmentCalls: 99_999,
  });
  expect(plan.reasons).toEqual(["time-reservation-insufficient", "call-reservation-insufficient"]);
  const unknown = planStudyConfirmation(design, coverage, {
    ...resources,
    msPerIndependentUnit: null,
  });
  expect(unknown.requiredMs).toBeNull();
  expect(unknown.reasons).toContain("throughput-not-measured");
});

test("perfect small samples retain substantial uncertainty rather than a zero-width bootstrap tie", () => {
  const bound = independentUnitGainBound(
    Array.from({ length: 13 }, () => 0),
    0.05,
  );
  expect(bound.mean).toBe(0);
  expect(bound.lower).toBeLessThan(-0.6);
});

test.each([NaN, Infinity, -0.1, 1])("invalid alpha %s cannot generate a passing plan", (alpha) => {
  expect(() => planStudyConfirmation({ ...design, alpha }, coverage, resources)).toThrow(
    "INVALID_POWER_DESIGN",
  );
});

test("invalid effects, resource measurements and unqualified audits fail closed", () => {
  expect(() =>
    planStudyConfirmation({ ...design, alternativeGain: 0.05 }, coverage, resources),
  ).toThrow("INVALID_POWER_DESIGN");
  expect(() =>
    planStudyConfirmation(design, coverage, { ...resources, totalMs: 7_200_001 }),
  ).toThrow("INVALID_STUDY_RESOURCES");
  expect(() =>
    planStudyConfirmation(design, coverage, { ...resources, callsPerIndependentUnit: NaN }),
  ).toThrow("INVALID_STUDY_RESOURCES");
  const plan = planStudyConfirmation(design, { ...coverage, powerDesignAudited: false }, resources);
  expect(plan.reasons).toContain("power-design-not-qualified");
});

test("overflowing sufficient designs cannot become null JSON measurements or approval", () => {
  expect(() =>
    planStudyConfirmation(
      { ...design, minimumWorthwhileGain: 0, alternativeGain: 1e-20 },
      coverage,
      resources,
    ),
  ).toThrow("INVALID_POWER_DESIGN");
  expect(() =>
    planStudyConfirmation(design, coverage, {
      ...resources,
      callsPerIndependentUnit: Number.MAX_SAFE_INTEGER,
    }),
  ).toThrow("INVALID_STUDY_RESOURCES");
});
