import { describe, expect, it } from "vitest";
import { createTaskContextService } from "./index.js";
import type { TaskContextCandidate } from "./index.js";

const scope = { projectId: "project", workspaceId: "workspace", agentId: "agent" };
const candidate = (
  id: string,
  extra: Partial<TaskContextCandidate> = {},
): TaskContextCandidate => ({
  id,
  kind: "skill",
  title: id,
  description: "React bug checks",
  revision: "r1",
  scope: "project",
  content: "Use the affected checks",
  ...extra,
});
const request = {
  objective: "React bug",
  selectedIds: [] as string[],
  excludedIds: [] as string[],
  mode: "suggested" as const,
};
describe("task context plans", () => {
  it("explains suggestions, preserves explicit exclusions and manual-only selections", async () => {
    const service = createTaskContextService({
      authorize() {},
      catalog: async () => [
        candidate("react"),
        candidate("excluded"),
        candidate("manual", { manualOnly: true }),
        candidate("missing", { unavailable: "companion" }),
      ],
    });
    const plan = await service.prepare(scope, { ...request, excludedIds: ["excluded"] });
    expect(plan.selected.map((item) => item.id)).toEqual(["react"]);
    expect(plan.selected[0].reason).toContain("objective terms");
    expect(plan.available).toEqual([
      expect.objectContaining({ id: "manual", reason: "Manual selection required" }),
    ]);
    expect(plan.excluded.map((item) => item.id)).toEqual(["excluded", "missing"]);
    const explicit = await service.prepare(scope, {
      ...request,
      mode: "manual",
      selectedIds: ["manual"],
      excludedIds: ["manual"],
    });
    expect(explicit.selected).toEqual([]);
    const manual = await service.prepare(scope, {
      ...request,
      mode: "manual",
      selectedIds: ["manual"],
    });
    expect((await service.use(scope, manual.id)).text).toContain("Use the affected checks");
  });
  it("requires exact scope and rereads revisions, contents and withdrawal before use", async () => {
    let source = candidate("react");
    const service = createTaskContextService({ authorize() {}, catalog: async () => [source] });
    const plan = await service.prepare(scope, request);
    await expect(service.use({ ...scope, agentId: "other" }, plan.id)).rejects.toThrow(
      "TASK_CONTEXT_PLAN_UNAVAILABLE",
    );
    source = { ...source, content: "changed even with reused revision" };
    await expect(service.use(scope, plan.id)).rejects.toThrow("TASK_CONTEXT_PLAN_STALE");
    source = candidate("react");
    const next = await service.prepare(scope, request);
    source = { ...source, unavailable: "withdrawn" };
    await expect(service.use(scope, next.id)).rejects.toThrow("TASK_CONTEXT_PLAN_STALE");
  });
  it("denies authority revoked during source reading before returning data", async () => {
    let allowed = true;
    const service = createTaskContextService({
      authorize() {
        if (!allowed) throw new Error("DENIED");
      },
      catalog: async () => {
        allowed = false;
        return [candidate("react")];
      },
    });
    await expect(service.prepare(scope, request)).rejects.toThrow("DENIED");
  });
  it("refuses oversized manual context rather than silently trimming requested guidance", async () => {
    const service = createTaskContextService({
      authorize() {},
      catalog: async () => [candidate("react", { content: "x".repeat(2000) })],
    });
    await expect(
      service.prepare(scope, { ...request, selectedIds: ["react"], maxBytes: 512 }),
    ).rejects.toThrow("TASK_CONTEXT_OUTPUT_LIMIT");
    const plan = await service.prepare(scope, { ...request, maxBytes: 512 });
    expect(plan.excluded[0].reason).toContain("Output bound");
    expect(plan.estimatedBytes).toBeLessThanOrEqual(512);
  });
  it("keeps receipts immutable and disposal makes them unavailable", async () => {
    const service = createTaskContextService({
      authorize() {},
      catalog: async () => [candidate("react")],
    });
    const plan = await service.prepare(scope, request);
    plan.selected[0].title = "client alteration";
    expect((await service.use(scope, plan.id)).selected[0].title).toBe("react");
    service.close();
    await expect(service.use(scope, plan.id)).rejects.toThrow("TASK_CONTEXT_PLAN_UNAVAILABLE");
  });
  it("ranks metadata and reads only selected bodies, then revalidates through the same port", async () => {
    const all = [
      candidate("react"),
      candidate("deployment", { description: "Release operations" }),
    ];
    const reads: string[][] = [];
    const service = createTaskContextService({
      authorize() {},
      metadata: async () => all.map(({ content: _content, ...item }) => item),
      readSelected: async (_scope, ids) => {
        reads.push(ids);
        return all.filter((item) => ids.includes(item.id));
      },
    });
    const plan = await service.prepare(scope, request);
    expect(reads).toEqual([["react"]]);
    await service.assertPlanCurrent(scope, plan.id);
    expect(reads).toEqual([["react"], ["react"]]);
    all[0] = { ...all[0], revision: "r2" };
    await expect(service.use(scope, plan.id)).rejects.toThrow("TASK_CONTEXT_PLAN_STALE");
  });
  it("shows safe companion recovery on a selected-source read instead of a generic failure", async () => {
    const body = candidate("react", { unavailable: "TASK_CONTEXT_COMPANIONS_UNAVAILABLE" });
    const { content: _content, unavailable: _unavailable, ...metadata } = body;
    const service = createTaskContextService({
      authorize() {},
      metadata: async () => [metadata],
      readSelected: async () => [body],
    });
    const plan = await service.prepare(scope, { ...request, selectedIds: ["react"] });
    expect(plan.selected).toEqual([]);
    expect(plan.excluded[0].reason).toBe(
      "TASK_CONTEXT_COMPANIONS_UNAVAILABLE: Companion context cannot be verified. Open Skills to review the original package.",
    );
  });
});
