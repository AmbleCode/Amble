import { expect, test } from "vitest";
import { assertPlanApproval, type AgentPlanApproval } from "./approval.js";
import { AGENT_PLAN_CODES, AgentPlanError, createAgentPlan, type AgentPlan } from "./plan.js";

const PROJECT_ID = "inventory-studio";

function change(id = "title"): Record<string, unknown> {
  return {
    id,
    path: "src/App.tsx",
    beforeRevision: "b".repeat(64),
    beforeContent: "old\n",
    afterContent: "new\n",
  };
}

function command(id = "run-tests"): Record<string, unknown> {
  return {
    id,
    executable: "pnpm",
    args: ["test"],
    purpose: "Run tests.",
  };
}

function build(
  changes: Record<string, unknown>[] = [change()],
  commands: unknown[] = [],
): AgentPlan {
  return createAgentPlan(
    {
      projectId: PROJECT_ID,
      providerId: "codex",
      summary: "Change the title.",
      changes,
      commands,
      risks: [],
      verification: [],
    },
    { projectId: PROJECT_ID, createId: () => "fixed" },
  );
}

function approved(plan: AgentPlan, overrides: Partial<AgentPlanApproval> = {}): AgentPlanApproval {
  return {
    planId: plan.id,
    planDigest: plan.digest,
    changeIds: ["title"],
    commandIds: [],
    ...overrides,
  };
}

function approvalError(run: () => unknown): AgentPlanError {
  try {
    run();
  } catch (error) {
    return error as AgentPlanError;
  }
  throw new Error("Expected the call to throw an AgentPlanError.");
}

test("accepts an approval bound to the exact plan id and digest", () => {
  const plan = build();
  expect(() => assertPlanApproval(plan, approved(plan))).not.toThrow();
});

test("denies a missing approval or any plan/digest change", () => {
  const plan = build();
  expect(approvalError(() => assertPlanApproval(plan, undefined as never)).code).toBe(
    AGENT_PLAN_CODES.approvalRequired,
  );
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { planDigest: "changed" }))).code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { planId: "plan-other" }))).code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
});

test("denies an empty, duplicate, or unknown change selection", () => {
  const plan = build([change("title"), change("body")]);
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { changeIds: [] }))).code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { changeIds: ["title", "title"] })))
      .code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { changeIds: ["missing"] }))).code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
});

test("denies command ids that are not part of the plan", () => {
  const plan = build();
  expect(
    approvalError(() => assertPlanApproval(plan, approved(plan, { commandIds: ["missing"] }))).code,
  ).toBe(AGENT_PLAN_CODES.approvalRequired);
});

test("allows an empty change selection when the plan has no changes", () => {
  const plan = build([], [command()]);
  expect(() =>
    assertPlanApproval(plan, approved(plan, { changeIds: [], commandIds: ["run-tests"] })),
  ).not.toThrow();
});
