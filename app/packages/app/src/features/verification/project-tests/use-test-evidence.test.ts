import { expect, it, vi } from "vitest";
import { withTerminalOutcome } from "./use-test-evidence";
import { verificationFixture } from "@/features/verification/verification-runs/testing";
it("reads the receipt again before calling a run with a closed terminal unknown", async () => {
  const passed = verificationFixture(2).result!;
  const running = { ...passed, status: "running" as const, finishedAt: null, exitCode: null };
  const closed = { listTerminals: vi.fn().mockResolvedValue({ terminals: [] }) };
  const settle = (latest: typeof passed | typeof running | null) =>
    withTerminalOutcome(closed, "/repo", "workspace", "terminal", running, async () => latest);
  // The run finished between the first read and the terminal list.
  expect(await settle(passed)).toBe(passed);
  // Still no final receipt once the terminal is gone: the outcome is unknown.
  expect(await settle(running)).toMatchObject({ status: "unknown", exitCode: null });
  // An unreadable receipt is retried rather than guessed.
  expect(await settle(null)).toBeNull();
});
