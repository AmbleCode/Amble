import * as nodePath from "node:path";
import { describe, expect, it } from "vitest";
import {
  helperEnvironment,
  launchFor,
  mapAsarUnpackedPath,
  OCU_PATH_ENV,
  OCU_ROOT_ENV,
  OCU_WINDOWS_TEXT_FALLBACK_ENV,
  ocuBinaryPath,
  resolveOcuLaunch,
} from "./ocu-transport.js";

const BUNDLED_ROOT = nodePath.join(
  "/opt/Amble/resources",
  "app.asar.unpacked",
  "node_modules",
  "open-computer-use",
);

function resolveWith(
  files: string[],
  options: Partial<Parameters<typeof resolveOcuLaunch>[0]> = {},
) {
  return resolveOcuLaunch({
    platform: "linux",
    arch: "x64",
    env: {},
    resourcesPath: "/opt/Amble/resources",
    moduleRoot: null,
    isFile: (candidate) => files.includes(candidate),
    ...options,
  });
}

describe("computer-use helper resolution", () => {
  it("maps each supported platform to the trained binary path", () => {
    expect(ocuBinaryPath("win32", "x64")).toBe(
      nodePath.join("dist", "windows", "amd64", "open-computer-use.exe"),
    );
    expect(ocuBinaryPath("win32", "arm64")).toBe(
      nodePath.join("dist", "windows", "arm64", "open-computer-use.exe"),
    );
    expect(ocuBinaryPath("linux", "x64")).toBe(
      nodePath.join("dist", "linux", "amd64", "open-computer-use"),
    );
    expect(ocuBinaryPath("linux", "arm64")).toBe(
      nodePath.join("dist", "linux", "arm64", "open-computer-use"),
    );
    expect(ocuBinaryPath("darwin", "arm64")).toContain("Open Computer Use.app");
    expect(ocuBinaryPath("freebsd", "x64")).toBeNull();
  });

  it("prefers the bundled copy over PATH", () => {
    const bundled = nodePath.join(BUNDLED_ROOT, ocuBinaryPath("linux", "x64")!);
    const launch = resolveWith([bundled, "/usr/bin/open-computer-use"]);
    expect(launch).toEqual({ command: bundled, args: ["mcp"] });
  });

  it("honors an explicit binary before the bundled copy", () => {
    const bundled = nodePath.join(BUNDLED_ROOT, ocuBinaryPath("linux", "x64")!);
    const launch = resolveWith(["/custom/ocu", bundled], {
      env: { [OCU_PATH_ENV]: "/custom/ocu" },
    });
    expect(launch).toEqual({ command: "/custom/ocu", args: ["mcp"] });
  });

  it("honors an explicit package root", () => {
    const custom = nodePath.join("/custom/root", ocuBinaryPath("linux", "x64")!);
    const launch = resolveWith([custom], { env: { [OCU_ROOT_ENV]: "/custom/root" } });
    expect(launch).toEqual({ command: custom, args: ["mcp"] });
  });

  it("falls back to PATH when the bundle is absent", () => {
    const onPath = nodePath.join("/usr/local/bin", "open-computer-use");
    const launch = resolveWith([onPath], { env: { PATH: "/usr/local/bin" } });
    expect(launch).toEqual({ command: onPath, args: ["mcp"] });
  });

  it("returns null when no helper exists anywhere", () => {
    expect(resolveWith([])).toBeNull();
  });

  it("never resolves the wrong architecture's bundled binary", () => {
    const wrong = nodePath.join(BUNDLED_ROOT, ocuBinaryPath("linux", "arm64")!);
    expect(resolveWith([wrong], { arch: "x64" })).toBeNull();
  });

  it("launches a Windows batch shim through the command interpreter", () => {
    const launch = launchFor("C:\\tools\\ocu.cmd", "win32");
    expect(launch.args.slice(0, 2)).toEqual(["/c", "C:\\tools\\ocu.cmd"]);
    expect(launchFor("C:\\tools\\ocu.exe", "win32")).toEqual({
      command: "C:\\tools\\ocu.exe",
      args: ["mcp"],
    });
  });

  it("points packaged asar paths at the unpacked copy", () => {
    expect(mapAsarUnpackedPath("/a/app.asar/node_modules/x")).toBe(
      "/a/app.asar.unpacked/node_modules/x",
    );
    expect(mapAsarUnpackedPath("C:\\a\\app.asar\\node_modules\\x")).toBe(
      "C:\\a\\app.asar.unpacked\\node_modules\\x",
    );
  });
});

describe("computer-use helper environment", () => {
  it("enables the Windows typing fallback unless the environment already decided", () => {
    expect(helperEnvironment({}, "win32")[OCU_WINDOWS_TEXT_FALLBACK_ENV]).toBe("1");
    expect(helperEnvironment({ [OCU_WINDOWS_TEXT_FALLBACK_ENV]: "0" }, "win32")).toMatchObject({
      [OCU_WINDOWS_TEXT_FALLBACK_ENV]: "0",
    });
  });
  it("leaves other platforms alone and never enables global pointer fallbacks", () => {
    expect(helperEnvironment({}, "darwin")[OCU_WINDOWS_TEXT_FALLBACK_ENV]).toBeUndefined();
    expect(helperEnvironment({}, "win32").OPEN_COMPUTER_USE_ALLOW_GLOBAL_POINTER_FALLBACKS).toBe(
      undefined,
    );
  });
});
