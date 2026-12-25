import { describe, expect, it, vi } from "vitest";
import type { DesktopStartupFileRepairResult } from "@/desktop/daemon/desktop-daemon";
import { isBlockingRepairCode, runStartupRepair } from "./model";

function repairResult(
  code: DesktopStartupFileRepairResult["code"],
): DesktopStartupFileRepairResult {
  return {
    code,
    file: "C:\\home\\amble.pid",
    backupPath: code === "REPAIRED" ? "C:\\home\\amble.pid.corrupt-1.bak" : null,
    sizeBytes: 96,
    corruption: code === "NOT_NEEDED_VALID" ? null : "unparseable-json",
    ownership: {
      evidence: "none",
      reason: null,
      pid: null,
      lockUnreadable: code !== "NOT_NEEDED_VALID",
      probes: [],
    },
    error: null,
  };
}

describe("runStartupRepair", () => {
  it("retries through the existing startup flow and reports success only when it started", async () => {
    const retry = vi.fn(async () => ({ ok: true }) as const);
    const report = await runStartupRepair({
      repairFiles: async () => repairResult("REPAIRED"),
      retry,
    });

    expect(report).toEqual({ status: "started", repair: repairResult("REPAIRED") });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("retries after a startup file that was already valid", async () => {
    const retry = vi.fn(async () => ({ ok: true }) as const);
    const report = await runStartupRepair({
      repairFiles: async () => repairResult("NOT_NEEDED_VALID"),
      retry,
    });

    expect(report.status).toBe("started");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("reports the startup flow's own failure without claiming the host started", async () => {
    const report = await runStartupRepair({
      repairFiles: async () => repairResult("REPAIRED"),
      retry: async () => ({ ok: false, error: "DAEMON_NOT_READY: still starting." }),
    });

    expect(report).toEqual({
      status: "not-started",
      repair: repairResult("REPAIRED"),
      error: "DAEMON_NOT_READY: still starting.",
    });
  });

  it("leaves the retry to the person when the retry ran in a detached window", async () => {
    const report = await runStartupRepair({
      repairFiles: async () => repairResult("NOT_NEEDED_NO_FILE"),
      retry: async () => null,
    });

    expect(report).toMatchObject({ status: "not-started", error: null });
  });

  it.each([
    "BLOCKED_START_IN_FLIGHT",
    "BLOCKED_OWNER_RUNNING",
    "BLOCKED_OWNER_UNVERIFIED",
    "BLOCKED_FILE_CHANGED",
    "BLOCKED_UNSUPPORTED_FILE",
    "FAILED_READ",
    "FAILED_REPLACE",
  ] as const)("never starts the host after %s", async (code) => {
    const retry = vi.fn(async () => ({ ok: true }) as const);
    const report = await runStartupRepair({
      repairFiles: async () => repairResult(code),
      retry,
    });

    expect(report).toEqual({ status: "blocked", repair: repairResult(code) });
    expect(retry).not.toHaveBeenCalled();
    expect(isBlockingRepairCode(code)).toBe(true);
  });

  it("reports a rejected repair command as unavailable instead of a repair", async () => {
    const retry = vi.fn(async () => ({ ok: true }) as const);
    const report = await runStartupRepair({
      repairFiles: async () => {
        throw new Error("Unknown desktop command: repair_startup_files");
      },
      retry,
    });

    expect(report).toEqual({
      status: "unavailable",
      reason: "command-rejected",
      error: "Unknown desktop command: repair_startup_files",
    });
    expect(retry).not.toHaveBeenCalled();
  });

  it("reports an unreadable repair response as unavailable", async () => {
    const retry = vi.fn(async () => ({ ok: true }) as const);
    const report = await runStartupRepair({ repairFiles: async () => null, retry });

    expect(report).toEqual({ status: "unavailable", reason: "response-invalid", error: null });
    expect(retry).not.toHaveBeenCalled();
  });

  it("does not treat a repaired or untouched file as blocking", () => {
    for (const code of [
      "REPAIRED",
      "NOT_NEEDED_NO_FILE",
      "NOT_NEEDED_EMPTY",
      "NOT_NEEDED_VALID",
    ] as const) {
      expect(isBlockingRepairCode(code), code).toBe(false);
    }
  });
});
