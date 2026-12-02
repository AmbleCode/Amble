import { expect, test } from "vitest";
import { ManagerExecutionPlanSchema } from "./index.js";
import {
  ManagerExecutionPlanSchema as AdaptationPlanSchema,
  assertManagerAdaptation,
} from "../adaptation.js";
import { ManagerExecutionPlanSchema as PublicPlanSchema } from "../index.js";
import { proposal } from "../test-fixtures.js";

test("schema-only public execution plan is the same actual owner guard and retains adaptation bounds", () => {
  expect(AdaptationPlanSchema).toBe(ManagerExecutionPlanSchema);
  expect(PublicPlanSchema).toBe(ManagerExecutionPlanSchema);
  const approved = proposal();
  const plan = ManagerExecutionPlanSchema.parse({
    version: 1,
    generation: 1,
    proposalRevision: approved.revision,
    proposalDigest: approved.digest,
    reason: "Repair within approved resources",
    steps: approved.steps,
    previousOutputsDigest: "a".repeat(64),
    requestId: "repair",
    inputDigest: "b".repeat(64),
  });
  expect(() => assertManagerAdaptation(approved, plan)).not.toThrow();
  expect(ManagerExecutionPlanSchema.safeParse({ ...plan, generation: 0 }).success).toBe(false);
  expect(ManagerExecutionPlanSchema.safeParse({ ...plan, grant: "wire-label" }).success).toBe(
    false,
  );
  expect(() =>
    assertManagerAdaptation(approved, {
      ...plan,
      steps: plan.steps.map((step) => Object.assign({}, step, { hostId: "other" })),
    }),
  ).toThrow("MANAGER_APPROVAL_REQUIRED");
});
