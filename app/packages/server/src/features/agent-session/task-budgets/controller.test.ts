import { afterEach, expect, it, vi } from "vitest";
import { TaskBudgetController, readTaskBudgetLimits } from "./index.js";
afterEach(() => vi.useRealTimers());
const limits = { runningSeconds: 1, reportedCostUsd: null };
it("requests owned run cancellation at the persisted running deadline", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn(async () => "settled" as const);
  const owner = new TaskBudgetController({ cancel, current: () => true });
  owner.start("a", "run-a", "codex", limits, new Date());
  await vi.advanceTimersByTimeAsync(999);
  expect(cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(cancel).toHaveBeenCalledWith("a", "run-a");
  expect(owner.snapshot("a", limits).stop).toBe("execution_stopped");
  owner.dispose();
});
it("old deadlines never stop replacement runs and disposal removes timers", async () => {
  vi.useFakeTimers();
  let current = "first";
  const cancel = vi.fn(async () => "settled" as const);
  const owner = new TaskBudgetController({ cancel, current: (_, id) => id === current });
  owner.start("a", "first", "codex", limits, new Date());
  current = "second";
  await vi.advanceTimersByTimeAsync(1000);
  expect(cancel).not.toHaveBeenCalled();
  owner.start("a", "second", "codex", limits, new Date());
  owner.dispose();
  await vi.advanceTimersByTimeAsync(1000);
  expect(cancel).not.toHaveBeenCalled();
});
it("known managed request deltas stop at a partial lower bound; native snapshots remain unknown", async () => {
  const cancel = vi.fn(async () => "refused" as const);
  const owner = new TaskBudgetController({ cancel, current: () => true });
  const bound = { runningSeconds: null, reportedCostUsd: 0.3 };
  owner.start("a", "r", "remote-managed", bound, new Date());
  owner.report("a", "wrong", { totalCostUsd: 99 });
  owner.report("a", "r", { totalCostUsd: 0.1, inputTokens: 2 });
  owner.report("a", "r", { totalCostUsd: 0.2, inputTokens: 3 });
  await Promise.resolve();
  // Cost stops belonged to the removed hosted Amble AI provider; only the time limit arms.
  expect(cancel).not.toHaveBeenCalled();
  expect(owner.snapshot("a", bound)).toMatchObject({
    inputTokens: 5,
    missingCoverage: true,
    stop: "off",
  });
  owner.start("native", "n", "claude", bound, new Date());
  owner.report("native", "n", { totalCostUsd: 99 });
  expect(owner.snapshot("native", bound).reportedCostUsd).toBeNull();
  owner.dispose();
});
it("default-off and malformed saved limits cannot arm a task", () => {
  expect(readTaskBudgetLimits('{"runningSeconds":-1}')).toEqual({
    runningSeconds: null,
    reportedCostUsd: null,
  });
});

it("task reporting periods close only for the owning run and preserve their first terminal timestamp", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-08T12:00:00Z"));
  const owner = new TaskBudgetController({ cancel: async () => "settled", current: () => true });
  owner.start(
    "a",
    "run-a",
    "remote-managed",
    { runningSeconds: null, reportedCostUsd: null },
    new Date(),
  );
  owner.report("a", "run-a", { inputTokens: 3 });
  owner.start(
    "a",
    "run-a",
    "remote-managed",
    { runningSeconds: null, reportedCostUsd: null },
    new Date(),
  );
  expect(owner.snapshot("a", limits).inputTokens).toBe(3);
  owner.finish("a", "foreign");
  expect(owner.snapshot("a", limits).endedAt).toBeNull();
  owner.finish("a", "run-a");
  const ended = owner.snapshot("a", limits).endedAt;
  vi.advanceTimersByTime(1000);
  owner.finish("a", "run-a");
  expect(owner.snapshot("a", limits).endedAt).toBe(ended);
  owner.dispose();
});
