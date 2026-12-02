import { execFileSync } from "node:child_process";
import { hostname } from "node:os";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));
vi.mock("node:os", () => ({ hostname: vi.fn(() => "kernel-host") }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

test("macOS uses the user's ComputerName and caches the bounded lookup", async () => {
  vi.stubGlobal("process", { ...process, platform: "darwin" });
  vi.mocked(execFileSync).mockReturnValue("  Studio Mac\n");
  const { getHostName } = await import("./host-name.js");
  expect(getHostName()).toBe("Studio Mac");
  expect(getHostName()).toBe("Studio Mac");
  expect(execFileSync).toHaveBeenCalledOnce();
  expect(execFileSync).toHaveBeenCalledWith("/usr/sbin/scutil", ["--get", "ComputerName"], {
    encoding: "utf8",
    timeout: 2_000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  expect(hostname).not.toHaveBeenCalled();
});

test.each(["empty", "failed"])("macOS falls back for an %s ComputerName lookup", async (result) => {
  vi.stubGlobal("process", { ...process, platform: "darwin" });
  vi.mocked(execFileSync).mockImplementation(() => {
    if (result === "failed") throw new Error("lookup failed");
    return " \n";
  });
  const { getHostName } = await import("./host-name.js");
  expect(getHostName()).toBe("kernel-host");
});

test.each(["win32", "linux"])("%s uses the kernel hostname without spawning", async (platform) => {
  vi.stubGlobal("process", { ...process, platform });
  const { getHostName } = await import("./host-name.js");
  expect(getHostName()).toBe("kernel-host");
  expect(execFileSync).not.toHaveBeenCalled();
});
