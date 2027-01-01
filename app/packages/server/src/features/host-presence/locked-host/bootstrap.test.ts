import { describe, expect, it } from "vitest";
import { windowsLockScreenServiceRunning } from "./bootstrap.js";

const answers = (text: string) => () => Promise.resolve(text);
const RUNNING = "SERVICE_NAME: AmbleElevatedInput\r\n        STATE              : 4  RUNNING\r\n";
const STOPPED = "SERVICE_NAME: AmbleElevatedInput\r\n        STATE              : 1  STOPPED\r\n";

describe("windowsLockScreenServiceRunning", () => {
  it("is true only on Windows while the service is running", async () => {
    await expect(windowsLockScreenServiceRunning("win32", answers(RUNNING))).resolves.toBe(true);
    await expect(windowsLockScreenServiceRunning("win32", answers(STOPPED))).resolves.toBe(false);
    await expect(windowsLockScreenServiceRunning("win32", answers(""))).resolves.toBe(false);
    await expect(windowsLockScreenServiceRunning("linux", answers(RUNNING))).resolves.toBe(false);
    await expect(
      windowsLockScreenServiceRunning("win32", () => Promise.reject(new Error("no sc"))),
    ).resolves.toBe(false);
  });
});
