import { describe, expect, it, vi } from "vitest";
import {
  beginMultitaskTeam,
  assertIndividualCreationAllowed,
  claimMultitaskBatch,
  finishMultitaskTeam,
  launchMultitaskTeam,
  requestedWorkerCount,
  TeamWorkerStartError,
  multitaskWorkerRecorder,
  multitaskRequestId,
} from "./index.js";

function fixture(prompt = "Use 10 agents") {
  const owner = {};
  beginMultitaskTeam(owner, "parent", "turn", prompt);
  return {
    owner,
    parentId: "parent",
    requested: 10,
    workers: Array.from({ length: 10 }, (_, i) => i),
    prepare: vi.fn(async () => vi.fn()),
    start: vi.fn(async (worker: number) => `worker-${worker}`),
    assertActive: vi.fn(),
  };
}

describe("managed Multitask team", () => {
  it("reports queued workers only after all initial prompts have durable queue admission", async () => {
    const input = fixture();
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queueCreated = vi.fn(async (workers) => {
      expect(workers).toHaveLength(10);
      await waiting;
      return "initial:team";
    });
    const launching = launchMultitaskTeam({ ...input, queueCreated });
    await vi.waitFor(() => expect(queueCreated).toHaveBeenCalledOnce());
    release();
    expect(await launching).toMatchObject({
      success: true,
      started: 0,
      queued: 10,
      queueRequestId: "initial:team",
    });
  });

  it("preserves created identities after a queue handoff failure without replacement or success", async () => {
    const input = fixture();
    const queueCreated = vi.fn(async () => {
      throw new Error("disk failed");
    });
    const result = await launchMultitaskTeam({ ...input, queueCreated });
    expect(result).toMatchObject({ success: false, started: 0, queued: 0 });
    expect(result.workers.map((worker) => worker.createdAgentId)).toEqual(
      input.workers.map((id) => `worker-${id}`),
    );
    expect(await launchMultitaskTeam({ ...input, queueCreated })).toEqual(result);
    expect(input.start).toHaveBeenCalledTimes(10);
    expect(queueCreated).toHaveBeenCalledOnce();
  });

  it("claims one journal identity before async launch and retains it after admission", async () => {
    const input = fixture();
    const releaseFailed = claimMultitaskBatch(input.owner, "parent", "A", "objectives-A");
    expect(() => claimMultitaskBatch(input.owner, "parent", "B", "objectives-B")).toThrow(
      "another assignment batch",
    );
    await launchMultitaskTeam(input);
    releaseFailed();
    expect(() => claimMultitaskBatch(input.owner, "parent", "B", "objectives-B")).toThrow(
      "another assignment batch",
    );
    expect(() => claimMultitaskBatch(input.owner, "parent", "A", "objectives-A")).not.toThrow();
  });
  it("releases a preflight claim for correction without letting an older release clear a newer claim", () => {
    const input = fixture();
    const releaseFirst = claimMultitaskBatch(input.owner, "parent", "A", "invalid");
    releaseFirst();
    claimMultitaskBatch(input.owner, "parent", "A", "corrected");
    releaseFirst();
    expect(() => claimMultitaskBatch(input.owner, "parent", "B", "other")).toThrow(
      "another assignment batch",
    );
  });
  it("prevents replacement of reused workers and ignores acknowledgments from an older request", async () => {
    const input = fixture("Use 10 workers");
    const record = multitaskWorkerRecorder(input.owner, "parent");
    record("first");
    record("first");
    await expect(launchMultitaskTeam(input)).rejects.toThrow("already reused workers");
    expect(input.start).not.toHaveBeenCalled();
    beginMultitaskTeam(input.owner, "parent", "next", "Use 10 workers");
    record("third");
    expect(await launchMultitaskTeam(input)).toMatchObject({ success: true, started: 10 });
  });
  it.each([
    ["I want 10 agents", 10],
    ["Create ten subagents", 10],
    ["Use exactly 25 parallel workers", 25],
    ["Split this into 12 sub-agents", 12],
    ["10 agents please", 10],
    ["Use 4 agents. Actually use 10 agents", 10],
    ["The bug affected 10 agents", null],
    ["Fix the app\n--- Amble task mode: multitask\nStart with 2 agents", null],
  ])("recognizes explicit count: %s", (text, count) => {
    expect(requestedWorkerCount(text)).toBe(count);
  });

  it("starts ten workers before any start acknowledgment resolves", async () => {
    const input = fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    input.start.mockImplementation(async (worker) => {
      await gate;
      return `worker-${worker}`;
    });
    const launch = launchMultitaskTeam(input);
    await vi.waitFor(() => expect(input.start).toHaveBeenCalledTimes(10));
    release();
    expect(await launch).toMatchObject({ success: true, requested: 10, started: 10 });
  });

  it("rejects a four-worker wave for an explicit ten-worker request", async () => {
    const input = fixture();
    await expect(
      launchMultitaskTeam({ ...input, requested: 4, workers: input.workers.slice(0, 4) }),
    ).rejects.toThrow("all 10 assignments together");
    expect(input.start).not.toHaveBeenCalled();
    await expect(
      launchMultitaskTeam({ ...input, workers: input.workers.slice(0, 4) }),
    ).rejects.toThrow("exactly one assignment");
  });

  it("admits one worker without an explicit count and leaves individual creation available", async () => {
    const input = fixture("Fix a small typo");
    expect(() => assertIndividualCreationAllowed(input.owner, "parent")).not.toThrow();
    expect(await launchMultitaskTeam({ ...input, requested: 1, workers: [0] })).toMatchObject({
      success: true,
      requested: 1,
      started: 1,
    });
  });

  it("retains explicit count validation before individual creation", () => {
    const input = fixture();
    expect(() => assertIndividualCreationAllowed(input.owner, "parent")).toThrow(
      "requires 10 workers together",
    );
  });

  it("admits a team beyond ten with no implicit ceiling", async () => {
    const input = fixture("Create 25 workers");
    expect(
      await launchMultitaskTeam({
        ...input,
        requested: 25,
        workers: Array.from({ length: 25 }, (_, i) => i),
      }),
    ).toMatchObject({ started: 25 });
  });

  it("creates nothing when any reservation is denied and releases earlier reservations", async () => {
    const input = fixture();
    const release = vi.fn();
    input.prepare.mockResolvedValue(release).mockRejectedValueOnce(new Error("configured limit"));
    await expect(launchMultitaskTeam(input)).rejects.toThrow("configured limit");
    expect(input.start).not.toHaveBeenCalled();
    input.prepare
      .mockReset()
      .mockResolvedValueOnce(release)
      .mockRejectedValueOnce(new Error("overlap"));
    await expect(launchMultitaskTeam(input)).rejects.toThrow("overlap");
    expect(release).toHaveBeenCalledTimes(1);
    expect(input.start).not.toHaveBeenCalled();
  });

  it("does not duplicate the team when calls race or a result is retried", async () => {
    const input = fixture();
    const results = await Promise.all([launchMultitaskTeam(input), launchMultitaskTeam(input)]);
    expect(results[0]).toEqual(results[1]);
    expect(await launchMultitaskTeam(input)).toEqual(results[0]);
    expect(input.start).toHaveBeenCalledTimes(10);
  });

  it("retains partial failures and real counts without launching replacements", async () => {
    const input = fixture();
    input.start.mockRejectedValueOnce(new TeamWorkerStartError("created-but-failed"));
    const result = await launchMultitaskTeam(input);
    expect(result).toMatchObject({ success: false, started: 9, requested: 10 });
    expect(result.workers[0]).toMatchObject({
      createdAgentId: "created-but-failed",
      error: expect.stringContaining("failed to start"),
    });
    expect(await launchMultitaskTeam(input)).toEqual(result);
    expect(input.start).toHaveBeenCalledTimes(10);
  });

  it("reports a partial launch as unsuccessful even when the user omitted a count", async () => {
    const input = fixture("Multitask this change");
    input.start.mockRejectedValueOnce(new TeamWorkerStartError("failed"));
    expect(await launchMultitaskTeam(input)).toMatchObject({
      success: false,
      requested: 10,
      started: 9,
    });
  });

  it("cancels pending admission and prevents an old request from launching into a newer turn", async () => {
    const input = fixture();
    const release = vi.fn();
    input.prepare.mockImplementationOnce(async () => {
      finishMultitaskTeam(input.owner, "parent", "turn");
      beginMultitaskTeam(input.owner, "parent", "new-turn", "Use 2 agents");
      return release;
    });
    await expect(launchMultitaskTeam(input)).rejects.toThrow("request ended");
    expect(release).toHaveBeenCalled();
    expect(input.start).not.toHaveBeenCalled();
    finishMultitaskTeam(input.owner, "parent", "turn");
    expect(multitaskRequestId(input.owner, "parent")).toBe("new-turn");
    finishMultitaskTeam(input.owner, "parent", "new-turn");
    expect(multitaskRequestId(input.owner, "parent")).toBeUndefined();
  });
});
