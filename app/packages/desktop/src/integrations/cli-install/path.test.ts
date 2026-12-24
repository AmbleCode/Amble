// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";
import { resolveCliInstallSourcePath, resolveCliShimPath } from "./path";

describe("cli-install-path", () => {
  it("uses the bundled shim for packaged macOS installs", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/Amble.app/Contents/MacOS/Amble",
        shimPath: "/Applications/Amble.app/Contents/Resources/bin/amble",
      }),
    ).toBe("/Applications/Amble.app/Contents/Resources/bin/amble");
  });

  it("prefers the original AppImage path on linux", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/tmp/.mount_amble123/amble",
        shimPath: "/tmp/.mount_amble123/resources/bin/amble",
        appImagePath: "/home/user/Applications/Amble.AppImage",
      }),
    ).toBe("/home/user/Applications/Amble.AppImage");
  });

  it("uses the bundled shim for packaged linux installs outside an AppImage", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/Amble/Amble",
        shimPath: "/opt/Amble/resources/bin/amble",
      }),
    ).toBe("/opt/Amble/resources/bin/amble");
  });

  it("falls back to the shim on windows and in development", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "win32",
        isPackaged: true,
        executablePath: "C:\\Users\\user\\AppData\\Local\\Programs\\Amble\\Amble.exe",
        shimPath: "C:\\Users\\user\\AppData\\Local\\Programs\\Amble\\resources\\bin\\amble.cmd",
      }),
    ).toBe("C:\\Users\\user\\AppData\\Local\\Programs\\Amble\\resources\\bin\\amble.cmd");

    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/opt/Amble/amble",
        shimPath: "/opt/Amble/resources/bin/amble",
      }),
    ).toBe("/opt/Amble/resources/bin/amble");
  });
});

describe("CLI executable selection", () => {
  const resolveWorkspaceCli = () => createRequire(import.meta.url).resolve("@amble/cli/bin/amble");

  it("uses the workspace CLI for an unpackaged Electron launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/nix/store/electron/bin/electron",
        resolveWorkspaceCli,
      }),
    ).toBe(resolveWorkspaceCli());
  });

  it("uses the application shim for a packaged launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/Amble/amble",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/opt/Amble", "resources", "bin", "amble"));
    expect(
      resolveCliShimPath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/Amble.app/Contents/MacOS/Amble",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/Applications/Amble.app", "Contents", "Resources", "bin", "amble"));
  });
});
