import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { expect, test, vi } from "vitest";
import { createRunner, type RunnerDependencies } from "./runner.js";

function processFixture(pid: number) {
  return Object.assign(new EventEmitter(), {
    pid,
    kill: vi.fn(() => true),
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
  });
}
function fixtures() {
  const child = processFixture(100);
  const killer = processFixture(200);
  const dependencies = {
    platform: "win32",
    spawn: () => child as unknown as ChildProcess,
    spawnKiller: () => killer as unknown as ChildProcess,
  } as RunnerDependencies;
  return { child, killer, dependencies };
}

test("Windows cancellation cannot settle and release its mutation slot before the tree helper closes", async () => {
  const { child, killer, dependencies } = fixtures();
  const controller = new AbortController();
  let settled = false;
  const result = createRunner(controller.signal, dependencies)(
    { command: "claude", args: [], env: {} },
    [],
  );
  const rejected = expect(result).rejects.toThrow("CLAUDE_MODS_TIMEOUT");
  void result.then(
    () => {
      settled = true;
      return true;
    },
    () => {
      settled = true;
      return true;
    },
  );
  controller.abort(
    new Error("CLAUDE_MODS_TIMEOUT: The result is unknown. Check Claude Code before retrying."),
  );
  child.emit("close", 1);
  await Promise.resolve();
  expect(settled).toBe(false);
  killer.emit("close", 0);
  await rejected;
  expect(settled).toBe(true);
});

test("a stalled Windows helper yields bounded unknown cleanup, after child termination", async () => {
  vi.useFakeTimers();
  try {
    const { child, killer, dependencies } = fixtures();
    const controller = new AbortController();
    const result = createRunner(controller.signal, dependencies)(
      { command: "claude", args: [], env: {} },
      [],
    );
    const rejected = expect(result).rejects.toThrow("CLAUDE_MODS_CLEANUP_UNCONFIRMED");
    controller.abort();
    child.emit("close", 1);
    await vi.advanceTimersByTimeAsync(3000);
    await rejected;
    expect(killer.kill).toHaveBeenCalled();
    expect(child.kill).toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test.each([0, 1, null])(
  "absent child close yields bounded unconfirmed cleanup when tree-helper outcome is %s",
  async (helperExit) => {
    vi.useFakeTimers();
    try {
      const { child, killer, dependencies } = fixtures();
      const controller = new AbortController();
      let settled = false;
      const result = createRunner(controller.signal, dependencies)(
        { command: "claude", args: [], env: {} },
        [],
      );
      const rejected = expect(result).rejects.toThrow("CLAUDE_MODS_CLEANUP_UNCONFIRMED");
      void result.then(
        () => {
          settled = true;
          return true;
        },
        () => {
          settled = true;
          return true;
        },
      );
      controller.abort(new Error("CLAUDE_MODS_TIMEOUT: The result is unknown."));
      if (helperExit !== null) killer.emit("close", helperExit);
      await vi.advanceTimersByTimeAsync(2999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await rejected;
      expect(settled).toBe(true);
      expect(child.kill).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      // Late terminal events cannot replace the bounded unknown result.
      child.emit("close", 1);
      if (helperExit === null) killer.emit("close", 0);
    } finally {
      vi.useRealTimers();
    }
  },
);

test("a failed tree helper does not claim descendant cleanup was confirmed", async () => {
  const { child, killer, dependencies } = fixtures();
  const controller = new AbortController();
  const result = createRunner(controller.signal, dependencies)(
    { command: "claude", args: [], env: {} },
    [],
  );
  const rejected = expect(result).rejects.toThrow("CLAUDE_MODS_CLEANUP_UNCONFIRMED");
  controller.abort();
  child.emit("close", 1);
  killer.emit("close", 1);
  await rejected;
});
