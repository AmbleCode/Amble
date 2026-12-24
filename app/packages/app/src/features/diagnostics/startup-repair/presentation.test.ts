import { describe, expect, it } from "vitest";
import type { DesktopStartupFileRepairResult } from "@/desktop/daemon/desktop-daemon";
import { getStartupRepairPresentation } from "./presentation";
import type { StartupRepairReport } from "./model";

function repair(
  code: DesktopStartupFileRepairResult["code"],
  overrides: Partial<DesktopStartupFileRepairResult> = {},
): DesktopStartupFileRepairResult {
  return {
    code,
    file: "C:\\home\\amble.pid",
    backupPath: null,
    sizeBytes: 96,
    corruption: "unparseable-json",
    ownership: {
      evidence: "none",
      reason: null,
      pid: null,
      lockUnreadable: true,
      probes: [{ listen: "\\\\.\\pipe\\amble-desktop-fixture", state: "idle" }],
    },
    error: null,
    ...overrides,
  };
}

describe("getStartupRepairPresentation", () => {
  it("reports a repaired and started host as success with its preserved file", () => {
    const presentation = getStartupRepairPresentation({
      status: "started",
      repair: repair("REPAIRED", { backupPath: "C:\\home\\amble.pid.corrupt-1.bak" }),
    });

    expect(presentation.tone).toBe("success");
    expect(presentation.title).toBe("Repaired the startup file and started the local host.");
    expect(presentation.detail).toBe(
      "The original file was kept at C:\\home\\amble.pid.corrupt-1.bak.",
    );
    expect(presentation.prerequisite).toBeNull();
    expect(presentation.technical).toContain("repair=REPAIRED");
    expect(presentation.technical).toContain("backup=C:\\home\\amble.pid.corrupt-1.bak");
    expect(presentation.technical).toContain("probe=\\\\.\\pipe\\amble-desktop-fixture idle");
  });

  it("reports an already valid file that started as success without a backup", () => {
    const presentation = getStartupRepairPresentation({
      status: "started",
      repair: repair("NOT_NEEDED_VALID", { corruption: null, backupPath: null }),
    });

    expect(presentation.tone).toBe("success");
    expect(presentation.title).toBe(
      "The startup files were already valid. The local host started.",
    );
    expect(presentation.detail).toBeNull();
  });

  it("warns when the host did not start and keeps the startup error in the diagnostics", () => {
    const presentation = getStartupRepairPresentation({
      status: "not-started",
      repair: repair("NOT_NEEDED_VALID", { corruption: null }),
      error: "DAEMON_NOT_READY: still starting.",
    });

    expect(presentation.tone).toBe("warning");
    expect(presentation.title).toBe(
      "The startup files were already valid, and the local host did not start.",
    );
    expect(presentation.technical).toContain("startError=DAEMON_NOT_READY: still starting.");
  });

  it.each([
    [
      "BLOCKED_START_IN_FLIGHT",
      "Amble is already starting the local host. Wait for it to finish, then try again.",
      null,
      "warning",
    ],
    [
      "BLOCKED_OWNER_RUNNING",
      "An Amble host is still running for this computer, so the startup file was left untouched.",
      "Stop the Amble host for this computer, then try again.",
      "warning",
    ],
    [
      "BLOCKED_OWNER_UNVERIFIED",
      "Amble could not confirm whether a host is running for this computer, so the startup file was left untouched.",
      "Confirm that no Amble host is running for this computer, then try again.",
      "warning",
    ],
    [
      "BLOCKED_FILE_CHANGED",
      "The startup file changed while it was being checked, so nothing was replaced.",
      "Choose Repair startup files again.",
      "warning",
    ],
    [
      "BLOCKED_UNSUPPORTED_FILE",
      "Amble will not replace this file.",
      "Inspect the file below and remove or rename it yourself.",
      "error",
    ],
    [
      "FAILED_READ",
      "Amble could not read the startup file, so nothing was replaced.",
      "Check that Amble can write to that folder, then try again.",
      "error",
    ],
    [
      "FAILED_REPLACE",
      "Amble could not replace the startup file, so nothing was moved.",
      "Check that Amble can write to that folder, then try again.",
      "error",
    ],
  ] as const)("explains the blocked outcome for %s", (code, title, prerequisite, tone) => {
    const presentation = getStartupRepairPresentation({
      status: "blocked",
      repair: repair(code as DesktopStartupFileRepairResult["code"]),
    });

    expect(presentation.title).toBe(title);
    expect(presentation.prerequisite).toBe(prerequisite);
    expect(presentation.tone).toBe(tone);
    expect(presentation.detail).toBeNull();
  });

  it("reports an unavailable host without inventing a repair", () => {
    const report: StartupRepairReport = {
      status: "unavailable",
      reason: "command-rejected",
      error: "Unknown desktop command: repair_startup_files",
    };
    const presentation = getStartupRepairPresentation(report);

    expect(presentation.tone).toBe("error");
    expect(presentation.title).toBe(
      "This Amble version cannot repair startup files on the connected host.",
    );
    expect(presentation.technical).toBe(
      "repair=unavailable reason=command-rejected\nerror=Unknown desktop command: repair_startup_files",
    );
  });
});
