import { describe, expect, it, vi } from "vitest";
import { buildSetupScript, runVirtualDisplaySetup } from "./windows-setup.js";

const packagedHelper = "C:\\Program Files\\Amble\\resources\\native-vdd\\amble-vdd.exe";
const base = {
  platform: "win32" as const,
  programFiles: "C:\\Program Files",
  packagedHelper,
  fileExists: () => true,
};

describe("runVirtualDisplaySetup", () => {
  it("does nothing off Windows", async () => {
    const run = vi.fn();
    await expect(
      runVirtualDisplaySetup({ ...base, platform: "darwin", runPowerShell: run }),
    ).resolves.toEqual({ status: "unsupported", reason: "platform" });
    expect(run).not.toHaveBeenCalled();
  });

  it("does not prompt when the all-users helper is absent or outside Program Files", async () => {
    const run = vi.fn();
    await expect(
      runVirtualDisplaySetup({ ...base, fileExists: () => false, runPowerShell: run }),
    ).resolves.toEqual({
      status: "unsupported",
      reason: "not-all-users-install",
      install: "development",
    });
    await expect(
      runVirtualDisplaySetup({
        ...base,
        packagedHelper: "C:\\Users\\a\\AppData\\Local\\Amble\\resources\\native-vdd\\amble-vdd.exe",
        runPowerShell: run,
      }),
    ).resolves.toEqual({
      status: "unsupported",
      reason: "not-all-users-install",
      install: "per-user",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("distinguishes done, cancelled and failed", async () => {
    const outcome = (code: number | null) =>
      runVirtualDisplaySetup({ ...base, runPowerShell: async () => code });
    await expect(outcome(0)).resolves.toEqual({ status: "done" });
    await expect(outcome(1223)).resolves.toEqual({ status: "cancelled" });
    await expect(outcome(60)).resolves.toEqual({ status: "failed", code: 60 });
    await expect(outcome(null)).resolves.toEqual({ status: "failed", code: null });
  });
});

describe("buildSetupScript", () => {
  it("asks for one elevation and quotes paths", () => {
    const script = buildSetupScript("C:\\O'Brien\\a.exe", "C:\\Program Files\\b.exe");
    expect(script.match(/-Verb RunAs/g)).toHaveLength(1);
    const encoded = /'-EncodedCommand','([^']+)'/.exec(script)?.[1] ?? "";
    const inner = Buffer.from(encoded, "base64").toString("utf16le");
    expect(inner).toContain("& 'C:\\O''Brien\\a.exe' --deploy");
    expect(inner).toContain("& 'C:\\Program Files\\b.exe' --install");
  });
});
