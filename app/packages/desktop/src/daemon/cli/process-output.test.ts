import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { collectCliOutput, waitForCliProcessGroupExit } from "./process-output.js";

function launch(script: string) {
  return spawn(process.execPath, ["-e", script], {
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function ownedProcessState(pid: number) {
  try {
    const text = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
    return {
      pid,
      state: fields[0],
      parent: Number(fields[1]),
      group: Number(fields[2]),
      born: fields[19],
    };
  } catch (error) {
    return { pid, error: (error as NodeJS.ErrnoException).code };
  }
}

describe("CLI process lifecycle", () => {
  it("keeps a failed query pending until its child closes", async () => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: vi.fn(() => true),
    });
    let settled = false;
    const result = collectCliOutput(child as unknown as ChildProcess, {
      timeoutMs: 5000,
      maxBytes: 1,
    });
    void result.then(
      () => {
        settled = true;
        return undefined;
      },
      () => {
        settled = true;
        return undefined;
      },
    );
    try {
      child.stdout.write("xx");
      await Promise.resolve();
      expect(settled).toBe(false);
      expect(child.kill).toHaveBeenCalledExactlyOnceWith("SIGKILL");
    } finally {
      child.emit("close", null);
      child.stdout.destroy();
      child.stderr.destroy();
    }
    await expect(result).rejects.toThrow("DESKTOP_CLI_OUTPUT_LIMIT");
  });

  it("collects ordinary output and exit status", async () => {
    const child = launch(
      'process.stdout.write("ready"); process.stderr.write("warning"); process.exitCode = 2',
    );
    await expect(collectCliOutput(child, { timeoutMs: 5000, maxBytes: 1024 })).resolves.toEqual({
      stdout: "ready",
      stderr: "warning",
      exitCode: 2,
    });
  });

  it("terminates a query that never completes", async () => {
    const child = launch("setInterval(() => {}, 1000)");
    await expect(collectCliOutput(child, { timeoutMs: 100, maxBytes: 1024 })).rejects.toThrow(
      "DESKTOP_CLI_TIMEOUT",
    );
    expect(() => process.kill(child.pid!, 0)).toThrow();
  });

  it("terminates excessive output without returning partial JSON", async () => {
    const child = launch('setInterval(() => process.stdout.write("x".repeat(2048)), 1)');
    await expect(collectCliOutput(child, { timeoutMs: 5000, maxBytes: 1024 })).rejects.toThrow(
      "DESKTOP_CLI_OUTPUT_LIMIT",
    );
    expect(() => process.kill(child.pid!, 0)).toThrow();
  });

  it("removes a query's child process when the query times out", async () => {
    const child = launch(`
      const { spawn } = require('node:child_process');
      const nested = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true, stdio: 'ignore' });
      process.stdout.write(String(nested.pid));
      setInterval(() => {}, 1000);
    `);
    const nestedPid = new Promise<number>((resolve) =>
      child.stdout!.once("data", (data: Buffer) => resolve(Number(data.toString()))),
    );
    const result = collectCliOutput(child, { timeoutMs: 1000, maxBytes: 1024 });
    const pid = await nestedPid;
    const diagnose =
      process.platform === "linux" && process.env.AMBLE_CLI_CLEANUP_DIAGNOSTIC === "1";
    const birth = diagnose ? ownedProcessState(pid) : undefined;
    const killBefore = process.kill;
    await expect(result).rejects.toThrow("DESKTOP_CLI_TIMEOUT");
    try {
      expect(() => process.kill(pid, 0)).toThrow();
    } catch (error) {
      if (diagnose) {
        console.error(
          JSON.stringify({
            diagnostic: "CLI_DESCENDANT_ASSERTION_FAILED",
            query: child.pid,
            nested: pid,
            birth,
            observed: ownedProcessState(pid),
            killFunctionUnchanged: process.kill === killBefore,
          }),
        );
      }
      throw error;
    }
  });
});

describe("CLI process group completion", () => {
  it("waits for the signalled group to disappear instead of treating a close as completion", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    let exists = true;
    const probe = vi.fn((_pid: number, _signal: 0) => {
      if (exists) return true;
      throw Object.assign(new Error("No such process"), { code: "ESRCH" });
    });
    try {
      let settled = false;
      const result = waitForCliProcessGroupExit(1234, probe);
      void result.then(() => {
        settled = true;
        return undefined;
      });
      await vi.advanceTimersByTimeAsync(20);
      expect(settled).toBe(false);
      exists = false;
      await vi.advanceTimersByTimeAsync(10);
      await result;
      expect(settled).toBe(true);
      expect(
        probe.mock.calls.every((args) => args.length === 2 && args[0] === -1234 && args[1] === 0),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not mistake a permission failure for a disappeared group", async () => {
    const error = Object.assign(new Error("Not permitted"), { code: "EPERM" });
    await expect(
      waitForCliProcessGroupExit(1234, () => {
        throw error;
      }),
    ).rejects.toBe(error);
  });

  it("bounds an unconfirmed cleanup and reports failure instead of success", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const result = waitForCliProcessGroupExit(1234, () => true);
      const failed = expect(result).rejects.toThrow("cleanup did not finish within 5000ms");
      await vi.advanceTimersByTimeAsync(5000);
      await failed;
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an invalid group before probing the caller's group", async () => {
    const probe = vi.fn();
    await expect(waitForCliProcessGroupExit(0, probe)).rejects.toThrow("Invalid CLI process group");
    expect(probe).not.toHaveBeenCalled();
  });
});
