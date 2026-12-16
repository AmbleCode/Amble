import { describe, expect, test, vi } from "vitest";
import {
  killWindowsProcessTree,
  readChildLifespan,
  reapWindowsOrphanedDescendants,
  recordChildExitTimestamp,
  recordChildSpawnTimestamp,
  windowsPowerShellSystemPath,
  windowsTaskkillPath,
} from "./windows-tree-kill.js";

describe("windows-tree-kill", () => {
  test("resolves System32 paths with explicit SystemRoot fallback", () => {
    expect(windowsTaskkillPath({ SystemRoot: "D:\\Windows" })).toBe(
      "D:\\Windows\\System32\\taskkill.exe",
    );
    expect(windowsTaskkillPath({})).toBe("C:\\Windows\\System32\\taskkill.exe");
    expect(windowsPowerShellSystemPath({ SYSTEMROOT: "E:\\Win" })).toBe(
      "E:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    );
  });

  test("no-ops on non-win32 platforms or invalid pids", async () => {
    const exec = vi.fn();
    await killWindowsProcessTree(1234, { platform: "linux", exec });
    await killWindowsProcessTree(1234, { platform: "darwin", exec });
    await killWindowsProcessTree(0, { platform: "win32", exec });
    await killWindowsProcessTree(-5, { platform: "win32", exec });
    expect(exec).not.toHaveBeenCalled();
  });

  test("invokes taskkill.exe with /PID /T /F and windowsHide: true", async () => {
    const exec = vi.fn().mockResolvedValue({ stdout: "", stderr: "" });
    await killWindowsProcessTree(4321, {
      platform: "win32",
      exec,
      env: { SystemRoot: "C:\\Windows" },
    });

    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith(
      "C:\\Windows\\System32\\taskkill.exe",
      ["/PID", "4321", "/T", "/F"],
      { windowsHide: true, timeout: 5_000 },
    );
  });

  test("treats taskkill exit code 128 (process not found) as already exited", async () => {
    const err = Object.assign(new Error("not found"), { code: 128 });
    const exec = vi.fn().mockRejectedValue(err);
    await expect(
      killWindowsProcessTree(4321, { platform: "win32", exec }),
    ).resolves.toBeUndefined();
    expect(exec).toHaveBeenCalledTimes(1);
  });

  test("retries transient taskkill exit code 1 and succeeds on retry", async () => {
    const err = Object.assign(new Error("child exited mid-enum"), { code: 1 });
    const exec = vi
      .fn()
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({ stdout: "", stderr: "" });

    await expect(
      killWindowsProcessTree(4321, { platform: "win32", exec }),
    ).resolves.toBeUndefined();
    expect(exec).toHaveBeenCalledTimes(2);
  });

  test("rethrows timeout errors (killed: true) without retrying", async () => {
    const err = Object.assign(new Error("timed out"), { killed: true });
    const exec = vi.fn().mockRejectedValue(err);
    await expect(killWindowsProcessTree(4321, { platform: "win32", exec })).rejects.toBe(err);
    expect(exec).toHaveBeenCalledTimes(1);
  });

  test("records child spawn and exit timestamps idempotently", () => {
    const child = {};
    recordChildSpawnTimestamp(child, 1000);
    recordChildSpawnTimestamp(child, 2000);
    recordChildExitTimestamp(child, 5000);
    recordChildExitTimestamp(child, 6000);
    expect(readChildLifespan(child)).toEqual({ spawnedAtMs: 1000, exitedAtMs: 5000 });
  });

  test("reaps orphaned descendants on win32 and skips non-win32", async () => {
    const exec = vi.fn().mockImplementation(async (cmd: string) => {
      if (cmd.endsWith("powershell.exe")) {
        return { stdout: "[9001, 9002]", stderr: "" };
      }
      return { stdout: "", stderr: "" };
    });

    expect(
      await reapWindowsOrphanedDescendants(
        1234,
        { spawnedAtMs: 10_000, exitedAtMs: 20_000 },
        {
          platform: "darwin",
          exec,
        },
      ),
    ).toEqual([]);
    expect(exec).not.toHaveBeenCalled();

    const killed = await reapWindowsOrphanedDescendants(
      1234,
      { spawnedAtMs: 10_000, exitedAtMs: 20_000 },
      { platform: "win32", exec, env: { SystemRoot: "C:\\Windows" } },
    );

    expect(killed).toEqual([9001, 9002]);
    expect(exec).toHaveBeenNthCalledWith(
      1,
      "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
      expect.arrayContaining(["-NoProfile", "-NonInteractive", "-Command"]),
      expect.objectContaining({ windowsHide: true }),
    );
    expect(exec).toHaveBeenNthCalledWith(
      2,
      "C:\\Windows\\System32\\taskkill.exe",
      ["/PID", "9001", "/T", "/F"],
      { windowsHide: true, timeout: 5_000 },
    );
    expect(exec).toHaveBeenNthCalledWith(
      3,
      "C:\\Windows\\System32\\taskkill.exe",
      ["/PID", "9002", "/T", "/F"],
      { windowsHide: true, timeout: 5_000 },
    );
  });
});
