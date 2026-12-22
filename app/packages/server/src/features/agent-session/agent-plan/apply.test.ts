import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import type { AgentPlanApproval } from "./approval.js";
import { applyAgentPlan } from "./apply.js";
import { AGENT_PLAN_CODES, AgentPlanError, createAgentPlan, type AgentPlan } from "./plan.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const PROJECT_ID = "inventory-studio";
const roots: string[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

async function fixture() {
  const directory = await createTempDir("amble-agent-plan-", { cleanup: "manual" });
  roots.push(directory);
  const root = path.join(directory, "project");
  await fs.mkdir(path.join(root, "src"), { recursive: true });
  const beforeContent = 'const title = "Hello";\n';
  await fs.writeFile(path.join(root, "src", "App.tsx"), beforeContent);
  return { root, beforeContent };
}

function filePath(root: string): string {
  return path.join(root, "src", "App.tsx");
}

function build(
  beforeContent: string,
  afterContent: string,
  extra: { commands?: unknown[] } = {},
): AgentPlan {
  return createAgentPlan(
    {
      projectId: PROJECT_ID,
      providerId: "codex",
      summary: "Change the title.",
      changes: [
        {
          id: "title",
          path: "src/App.tsx",
          beforeRevision: createHash("sha256").update(beforeContent).digest("hex"),
          beforeContent,
          afterContent,
        },
      ],
      commands: extra.commands ?? [],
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

async function applyError(run: () => Promise<unknown>): Promise<AgentPlanError> {
  try {
    await run();
  } catch (error) {
    return error as AgentPlanError;
  }
  throw new Error("Expected the call to throw an AgentPlanError.");
}

test("applies an approved change through the revision-bound scoped writer", async () => {
  const { root, beforeContent } = await fixture();
  const afterContent = 'const title = "Welcome";\n';
  const plan = build(beforeContent, afterContent);

  const result = await applyAgentPlan({
    root,
    plan,
    approval: approved(plan),
    authorize: async () => true,
  });

  expect(result.applied).toHaveLength(1);
  expect(result.applied[0]?.changeId).toBe("title");
  expect(result.applied[0]?.path).toBe("src/App.tsx");
  expect(await fs.readFile(filePath(root), "utf8")).toBe(afterContent);
});

test("fails closed when a planned file changed after review", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');
  await fs.writeFile(filePath(root), 'const title = "User edit";\n');

  const error = await applyError(() =>
    applyAgentPlan({ root, plan, approval: approved(plan), authorize: async () => true }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.scopeChanged);
  expect(await fs.readFile(filePath(root), "utf8")).toBe('const title = "User edit";\n');
});

test("fails closed when the planned file revision no longer matches", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');
  await fs.writeFile(filePath(root), beforeContent);

  const forged: AgentPlan = {
    ...plan,
    changes: [{ ...plan.changes[0]!, beforeRevision: "c".repeat(64) }],
  };
  const error = await applyError(() =>
    applyAgentPlan({ root, plan: forged, approval: approved(plan), authorize: async () => true }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.scopeChanged);
});

test("refuses a plan that carries commands", async () => {
  const { root, beforeContent } = await fixture();
  const afterContent = 'const title = "Welcome";\n';
  const plan = build(beforeContent, afterContent, {
    commands: [{ id: "run-tests", executable: "pnpm", args: ["test"], purpose: "Run tests." }],
  });
  const approval = approved(plan, { commandIds: ["run-tests"] });

  const error = await applyError(() =>
    applyAgentPlan({ root, plan, approval, authorize: async () => true }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.applyFailed);
  expect(await fs.readFile(filePath(root), "utf8")).toBe(beforeContent);
});

test("requires the injected authorization callback to approve", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');

  const error = await applyError(() =>
    applyAgentPlan({ root, plan, approval: approved(plan), authorize: async () => false }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.applyFailed);
  expect(await fs.readFile(filePath(root), "utf8")).toBe(beforeContent);
});

test("denies approval that does not match the plan digest", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');

  const error = await applyError(() =>
    applyAgentPlan({
      root,
      plan,
      approval: approved(plan, { planDigest: "changed" }),
      authorize: async () => true,
    }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.approvalRequired);
});

test("fails closed when a change is not a developer source path", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');
  const forged: AgentPlan = {
    ...plan,
    changes: [{ ...plan.changes[0]!, path: ".env" }],
  };

  const error = await applyError(() =>
    applyAgentPlan({ root, plan: forged, approval: approved(plan), authorize: async () => true }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.applyFailed);
});

test("maps a writer conflict to a scope change denial", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');

  const error = await applyError(() =>
    applyAgentPlan({
      root,
      plan,
      approval: approved(plan),
      authorize: async () => true,
      writer: async () => ({
        status: "conflict",
        version: { status: "missing", cwd: root, path: "src/App.tsx" },
      }),
    }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.scopeChanged);
});

test("fails closed when a planned file is missing", async () => {
  const { root, beforeContent } = await fixture();
  const plan = build(beforeContent, 'const title = "Welcome";\n');
  await fs.rm(filePath(root));

  const error = await applyError(() =>
    applyAgentPlan({ root, plan, approval: approved(plan), authorize: async () => true }),
  );
  expect(error.code).toBe(AGENT_PLAN_CODES.applyFailed);
});
