import { afterEach, expect, test, vi } from "vitest";
import { waitForBotsModelCatalog } from "./model-readiness";

afterEach(() => vi.useRealTimers());

test("waits for a cold selected provider without accepting a different provider", async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockResolvedValueOnce({ entries: [{ provider: "codex", status: "loading" }] })
    .mockResolvedValueOnce({ entries: [{ provider: "codex", status: "ready" }] });
  const result = waitForBotsModelCatalog({ provider: "codex", read, current: () => true });
  await vi.advanceTimersByTimeAsync(250);
  await expect(result).resolves.toEqual({ entries: [{ provider: "codex", status: "ready" }] });
  expect(read).toHaveBeenCalledTimes(2);
});

test("does not retry a definitive unavailable catalog", async () => {
  const read = vi.fn(async () => ({ entries: [{ provider: "codex", status: "unavailable" }] }));
  await expect(
    waitForBotsModelCatalog({ provider: "codex", read, current: () => true }),
  ).resolves.toEqual({ entries: [{ provider: "codex", status: "unavailable" }] });
  expect(read).toHaveBeenCalledTimes(1);
});

test("a selection change during loading fences further catalog reads", async () => {
  vi.useFakeTimers();
  let current = true;
  const read = vi.fn(async () => ({ entries: [{ provider: "codex", status: "loading" }] }));
  const result = waitForBotsModelCatalog({ provider: "codex", read, current: () => current });
  const assertion = expect(result).rejects.toThrow("DOTS_MODEL_UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(0);
  current = false;
  await vi.advanceTimersByTimeAsync(250);
  await assertion;
  expect(read).toHaveBeenCalledTimes(1);
});

test("a stalled snapshot and a never-ready catalog have a bounded loading result", async () => {
  vi.useFakeTimers();
  const result = waitForBotsModelCatalog({
    provider: "codex",
    read: () => new Promise<never>(() => {}),
    current: () => true,
    timeoutMs: 500,
  });
  const assertion = expect(result).rejects.toThrow("DOTS_MODEL_LOADING");
  await vi.advanceTimersByTimeAsync(500);
  await assertion;
  expect(vi.getTimerCount()).toBe(0);
});
