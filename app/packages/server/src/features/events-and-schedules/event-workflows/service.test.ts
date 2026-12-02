import { expect, test, vi } from "vitest";
import { EventWorkflowService, type WorkflowState, type WorkflowPorts } from "./service.js";

function fixture(overrides: Partial<WorkflowPorts> = {}) {
  let saved: WorkflowState | null = null;
  let authorized = true;
  const order: string[] = [];
  const ports: WorkflowPorts = {
    actorId: "trusted-device",
    scope: { projectId: "project", workspaceId: "workspace", scriptName: "fail" },
    assertCurrent: async () => {
      if (!authorized) throw new Error("denied");
    },
    configuration: async () => ({
      hash: "a".repeat(64),
      provider: "codex",
      model: "reviewed-model",
      mode: "default",
    }),
    persistence: {
      load: () => structuredClone(saved),
      save: (state) => {
        saved = structuredClone(state);
        order.push("save");
      },
    },
    claim: vi.fn(() => {
      order.push("claim");
      return { prompt: "Observed exit 7" };
    }),
    create: vi.fn(async () => {
      order.push("create");
    }),
    find: vi.fn(async () => "admitted"),
    persistLimits: vi.fn(async (_id, _limits, assertCurrent) => {
      await assertCurrent();
      order.push("limits");
    }),
    start: vi.fn(async (_id, _prompt, _identity, assertCurrent) => {
      await assertCurrent();
      order.push("start");
    }),
    ...overrides,
  };
  const service = new EventWorkflowService(ports);
  const input = {
    conversationId: "existing-conversation",
    prompt: "Review and repair violetbridge",
    runningSeconds: 10,
    reportedCostUsd: null,
  };
  const proposal = {
    id: "b".repeat(64),
    executionId: "11111111-1111-4111-8111-111111111111",
    exitCode: 7,
    observedAt: 1,
    state: "review" as const,
  };
  return {
    service,
    ports,
    input,
    proposal,
    order,
    revoke: () => {
      authorized = false;
    },
    saved: () => saved,
  };
}
async function enabled(f: ReturnType<typeof fixture>) {
  const review = await f.service.review(f.input);
  await f.service.enable(true, review.reviewed!.reviewHash);
}
test("saved review defaults off and explicit reviewed approval precedes fresh bounded admission", async () => {
  const f = fixture();
  await f.service.observe(f.proposal);
  expect(f.ports.create).not.toHaveBeenCalled();
  const review = await f.service.review(f.input);
  expect(review.enabled).toBe(false);
  await expect(f.service.enable(true, "wrong")).rejects.toThrow("review_required");
  await f.service.enable(true, review.reviewed!.reviewHash);
  await f.service.observe(f.proposal);
  expect(f.order.indexOf("claim")).toBeLessThan(f.order.indexOf("create"));
  expect(f.order.indexOf("limits")).toBeLessThan(f.order.indexOf("start"));
  expect((await f.service.snapshot()).results[0]).toMatchObject({
    state: "started",
    requestIdentity: `event-workflow-${f.proposal.id}`,
  });
  await f.service.observe(f.proposal);
  const restored = new EventWorkflowService(f.ports);
  await restored.observe(f.proposal);
  expect(f.ports.create).toHaveBeenCalledTimes(1);
  expect(f.ports.start).toHaveBeenCalledTimes(1);
});
test.each(["create", "persistLimits", "start"] as const)(
  "unknown %s never retries creation/run; reconcile links retained identity",
  async (operation) => {
    const f = fixture({
      [operation]: vi.fn(async () => {
        throw new Error("unknown");
      }),
    });
    await enabled(f);
    await f.service.observe(f.proposal);
    await f.service.observe(f.proposal);
    expect((await f.service.snapshot()).results[0].state).toBe("unknown");
    await f.service.reconcile(f.proposal.id);
    expect((await f.service.snapshot()).results[0].state).toBe("admitted");
    expect(f.ports.create).toHaveBeenCalledTimes(1);
    if (operation === "persistLimits") expect(f.ports.start).not.toHaveBeenCalled();
  },
);
test("reviewed config changes require review and never admit", async () => {
  const f = fixture();
  await enabled(f);
  f.ports.configuration = async () => ({
    hash: "c".repeat(64),
    provider: "codex",
    model: "changed",
    mode: null,
  });
  await expect(f.service.observe(f.proposal)).rejects.toThrow("review_required");
  expect(f.ports.create).not.toHaveBeenCalled();
});
test("revocation during persisted limits prevents first turn", async () => {
  const f = fixture();
  await enabled(f);
  f.ports.persistLimits = vi.fn(async () => {
    f.revoke();
  });
  await f.service.observe(f.proposal);
  expect(f.ports.start).not.toHaveBeenCalled();
});
test("claim storage failure stops creation and is never retried", async () => {
  const f = fixture();
  await enabled(f);
  f.ports.persistence.save = () => {
    throw new Error("storage");
  };
  await expect(f.service.observe(f.proposal)).rejects.toThrow("storage_failed");
  expect(f.ports.create).not.toHaveBeenCalled();
});
test("dispose while config read is pending fences admission", async () => {
  const f = fixture();
  await enabled(f);
  let release!: () => void;
  f.ports.configuration = async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return { hash: "a".repeat(64), provider: "codex", model: "model", mode: null };
  };
  const observed = f.service.observe(f.proposal);
  await vi.waitFor(() => expect(release).toBeDefined());
  f.service.dispose();
  release();
  await expect(observed).rejects.toThrow("denied");
  expect(f.ports.create).not.toHaveBeenCalled();
});
test("native cost bounds and missing running bound are unavailable", async () => {
  const f = fixture();
  await expect(f.service.review({ ...f.input, reportedCostUsd: 1 })).rejects.toThrow("unavailable");
  await expect(f.service.review({ ...f.input, runningSeconds: 0 })).rejects.toThrow("unavailable");
});
