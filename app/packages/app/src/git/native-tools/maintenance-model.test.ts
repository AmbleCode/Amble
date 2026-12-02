import { afterEach, describe, expect, test, vi } from "vitest";
import type { GitToolsMaintenance } from "@getpaseo/protocol/git-tools";
import { openMaintenanceModel, type MaintenanceRequest } from "./maintenance-model";

const commands = ["git pack-refs --all", "git worktree prune", "git maintenance run"];
const measure = (mutable: number, objects: number) => ({
  mutableEntries: mutable,
  objectEntries: objects,
  truncated: false,
});
function job(overrides: Partial<GitToolsMaintenance> = {}): GitToolsMaintenance {
  return {
    purpose: "repository-maintenance",
    state: "idle",
    repositoryPath: "C:/repo",
    commands,
    steps: [],
    before: null,
    after: null,
    ...overrides,
  };
}

afterEach(() => vi.useRealTimers());

describe("maintenance flow", () => {
  test("nothing runs until the reviewed plan is confirmed", async () => {
    const call = vi.fn(async (_request: MaintenanceRequest) => job({ before: measure(5, 100) }));
    const model = openMaintenanceModel({ call, onComplete: vi.fn() });
    await model.start();
    expect(model.getState().phase).toBe("review");
    expect(call.mock.calls.map(([request]) => request.action)).toEqual(["plan"]);
    // Confirm sends the exact repository path and commands from the host plan.
    await model.confirm();
    expect(call).toHaveBeenLastCalledWith({
      action: "run",
      confirmation: { repositoryPath: "C:/repo", commands },
    });
    model.dispose();
  });

  test("confirm without a reviewed plan does nothing", async () => {
    const call = vi.fn();
    const model = openMaintenanceModel({ call, onComplete: vi.fn() });
    await model.confirm();
    expect(call).not.toHaveBeenCalled();
    expect(model.getState().phase).toBe("idle");
  });

  test("a completed run polls to completion and retries the original read once", async () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const responses = [
      job(),
      job({ state: "running" }),
      job({ state: "running" }),
      job({ state: "completed", before: measure(5, 100), after: measure(5, 3) }),
    ];
    const call = vi.fn(async () => responses.shift() ?? job());
    const model = openMaintenanceModel({ call, onComplete, pollMilliseconds: 10 });
    await model.start();
    await model.confirm();
    expect(model.getState().phase).toBe("running");
    await vi.advanceTimersByTimeAsync(10);
    expect(model.getState().phase).toBe("running");
    await vi.advanceTimersByTimeAsync(10);
    expect(model.getState().phase).toBe("done");
    expect(onComplete).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  test("an older host or denied scope leaves only the copyable command", async () => {
    const model = openMaintenanceModel({
      call: vi.fn().mockRejectedValue({ code: "GIT_TOOLS_DENIED" }),
      onComplete: vi.fn(),
    });
    await model.start();
    expect(model.getState().phase).toBe("unavailable");
  });

  test("a failed or cancelled job never retries the read", async () => {
    vi.useFakeTimers();
    for (const state of ["failed", "cancelled"] as const) {
      const onComplete = vi.fn();
      const responses = [job(), job({ state: "running" }), job({ state })];
      const model = openMaintenanceModel({
        call: vi.fn(async () => responses.shift() ?? job({ state })),
        onComplete,
        pollMilliseconds: 10,
      });
      await model.start();
      await model.confirm();
      await vi.advanceTimersByTimeAsync(10);
      expect(model.getState().phase).toBe(state);
      expect(onComplete).not.toHaveBeenCalled();
      model.dispose();
    }
  });

  test("stop asks the host to cancel a running job", async () => {
    vi.useFakeTimers();
    const call = vi.fn(async (request: MaintenanceRequest) =>
      request.action === "cancel" ? job({ state: "cancelled" }) : job({ state: "running" }),
    );
    const model = openMaintenanceModel({ call, onComplete: vi.fn(), pollMilliseconds: 1000 });
    await model.start();
    await model.cancel();
    expect(call.mock.calls.map(([request]) => request.action)).toContain("cancel");
    expect(model.getState().phase).toBe("cancelled");
    model.dispose();
  });

  test("a late response after dismiss cannot change the view", async () => {
    let release: (value: GitToolsMaintenance) => void = () => {};
    const call = vi.fn(() => new Promise<GitToolsMaintenance>((resolve) => (release = resolve)));
    const model = openMaintenanceModel({ call, onComplete: vi.fn() });
    const started = model.start();
    model.dismiss();
    release(job());
    await started;
    expect(model.getState().phase).toBe("idle");
  });
});
