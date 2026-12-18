import { afterEach, describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  CONSOLE_HOST_MAX_AGE_MS,
  selectOrphanedConsoleHostPids,
  startWindowsConsoleHostSweep,
  sweepOrphanedWindowsConsoleHosts,
  type WindowsProcessSnapshot,
} from "./windows-console-host-sweep.js";

const ONE_HOUR = CONSOLE_HOST_MAX_AGE_MS;

describe("windows-console-host-sweep", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("selects only conhost.exe / OpenConsole.exe > 1h old proven empty with dead parents", () => {
    const now = 10_000_000_000;
    const oldTime = now - ONE_HOUR - 60_000;
    const recentTime = now - ONE_HOUR + 60_000;
    const exactBoundaryTime = now - ONE_HOUR;

    const processes: WindowsProcessSnapshot[] = [
      // Boot-time system process (older than oldTime, inaccessible) -> does NOT block old orphans
      {
        pid: 40,
        parentPid: 4,
        name: "csrss.exe",
        creationTimeMs: oldTime - 10_000_000,
        sessionId: 1,
        consoleHostPid: null,
      },
      // Live parent + attached old conhost -> MUST keep
      {
        pid: 100,
        parentPid: 50,
        name: "claude.exe",
        creationTimeMs: oldTime - 10_000,
        sessionId: 1,
        consoleHostPid: 101,
      },
      {
        pid: 101,
        parentPid: 100,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Missing parent, <= 1h old -> MUST keep
      {
        pid: 201,
        parentPid: 9991,
        name: "conhost.exe",
        creationTimeMs: recentTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 202,
        parentPid: 9992,
        name: "conhost.exe",
        creationTimeMs: exactBoundaryTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Missing parent, > 1h old, non-console-host image -> MUST keep
      {
        pid: 203,
        parentPid: 9993,
        name: "node.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Dead creator, but live grandchild/background server STILL attached via consoleHostPid -> MUST keep
      {
        pid: 250,
        parentPid: 7777,
        name: "node.exe",
        creationTimeMs: oldTime + 1_000,
        sessionId: 1,
        consoleHostPid: 251,
      },
      {
        pid: 251,
        parentPid: 9994,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Dead creator, live sibling shares dead parentPid -> MUST keep
      {
        pid: 260,
        parentPid: 9995,
        name: "python.exe",
        creationTimeMs: oldTime + 500,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 261,
        parentPid: 9995,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Live child whose parent is the console host itself -> MUST keep
      {
        pid: 270,
        parentPid: 9996,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 271,
        parentPid: 270,
        name: "cmd.exe",
        creationTimeMs: oldTime + 500,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Live parent whose creationTimeMs is null (ambiguous) -> conservative keep
      {
        pid: 300,
        parentPid: 50,
        name: "cmd.exe",
        creationTimeMs: null,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 301,
        parentPid: 300,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Console probe failed for this host itself (`consoleHostPid: null`) -> fail closed MUST keep
      {
        pid: 351,
        parentPid: 9997,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        // Its own session: an unqueryable process blocks every newer-or-equal host in its session.
        sessionId: 2,
        consoleHostPid: null,
      },
      // Orphaned conhost.exe > 1h old, dead parent, proven empty -> SELECT
      {
        pid: 401,
        parentPid: 9998,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Orphaned OpenConsole.exe > 1h old, dead parent, proven empty -> SELECT
      {
        pid: 402,
        parentPid: 9999,
        name: "OpenConsole.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      // Parent PID reused AFTER conhost started, proven empty -> SELECT
      {
        pid: 500,
        parentPid: 50,
        name: "python.exe",
        creationTimeMs: oldTime + 5_000,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 501,
        parentPid: 500,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
    ];

    expect(selectOrphanedConsoleHostPids(processes, now)).toEqual([401, 402, 501]);
  });

  test("fails closed when console attachment telemetry is missing or a newer same-session process is unqueryable", () => {
    const now = 10_000_000_000;
    const oldTime = now - ONE_HOUR - 60_000;

    // Probe omitted -> returns nothing
    expect(
      selectOrphanedConsoleHostPids(
        [{ pid: 401, parentPid: 9998, name: "conhost.exe", creationTimeMs: oldTime }],
        now,
      ),
    ).toEqual([]);

    // Newer same-session unreadable process (e.g. elevated child) -> fail closed, returns nothing
    expect(
      selectOrphanedConsoleHostPids(
        [
          {
            pid: 401,
            parentPid: 9998,
            name: "conhost.exe",
            creationTimeMs: oldTime,
            sessionId: 1,
            consoleHostPid: 0,
          },
          {
            pid: 402,
            parentPid: 403,
            name: "powershell.exe",
            creationTimeMs: oldTime + 1_000,
            sessionId: 1,
            consoleHostPid: null,
          },
        ],
        now,
      ),
    ).toEqual([]);
  });

  test("no-ops cleanly on non-win32 platforms", async () => {
    const listProcesses = vi.fn();
    const terminateProcess = vi.fn();

    const result = await sweepOrphanedWindowsConsoleHosts({
      platform: "darwin",
      listProcesses,
      terminateProcess,
    });

    expect(result).toEqual({ scanned: 0, terminated: 0 });
    expect(listProcesses).not.toHaveBeenCalled();
    expect(terminateProcess).not.toHaveBeenCalled();

    const sweep = startWindowsConsoleHostSweep({
      logger: createTestLogger(),
      platform: "linux",
      listProcesses,
      terminateProcess,
    });
    sweep.dispose();
    expect(listProcesses).not.toHaveBeenCalled();
  });

  test("runs sweep on startup and periodic interval on win32 and stops on dispose", async () => {
    vi.useFakeTimers();
    const now = 50_000_000;
    const oldTime = now - ONE_HOUR - 1_000;
    const listProcesses = vi.fn<() => Promise<WindowsProcessSnapshot[]>>().mockResolvedValue([
      {
        pid: 801,
        parentPid: 8888,
        name: "conhost.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 802,
        parentPid: 100,
        name: "OpenConsole.exe",
        creationTimeMs: oldTime,
        sessionId: 1,
        consoleHostPid: 0,
      },
      {
        pid: 100,
        parentPid: 50,
        name: "bash.exe",
        creationTimeMs: oldTime - 1_000,
        sessionId: 1,
        consoleHostPid: 802,
      },
    ]);
    const terminateProcess = vi.fn<(pid: number) => Promise<void>>().mockResolvedValue(undefined);

    const handle = startWindowsConsoleHostSweep({
      logger: createTestLogger(),
      platform: "win32",
      now: () => now,
      intervalMs: 60_000,
      listProcesses,
      terminateProcess,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(listProcesses).toHaveBeenCalledTimes(1);
    expect(terminateProcess).toHaveBeenCalledTimes(1);
    expect(terminateProcess).toHaveBeenCalledWith(801);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(listProcesses).toHaveBeenCalledTimes(2);
    expect(terminateProcess).toHaveBeenCalledTimes(2);

    handle.dispose();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(listProcesses).toHaveBeenCalledTimes(2);
  });
});
