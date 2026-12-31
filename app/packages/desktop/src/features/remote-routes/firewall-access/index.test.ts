import { describe, expect, it, vi } from "vitest";
import { requestFirewallAccess } from "./index.js";

const windows = {
  platform: "win32" as const,
  isPackaged: true,
  executablePath: "C:\\Users\\A B\\AppData\\Local\\Programs\\Amble\\Amble.exe",
  resourcesPath: "C:\\Users\\A B\\AppData\\Local\\Programs\\Amble\\resources",
};

describe("requestFirewallAccess", () => {
  it("elevates once for the running executable, passing paths outside the script text", async () => {
    const run = vi.fn(async (_file: string, _args: string[], _env: NodeJS.ProcessEnv) => {});
    await expect(requestFirewallAccess({ ...windows, run })).resolves.toEqual({
      requested: true,
    });
    expect(run).toHaveBeenCalledTimes(1);
    const [, args, env] = run.mock.calls[0];
    expect(args.join(" ")).toContain("-Verb RunAs");
    expect(args.join(" ")).not.toContain("A B");
    expect(env.AMBLE_FIREWALL_EXE).toBe(windows.executablePath);
    expect(env.AMBLE_FIREWALL_SCRIPT).toBe(
      `${windows.resourcesPath}\\firewall\\apply-firewall.ps1`,
    );
  });

  it("reports a declined request", async () => {
    const run = vi.fn(async () => {
      throw new Error("The operation was canceled by the user.");
    });
    await expect(requestFirewallAccess({ ...windows, run })).resolves.toEqual({
      requested: false,
    });
  });

  it("does nothing outside a packaged Windows app", async () => {
    const run = vi.fn(async () => {});
    await requestFirewallAccess({ ...windows, platform: "darwin", run });
    await requestFirewallAccess({ ...windows, isPackaged: false, run });
    expect(run).not.toHaveBeenCalled();
  });
});
