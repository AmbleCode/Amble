import { describe, expect, it } from "vitest";
import { windowsLockScreenServiceInstalled } from "./bootstrap.js";

const EXE = "C:\\Program Files\\Amble\\ElevatedInput\\amble-elevated-input.exe";
const only = (path: string) =>
  path === EXE ? Promise.resolve() : Promise.reject(new Error("ENOENT"));
const installed = (platform: NodeJS.Platform, programFiles: string) =>
  windowsLockScreenServiceInstalled(platform, programFiles, only);

describe("windowsLockScreenServiceInstalled", () => {
  it("is true only on Windows with the service program under Program Files", async () => {
    await expect(installed("win32", "C:\\Program Files")).resolves.toBe(true);
    await expect(installed("win32", "D:\\Program Files")).resolves.toBe(false);
    await expect(installed("win32", "")).resolves.toBe(false);
    await expect(installed("linux", "C:\\Program Files")).resolves.toBe(false);
  });
});
