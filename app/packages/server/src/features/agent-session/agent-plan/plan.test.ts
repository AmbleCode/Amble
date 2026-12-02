import { expect, test } from "vitest";
import { DEVELOPER_SOURCE_MAX_BYTES } from "../../../server/file-explorer/developer-source-policy.js";
import {
  AGENT_PLAN_CODES,
  AgentPlanError,
  createAgentPlan,
  diffText,
  type AgentPlan,
} from "./plan.js";

const PROJECT_ID = "inventory-studio";

function basePlan(): Record<string, unknown> {
  return {
    projectId: PROJECT_ID,
    providerId: "codex",
    summary: "Improve the welcome copy.",
    changes: [
      {
        id: "welcome-copy",
        path: "src/App.tsx",
        beforeRevision: "a".repeat(64),
        beforeContent: 'const title = "Hello";\n',
        afterContent: 'const title = "Welcome";\n',
      },
    ],
    commands: [],
    risks: ["The copy changes one source file."],
    verification: ["Open the app on the phone viewport."],
  };
}

function command(value: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "run-tests",
    executable: "pnpm",
    args: ["test"],
    purpose: "Run the test suite.",
    ...value,
  };
}

function planError(run: () => unknown): AgentPlanError {
  try {
    run();
  } catch (error) {
    return error as AgentPlanError;
  }
  throw new Error("Expected the call to throw an AgentPlanError.");
}

function build(value: unknown = basePlan()): AgentPlan {
  return createAgentPlan(value, {
    projectId: PROJECT_ID,
    now: new Date("2026-09-05T12:00:00.000Z"),
    createId: () => "fixed",
  });
}

test("validates a plan and produces a reviewable line diff", () => {
  const plan = build();
  expect(plan.id).toBe("plan-fixed");
  expect(plan.changes[0]?.path).toBe("src/App.tsx");
  expect(diffText(plan.changes[0]!)).toContain('-const title = "Hello";');
  expect(diffText(plan.changes[0]!)).toContain('+const title = "Welcome";');
  expect(diffText(plan.changes[0]!)).toBe(
    [
      "--- src/App.tsx",
      "+++ src/App.tsx",
      '-const title = "Hello";',
      '+const title = "Welcome";',
      " ",
    ].join("\n"),
  );
});

test("accepts a plan that carries commands without executing them", () => {
  const source = basePlan();
  source.commands = [command()];
  const plan = build(source);
  expect(plan.commands[0]?.executable).toBe("pnpm");
  expect(plan.commands[0]?.args).toEqual(["test"]);
});

test("rejects unknown keys on the plan, change, and command records", () => {
  const withPlanKey = basePlan();
  withPlanKey.extra = true;
  expect(planError(() => build(withPlanKey)).code).toBe(AGENT_PLAN_CODES.invalid);

  const withChangeKey = basePlan();
  (withChangeKey.changes as Record<string, unknown>[])[0]!.extra = true;
  expect(planError(() => build(withChangeKey)).code).toBe(AGENT_PLAN_CODES.invalid);

  const withCommandKey = basePlan();
  withCommandKey.commands = [command({ extra: true })];
  expect(planError(() => build(withCommandKey)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("rejects a plan for a different project and unknown providers", () => {
  const otherProject = basePlan();
  otherProject.projectId = "field-notes";
  expect(planError(() => build(otherProject)).code).toBe(AGENT_PLAN_CODES.invalid);

  const badProvider = basePlan();
  badProvider.providerId = "Codex";
  expect(planError(() => build(badProvider)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("rejects invalid revisions, paths, and oversized content", () => {
  const badRevision = basePlan();
  (badRevision.changes as Record<string, unknown>[])[0]!.beforeRevision = "not-a-revision";
  expect(planError(() => build(badRevision)).code).toBe(AGENT_PLAN_CODES.invalid);

  const badPath = basePlan();
  (badPath.changes as Record<string, unknown>[])[0]!.path = ".env";
  expect(planError(() => build(badPath)).code).toBe(AGENT_PLAN_CODES.invalid);

  const secretPath = basePlan();
  (secretPath.changes as Record<string, unknown>[])[0]!.path = "src/private-key.ts";
  expect(planError(() => build(secretPath)).code).toBe(AGENT_PLAN_CODES.invalid);

  const oversized = basePlan();
  (oversized.changes as Record<string, unknown>[])[0]!.afterContent = "a".repeat(
    DEVELOPER_SOURCE_MAX_BYTES + 1,
  );
  expect(planError(() => build(oversized)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("rejects duplicate change and command identifiers", () => {
  const duplicateChanges = basePlan();
  const [first] = duplicateChanges.changes as Record<string, unknown>[];
  (duplicateChanges.changes as Record<string, unknown>[]).push({ ...first });
  expect(planError(() => build(duplicateChanges)).code).toBe(AGENT_PLAN_CODES.invalid);

  const duplicateCommands = basePlan();
  duplicateCommands.commands = [command(), command()];
  expect(planError(() => build(duplicateCommands)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("rejects control characters in text fields", () => {
  const inSummary = basePlan();
  inSummary.summary = "bad\u0000summary";
  expect(planError(() => build(inSummary)).code).toBe(AGENT_PLAN_CODES.invalid);

  const inContent = basePlan();
  (inContent.changes as Record<string, unknown>[])[0]!.beforeContent = "a\u000bb";
  expect(planError(() => build(inContent)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("rejects command executables that escape the supervised boundary", () => {
  const traversal = basePlan();
  traversal.commands = [command({ executable: "../../bin/evil" })];
  expect(planError(() => build(traversal)).code).toBe(AGENT_PLAN_CODES.invalid);

  const metacharacters = basePlan();
  metacharacters.commands = [command({ executable: "pnpm;rm" })];
  expect(planError(() => build(metacharacters)).code).toBe(AGENT_PLAN_CODES.invalid);
});

test("digest is stable over identical reviewed fields and changes with any field", () => {
  const first = build();
  const second = build();
  expect(first.digest).toBe(second.digest);
  expect(first.digest).toMatch(/^[a-f0-9]{64}$/);

  const changedSummary = basePlan();
  changedSummary.summary = "Improve the farewell copy.";
  expect(build(changedSummary).digest).not.toBe(first.digest);

  const changedContent = basePlan();
  (changedContent.changes as Record<string, unknown>[])[0]!.afterContent = 'const title = "Hi";\n';
  expect(build(changedContent).digest).not.toBe(first.digest);

  const changedRisk = basePlan();
  changedRisk.risks = ["A different risk."];
  expect(build(changedRisk).digest).not.toBe(first.digest);
});
