// Modified by Amble Contributors. See app/MODIFICATIONS.md.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveNodeExecPath } from "./runtime-paths";

const mocks = vi.hoisted(() => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
  app: {
    isPackaged: true,
    getPath: vi.fn((name: string) => (name === "userData" ? "/data/Amble" : "")),
  },
}));

vi.mock("node:fs", () => ({
  existsSync: mocks.existsSync,
  readFileSync: mocks.readFileSync,
}));

vi.mock("electron", () => ({
  app: mocks.app,
}));

vi.mock("electron-log/main", () => ({
  default: { warn: vi.fn() },
}));

const originalPlatform = process.platform;
const originalExecPath = process.execPath;
const originalResourcesPath = process.resourcesPath;
const originalMas = (process as NodeJS.Process & { mas?: boolean }).mas;

function setProcessRuntime(input: {
  platform: NodeJS.Platform;
  execPath: string;
  resourcesPath?: string;
}): void {
  Object.defineProperty(process, "platform", {
    configurable: true,
    value: input.platform,
  });
  Object.defineProperty(process, "execPath", {
    configurable: true,
    value: input.execPath,
  });
  Object.defineProperty(process, "resourcesPath", {
    configurable: true,
    value: input.resourcesPath,
  });
}

describe("runtime-paths", () => {
  beforeEach(() => {
    mocks.app.isPackaged = true;
    mocks.existsSync.mockReturnValue(true);
    mocks.readFileSync.mockReset();
    Object.defineProperty(process, "mas", { configurable: true, value: undefined });
    setProcessRuntime({
      platform: "darwin",
      execPath: "/Applications/Amble Foundation.app/Contents/MacOS/Amble Foundation",
      resourcesPath: "/Applications/Amble Foundation.app/Contents/Resources",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(process, "mas", { configurable: true, value: originalMas });
    setProcessRuntime({
      platform: originalPlatform,
      execPath: originalExecPath,
      resourcesPath: originalResourcesPath,
    });
  });

  it("uses the productName Plugin Helper when the bundle and executable have distinct names", () => {
    expect(resolveNodeExecPath()).toBe(
      "/Applications/Amble Foundation.app/Contents/Frameworks/Amble Helper (Plugin).app/Contents/MacOS/Amble Helper (Plugin)",
    );
  });
  it("still finds the Amble Helper of a build made before the Amble rename", () => {
    const legacy =
      "/Applications/Amble Foundation.app/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Amble Helper";
    mocks.existsSync.mockImplementation((file: string) => file === legacy);
    expect(resolveNodeExecPath()).toBe(legacy);
  });
  it("still finds the Amble Studio Helper of a build made before the Amble rename", () => {
    const legacy =
      "/Applications/Amble Foundation.app/Contents/Frameworks/Amble Studio Helper.app/Contents/MacOS/Amble Studio Helper";
    mocks.existsSync.mockImplementation((file: string) => file === legacy);
    expect(resolveNodeExecPath()).toBe(legacy);
  });
  it.each([
    "/Outer.app/Contents/Resources/work/Amble.app",
    "/Outer.app/Contents/MacOS/work/Amble.app",
    "/parent\nline\rseparator\u2028\u2029/Amble.app",
  ])("selects only the actual executable bundle's Node helper inside %s", (owner) => {
    Object.defineProperty(process, "mas", { configurable: true, value: true });
    const helper = `${owner}/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Amble Helper`;
    setProcessRuntime({ platform: "darwin", execPath: `${owner}/Contents/MacOS/Amble Foundation` });
    mocks.existsSync.mockImplementation(
      (file: string) => file === helper || file.startsWith("/Outer.app/Contents/Frameworks/"),
    );
    expect(resolveNodeExecPath()).toBe(helper);
    expect(mocks.existsSync).toHaveBeenLastCalledWith(helper);
    mocks.existsSync.mockImplementation((file: string) =>
      file.startsWith("/Outer.app/Contents/Frameworks/"),
    );
    expect(resolveNodeExecPath()).toBe(process.execPath);
  });
  it.each(["/usr/local/bin/node", "/Outer.app/Contents/MacOS/work/node"])(
    "does not synthesize a helper for %s",
    (execPath) => {
      setProcessRuntime({ platform: "darwin", execPath });
      const probes = mocks.existsSync.mock.calls.length;
      expect(resolveNodeExecPath()).toBe(execPath);
      expect(mocks.existsSync.mock.calls).toHaveLength(probes);
    },
  );
  it("refuses a malformed Store executable before any daemon fallback", () => {
    Object.defineProperty(process, "mas", { configurable: true, value: true });
    setProcessRuntime({ platform: "darwin", execPath: "/Malformed.app/Contents/Resources/node" });
    expect(() => resolveNodeExecPath()).toThrow("MAC_APP_STORE_EXECUTABLE_INVALID");
  });
});
