import { describe, expect, it, vi } from "vitest";
import { openTaskContext } from "./model";
import type { TaskContextClient, TaskContextPlan } from "./contracts";
import type { BriefSnapshot } from "@/features/knowledge-and-memory/project-memory/persistence/index";
const scope = { projectId: "p", workspaceId: "w", agentId: "a" };
const plan: TaskContextPlan = {
  id: "plan",
  scope,
  objective: "Fix bug",
  mode: "manual",
  selected: [],
  excluded: [],
  available: [],
  maxBytes: 24000,
  estimatedBytes: 100,
  createdAt: "2026-10-24T12:00:00.000Z",
};
const decision = {
  id: "d",
  kind: "decision" as const,
  title: "Preserve drafts",
  text: "Retain current drafts",
  recall: true,
  createdAt: "2026-10-24T12:00:00.000Z",
  updatedAt: "2026-10-24T12:00:00.000Z",
  origin: { conversationId: "original", provider: "claude", method: "explicit-save" as const },
};
function setup() {
  let snapshot: BriefSnapshot = {
    revision: "r1",
    modifiedAt: "now",
    scope: "worktree",
    brief: {
      owner: "amble-project-brief",
      version: 1,
      recall: true,
      decisions: [decision],
      blockedConversations: [],
      documents: [],
    },
  };
  const client: TaskContextClient = {
    prepareTaskContext: vi.fn(async () => plan),
    useTaskContext: vi.fn(async () => ({
      planId: "plan",
      text: "Host selected guidance",
      estimatedBytes: 100,
    })),
  };
  const memory = { load: async () => structuredClone(snapshot), save: vi.fn() };
  const model = openTaskContext(scope, client, memory);
  model.setObjective("Fix bug");
  return {
    model,
    client,
    change: (patch: Partial<BriefSnapshot>) => {
      snapshot = { ...snapshot, ...patch };
    },
    snapshot,
  };
}
describe("task context draft integration", () => {
  it("prepares without sending, then uses exact selected Memory decisions as unsent references", async () => {
    const { model, client } = setup();
    const use = vi.fn(async () => {});
    await model.prepare("suggested");
    expect(model.getState().memorySources.d).toEqual({ scope: "worktree", revision: "r1" });
    expect(use).not.toHaveBeenCalled();
    model.selectDecision("d");
    await model.use(use);
    expect(client.useTaskContext).toHaveBeenCalledWith(scope, "plan");
    expect(use).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Retain current drafts"),
        files: [],
      }),
    );
    expect(use).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("worktree; read revision r1; explicit selection"),
      }),
    );
  });
  it("refuses changed source revisions and blocked conversation recall before draft insertion", async () => {
    const { model, change } = setup();
    const use = vi.fn(async () => {});
    await model.prepare("manual");
    model.selectDecision("d");
    change({ revision: "r2" });
    await model.use(use);
    expect(use).not.toHaveBeenCalled();
    expect(model.getState().error).toBe("TASK_CONTEXT_MEMORY_STALE");
  });
  it("withholds Memory when recall, scope or the conversation blocks it", async () => {
    const { model, change, snapshot } = setup();
    change({ brief: { ...snapshot.brief, blockedConversations: [scope.agentId] } });
    await model.prepare("manual");
    expect(model.getState().decisions).toEqual([]);
    expect(model.getState().memoryStatus).toContain("disabled");
  });
  it("requires reprepare after edits and fences late results while preserving the objective", async () => {
    const { model, client } = setup();
    await model.prepare("manual");
    model.select("another-skill");
    const use = vi.fn(async () => {});
    await model.use(use);
    expect(use).not.toHaveBeenCalled();
    let complete!: (value: TaskContextPlan) => void;
    vi.mocked(client.prepareTaskContext).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const pending = model.prepare("manual");
    model.setActive(false);
    complete({ ...plan, id: "late" });
    await pending;
    expect(model.getState().plan?.id).toBe("plan");
    expect(model.getState().objective).toBe("Fix bug");
  });
});
